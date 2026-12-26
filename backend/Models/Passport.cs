namespace ProofLedger.Api.Models;

public class Passport
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid AssetId { get; set; }
    public string Slug { get; set; } = string.Empty;
    public string InstallerName { get; set; } = string.Empty;
    public bool PublicEnabled { get; set; } = true;
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;

    public Asset? Asset { get; set; }
}
