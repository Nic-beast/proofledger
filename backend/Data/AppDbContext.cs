using Microsoft.EntityFrameworkCore;
using ProofLedger.Api.Models;

namespace ProofLedger.Api.Data;

public class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
    public DbSet<Asset> Assets => Set<Asset>();
    public DbSet<Passport> Passports => Set<Passport>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<Asset>(entity =>
        {
            entity.ToTable("assets");
            entity.HasKey(e => e.Id);

            entity.Property(e => e.Id).HasColumnName("id");
            entity.Property(e => e.UserId).HasColumnName("user_id");
            entity.Property(e => e.Name).HasColumnName("name").HasMaxLength(200).IsRequired();
            entity.Property(e => e.SerialNumber).HasColumnName("serial_number").HasMaxLength(120);
            entity.Property(e => e.InstallDate).HasColumnName("install_date");
            entity.Property(e => e.WarrantyMonths).HasColumnName("warranty_months");
            entity.Property(e => e.ReceiptUrl).HasColumnName("receipt_url");
            entity.Property(e => e.CreatedAtUtc).HasColumnName("created_at_utc");
        });

        modelBuilder.Entity<Passport>(entity =>
        {
            entity.ToTable("passports");
            entity.HasKey(e => e.Id);
            entity.HasIndex(e => e.Slug).IsUnique();

            entity.Property(e => e.Id).HasColumnName("id");
            entity.Property(e => e.AssetId).HasColumnName("asset_id");
            entity.Property(e => e.Slug).HasColumnName("slug").HasMaxLength(64).IsRequired();
            entity.Property(e => e.InstallerName).HasColumnName("installer_name").HasMaxLength(160).IsRequired();
            entity.Property(e => e.PublicEnabled).HasColumnName("public_enabled");
            entity.Property(e => e.CreatedAtUtc).HasColumnName("created_at_utc");

            entity.HasOne(e => e.Asset)
                  .WithOne(a => a.Passport)
                  .HasForeignKey<Passport>(e => e.AssetId)
                  .OnDelete(DeleteBehavior.Cascade);
        });
    }
}
