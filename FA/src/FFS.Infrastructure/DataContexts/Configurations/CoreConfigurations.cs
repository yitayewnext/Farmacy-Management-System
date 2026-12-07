using FFS.Infrastructure.Models.Core;
using FFS.Shared.Constants;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace FFS.Infrastructure.DataContexts.Configurations;

public sealed class BranchConfiguration : IEntityTypeConfiguration<Branch>
{
    public void Configure(EntityTypeBuilder<Branch> builder)
    {
        builder.ToTable("Branches", DbSchemas.Core);
        builder.Property(x => x.Code).HasMaxLength(40).IsRequired();
        builder.Property(x => x.Name).HasMaxLength(200).IsRequired();
        builder.Property(x => x.Kind).HasMaxLength(20).IsRequired();
        builder.Property(x => x.State).HasMaxLength(30).IsRequired();
        builder.Property(x => x.City).HasMaxLength(120);
        builder.Property(x => x.ManagerName).HasMaxLength(200);
        builder.Property(x => x.Phone).HasMaxLength(40);
        builder.Property(x => x.Address).HasMaxLength(400);
        builder.Property(x => x.Hours).HasMaxLength(120);
        builder.Property(x => x.LicenceNo).HasMaxLength(80);
        builder.HasIndex(x => x.Code).IsUnique();
        builder.HasMany(x => x.Shifts)
            .WithOne(x => x.Branch)
            .HasForeignKey(x => x.BranchId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}

public sealed class StaffShiftConfiguration : IEntityTypeConfiguration<StaffShift>
{
    public void Configure(EntityTypeBuilder<StaffShift> builder)
    {
        builder.ToTable("Shifts", DbSchemas.Core);
        builder.Property(x => x.Number).HasMaxLength(40).IsRequired();
        builder.Property(x => x.Note).HasMaxLength(1000);
        builder.HasIndex(x => x.Number).IsUnique();
        builder.HasIndex(x => new { x.BranchId, x.OpenedAt });
    }
}

public sealed class OrganizationSettingsConfiguration : IEntityTypeConfiguration<OrganizationSettings>
{
    public void Configure(EntityTypeBuilder<OrganizationSettings> builder)
    {
        builder.ToTable("Settings", DbSchemas.Core);
        builder.Property(x => x.LegalName).HasMaxLength(200).IsRequired();
        builder.Property(x => x.TradingName).HasMaxLength(200);
        builder.Property(x => x.Tin).HasMaxLength(40);
        builder.Property(x => x.LicenseNumber).HasMaxLength(80);
        builder.Property(x => x.Phone).HasMaxLength(40);
        builder.Property(x => x.Email).HasMaxLength(256);
        builder.Property(x => x.Address).HasMaxLength(400);
        builder.Property(x => x.VatRate).HasPrecision(5, 2);
        builder.Property(x => x.Currency).HasMaxLength(10).IsRequired();
        builder.Property(x => x.Rounding).HasMaxLength(10).IsRequired();
        builder.Property(x => x.InvoicePrefix).HasMaxLength(20).IsRequired();
        builder.Property(x => x.ReceiptPrefix).HasMaxLength(20).IsRequired();
        builder.Property(x => x.ReceiptFooter).HasMaxLength(1000);
    }
}

public sealed class UserPreferenceConfiguration : IEntityTypeConfiguration<UserPreference>
{
    public void Configure(EntityTypeBuilder<UserPreference> builder)
    {
        builder.ToTable("UserPreferences", DbSchemas.Core);
        builder.HasIndex(x => x.UserId).IsUnique();
        builder.HasOne(x => x.User)
            .WithOne()
            .HasForeignKey<UserPreference>(x => x.UserId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class NotificationReadConfiguration : IEntityTypeConfiguration<NotificationRead>
{
    public void Configure(EntityTypeBuilder<NotificationRead> builder)
    {
        builder.ToTable("NotificationReads", DbSchemas.Core);
        builder.Property(x => x.NotificationKey).HasMaxLength(200).IsRequired();
        builder.HasIndex(x => new { x.UserId, x.NotificationKey }).IsUnique();
        builder.HasOne(x => x.User)
            .WithMany()
            .HasForeignKey(x => x.UserId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class DocumentSequenceConfiguration : IEntityTypeConfiguration<DocumentSequence>
{
    public void Configure(EntityTypeBuilder<DocumentSequence> builder)
    {
        builder.ToTable("DocumentSequences", DbSchemas.Core);
        builder.Property(x => x.Name).HasMaxLength(40).IsRequired();
        builder.Property(x => x.Prefix).HasMaxLength(40).IsRequired().IsConcurrencyToken();
        builder.Property(x => x.NextNumber).IsConcurrencyToken();
        builder.HasIndex(x => x.Name).IsUnique();
    }
}
