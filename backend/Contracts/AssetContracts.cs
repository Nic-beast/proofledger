namespace ProofLedger.Api.Contracts;

public record CreateAssetRequest(
    Guid UserId,
    string Name,
    string? SerialNumber,
    DateOnly InstallDate,
    int WarrantyMonths,
    string? ReceiptUrl,
    string? InstallerName
);

public record AssetResponse(
    Guid Id,
    string Name,
    string? SerialNumber,
    DateOnly InstallDate,
    DateOnly ExpiryDate,
    string Status,
    string? ReceiptUrl,
    string? PassportSlug
);
