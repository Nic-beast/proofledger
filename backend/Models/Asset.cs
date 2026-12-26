namespace ProofLedger.Api.Models;

public class Asset
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid UserId { get; set; }
    public string Name { get; set; } = string.Empty;
    public string? SerialNumber { get; set; }
    public DateOnly InstallDate { get; set; }
    public int WarrantyMonths { get; set; } = 24;
    public string? ReceiptUrl { get; set; }
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;

    public Passport? Passport { get; set; }
}
