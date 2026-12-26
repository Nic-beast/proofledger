using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ProofLedger.Api.Contracts;
using ProofLedger.Api.Data;
using ProofLedger.Api.Models;

namespace ProofLedger.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class AssetsController(AppDbContext db) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IEnumerable<AssetResponse>>> GetAssets()
    {
        var userId = GetCurrentUserId();
        if (userId is null) return Unauthorized();
        var query = db.Assets.Include(a => a.Passport).AsNoTracking()
            .Where(a => a.UserId == userId.Value);

        var assets = await query.OrderByDescending(a => a.CreatedAtUtc).ToListAsync();
        return Ok(assets.Select(ToResponse));
    }

    [HttpPost]
    public async Task<ActionResult<AssetResponse>> CreateAsset([FromBody] CreateAssetRequest req)
    {
        var asset = new Asset
        {
            UserId = GetCurrentUserId() ?? throw new UnauthorizedAccessException(),
            Name = req.Name.Trim(),
            SerialNumber = string.IsNullOrWhiteSpace(req.SerialNumber) ? null : req.SerialNumber.Trim(),
            InstallDate = req.InstallDate,
            WarrantyMonths = req.WarrantyMonths <= 0 ? 12 : req.WarrantyMonths,
            ReceiptUrl = req.ReceiptUrl
        };

        if (!string.IsNullOrWhiteSpace(req.InstallerName))
        {
            asset.Passport = new Passport
            {
                AssetId = asset.Id,
                InstallerName = req.InstallerName.Trim(),
                Slug = GenerateSlug(req.Name),
                PublicEnabled = true
            };
        }

        db.Assets.Add(asset);
        await db.SaveChangesAsync();

        return CreatedAtAction(nameof(GetAssets), new { id = asset.Id }, ToResponse(asset));
    }

    [AllowAnonymous]
    [HttpGet("passport/{slug}")]
    public async Task<ActionResult<AssetResponse>> GetByPassportSlug(string slug)
    {
        var asset = await db.Assets
            .Include(a => a.Passport)
            .AsNoTracking()
            .FirstOrDefaultAsync(a => a.Passport != null && a.Passport.Slug == slug && a.Passport.PublicEnabled);

        return asset is null ? NotFound() : Ok(ToResponse(asset));
    }

    private static AssetResponse ToResponse(Asset asset)
    {
        var expiry = asset.InstallDate.AddMonths(asset.WarrantyMonths);
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var daysLeft = expiry.DayNumber - today.DayNumber;

        var status = daysLeft < 0
            ? "Expired"
            : daysLeft <= 60
                ? "Expiring Soon"
                : "Active";

        return new AssetResponse(
            asset.Id,
            asset.Name,
            asset.SerialNumber,
            asset.InstallDate,
            expiry,
            status,
            asset.ReceiptUrl,
            asset.Passport?.Slug
        );
    }

    private static string GenerateSlug(string name)
    {
        var prefix = new string(name.ToLowerInvariant().Where(char.IsLetterOrDigit).Take(8).ToArray());
        var suffix = Guid.NewGuid().ToString("N")[..6];
        return $"{(string.IsNullOrEmpty(prefix) ? "asset" : prefix)}-{suffix}";
    }

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> DeleteAsset(Guid id)
    {
        var userId = GetCurrentUserId();
        if (userId is null) return Unauthorized();
        var asset = await db.Assets
            .Include(a => a.Passport)
            .FirstOrDefaultAsync(a => a.Id == id && a.UserId == userId.Value);

        if (asset is null)
        {
            return NotFound();
        }

        if (asset.Passport is not null)
        {
            db.Passports.Remove(asset.Passport);
        }

        db.Assets.Remove(asset);
        await db.SaveChangesAsync();

        return NoContent();
    }

    public record UpdateAssetRequest(
        string? Name,
        string? SerialNumber,
        int? WarrantyMonths,
        string? ReceiptUrl,
        string? InstallerName
    );

    [HttpPatch("{id:guid}")]
    public async Task<ActionResult<AssetResponse>> UpdateAsset(Guid id, [FromBody] UpdateAssetRequest req)
    {
        var userId = GetCurrentUserId();
        if (userId is null) return Unauthorized();
        var asset = await db.Assets
            .Include(a => a.Passport)
            .FirstOrDefaultAsync(a => a.Id == id && a.UserId == userId.Value);

        if (asset is null)
        {
            return NotFound();
        }

        if (!string.IsNullOrWhiteSpace(req.Name))
            asset.Name = req.Name.Trim();

        if (req.SerialNumber is not null)
            asset.SerialNumber = string.IsNullOrWhiteSpace(req.SerialNumber) ? null : req.SerialNumber.Trim();

        if (req.WarrantyMonths.HasValue && req.WarrantyMonths.Value > 0)
            asset.WarrantyMonths = req.WarrantyMonths.Value;

        if (req.ReceiptUrl is not null)
            asset.ReceiptUrl = req.ReceiptUrl.Trim();

        if (req.InstallerName is not null)
        {
            var installer = req.InstallerName.Trim();
            if (asset.Passport is null && !string.IsNullOrWhiteSpace(installer))
            {
                asset.Passport = new Passport
                {
                    AssetId = asset.Id,
                    InstallerName = installer,
                    Slug = GenerateSlug(asset.Name),
                    PublicEnabled = true
                };
            }
            else if (asset.Passport is not null && !string.IsNullOrWhiteSpace(installer))
            {
                asset.Passport.InstallerName = installer;
            }
        }

        await db.SaveChangesAsync();
        return Ok(ToResponse(asset));
    }
    private Guid? GetCurrentUserId()
    {
        var sub = User.FindFirstValue("sub") ?? User.FindFirstValue(ClaimTypes.NameIdentifier);
        return Guid.TryParse(sub, out var id) ? id : null;
    }
}