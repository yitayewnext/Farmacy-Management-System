using FFS.Infrastructure.Models.Inventory;
using FFS.Infrastructure.Models.Procurement;
using FFS.Shared.Constants;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace FFS.Infrastructure.DataContexts.Configurations;

public sealed class MedicineConfiguration : IEntityTypeConfiguration<Medicine>
{
    public void Configure(EntityTypeBuilder<Medicine> builder)
    {
        builder.ToTable("Medicines", DbSchemas.Inventory);
        builder.Property(x => x.Generic).HasMaxLength(200).IsRequired();
        builder.Property(x => x.Brand).HasMaxLength(200).IsRequired();
        builder.Property(x => x.Form).HasMaxLength(40).IsRequired();
        builder.Property(x => x.Strength).HasMaxLength(80);
        builder.Property(x => x.Category).HasMaxLength(120).IsRequired();
        builder.Property(x => x.Schedule).HasMaxLength(10).IsRequired();
        builder.Property(x => x.ControlledSchedule).HasMaxLength(20);
        builder.Property(x => x.Sku).HasMaxLength(40).IsRequired();
        builder.Property(x => x.Barcode).HasMaxLength(80);
        builder.Property(x => x.UnitsPerPack).HasDefaultValue(1);
        builder.Property(x => x.PacksPerBox).HasDefaultValue(1);
        builder.Property(x => x.UnitPrice).HasPrecision(18, 2);
        builder.Property(x => x.CostPrice).HasPrecision(18, 4);
        builder.Property(x => x.Shelf).HasMaxLength(40);
        builder.Property(x => x.Storage).HasMaxLength(80);
        builder.HasIndex(x => x.Sku).IsUnique();
        builder.HasIndex(x => x.Barcode);
        builder.HasIndex(x => new { x.Generic, x.Brand });
        builder.HasOne<Supplier>()
            .WithMany()
            .HasForeignKey(x => x.PreferredSupplierId)
            .OnDelete(DeleteBehavior.Restrict);
        builder.HasMany(x => x.Batches)
            .WithOne(x => x.Medicine)
            .HasForeignKey(x => x.MedicineId)
            .OnDelete(DeleteBehavior.Restrict);
        builder.HasMany(x => x.Adjustments)
            .WithOne(x => x.Medicine)
            .HasForeignKey(x => x.MedicineId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}

public sealed class BatchConfiguration : IEntityTypeConfiguration<Batch>
{
    public void Configure(EntityTypeBuilder<Batch> builder)
    {
        builder.ToTable("Batches", DbSchemas.Inventory);
        builder.Property(x => x.BatchNo).HasMaxLength(80).IsRequired();
        builder.Property(x => x.UnitCost).HasPrecision(18, 4);
        builder.Property(x => x.Location).HasMaxLength(40);
        builder.Property(x => x.Note).HasMaxLength(1000);
        builder.HasIndex(x => new { x.BranchId, x.MedicineId, x.BatchNo }).IsUnique();
        builder.HasIndex(x => x.Expiry);
        builder.HasIndex(x => new { x.BranchId, x.QuantityOnHand });
        builder.HasOne(x => x.Branch)
            .WithMany()
            .HasForeignKey(x => x.BranchId)
            .OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Supplier>()
            .WithMany()
            .HasForeignKey(x => x.SupplierId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}

public sealed class StockAdjustmentConfiguration : IEntityTypeConfiguration<StockAdjustment>
{
    public void Configure(EntityTypeBuilder<StockAdjustment> builder)
    {
        builder.ToTable("StockAdjustments", DbSchemas.Inventory);
        builder.Property(x => x.Number).HasMaxLength(40).IsRequired();
        builder.Property(x => x.Reason).HasMaxLength(40).IsRequired();
        builder.Property(x => x.Note).HasMaxLength(1000);
        builder.HasIndex(x => x.Number).IsUnique();
        builder.HasIndex(x => new { x.BranchId, x.LoggedAt });
        builder.HasOne(x => x.Batch)
            .WithMany()
            .HasForeignKey(x => x.BatchId)
            .OnDelete(DeleteBehavior.Restrict);
        builder.HasOne(x => x.Branch)
            .WithMany()
            .HasForeignKey(x => x.BranchId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}

public sealed class StockCountConfiguration : IEntityTypeConfiguration<StockCount>
{
    public void Configure(EntityTypeBuilder<StockCount> builder)
    {
        builder.ToTable("StockCounts", DbSchemas.Inventory);
        builder.Property(x => x.Number).HasMaxLength(30).IsRequired();
        builder.Property(x => x.Status).HasMaxLength(20).IsRequired();
        builder.Property(x => x.Note).HasMaxLength(500);
        builder.HasIndex(x => x.Number).IsUnique();
        builder.HasIndex(x => new { x.BranchId, x.CreatedAt });
        builder.HasOne(x => x.Branch).WithMany().HasForeignKey(x => x.BranchId).OnDelete(DeleteBehavior.Restrict);
        builder.HasMany(x => x.Lines).WithOne().HasForeignKey(x => x.StockCountId);
    }
}

public sealed class StockCountLineConfiguration : IEntityTypeConfiguration<StockCountLine>
{
    public void Configure(EntityTypeBuilder<StockCountLine> builder)
    {
        builder.ToTable("StockCountLines", DbSchemas.Inventory);
        builder.HasIndex(x => new { x.StockCountId, x.BatchId }).IsUnique();
        builder.HasOne(x => x.Batch).WithMany().HasForeignKey(x => x.BatchId).OnDelete(DeleteBehavior.Restrict);
    }
}
