using FFS.Infrastructure.Models.Platform;
using FFS.Shared.Constants;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace FFS.Infrastructure.DataContexts.Configurations;

public sealed class AuditEntryConfiguration : IEntityTypeConfiguration<AuditEntry>
{
    public void Configure(EntityTypeBuilder<AuditEntry> builder)
    {
        builder.ToTable("AuditEntries", DbSchemas.Audit);
        builder.Property(x => x.ActorName).HasMaxLength(200);
        builder.Property(x => x.ActorRole).HasMaxLength(80);
        builder.Property(x => x.Action).HasMaxLength(200).IsRequired();
        builder.Property(x => x.Entity).HasMaxLength(120).IsRequired();
        builder.Property(x => x.EntityId).HasMaxLength(80);
        builder.Property(x => x.Detail).HasMaxLength(2000);
        builder.Property(x => x.Category).HasMaxLength(40).IsRequired();
        builder.Property(x => x.Severity).HasMaxLength(20).IsRequired();
        builder.Property(x => x.Reference).HasMaxLength(80);
        builder.Property(x => x.IpAddress).HasMaxLength(64);
        builder.HasIndex(x => x.OccurredAt);
        builder.HasIndex(x => new { x.Category, x.Severity });
        builder.HasIndex(x => new { x.Entity, x.EntityId });
    }
}

public sealed class LoginEventConfiguration : IEntityTypeConfiguration<LoginEvent>
{
    public void Configure(EntityTypeBuilder<LoginEvent> builder)
    {
        builder.ToTable("LoginEvents", DbSchemas.Audit);
        builder.Property(x => x.Email).HasMaxLength(256).IsRequired();
        builder.Property(x => x.FailureReason).HasMaxLength(200);
        builder.Property(x => x.IpAddress).HasMaxLength(64);
        builder.Property(x => x.UserAgent).HasMaxLength(512);
        builder.HasIndex(x => x.OccurredAt);
        builder.HasIndex(x => new { x.UserId, x.OccurredAt });
    }
}

public sealed class StoredFileConfiguration : IEntityTypeConfiguration<StoredFile>
{
    public void Configure(EntityTypeBuilder<StoredFile> builder)
    {
        builder.ToTable("Files", DbSchemas.Storage);
        builder.Property(x => x.FileName).HasMaxLength(260).IsRequired();
        builder.Property(x => x.ContentType).HasMaxLength(120).IsRequired();
        builder.Property(x => x.StoragePath).HasMaxLength(512).IsRequired();
        builder.Property(x => x.Sha256).HasMaxLength(64).IsRequired();
        builder.HasIndex(x => x.Sha256);
        builder.HasIndex(x => x.UploadedAt);
    }
}

public sealed class NotificationConfiguration : IEntityTypeConfiguration<Notification>
{
    public void Configure(EntityTypeBuilder<Notification> builder)
    {
        builder.ToTable("Notifications", DbSchemas.Core);
        builder.Property(x => x.Key).HasMaxLength(200).IsRequired();
        builder.Property(x => x.Kind).HasMaxLength(40).IsRequired();
        builder.Property(x => x.Title).HasMaxLength(300).IsRequired();
        builder.Property(x => x.Detail).HasMaxLength(1000);
        builder.Property(x => x.Severity).HasMaxLength(20).IsRequired();
        builder.HasIndex(x => x.Key).IsUnique();
        builder.HasIndex(x => new { x.ResolvedAt, x.RaisedAt });
    }
}

public sealed class JobRunConfiguration : IEntityTypeConfiguration<JobRun>
{
    public void Configure(EntityTypeBuilder<JobRun> builder)
    {
        builder.ToTable("JobRuns", DbSchemas.Core);
        builder.Property(x => x.Job).HasMaxLength(60).IsRequired();
        builder.Property(x => x.Period).HasMaxLength(80).IsRequired();
        builder.Property(x => x.Status).HasMaxLength(20).IsRequired();
        builder.Property(x => x.Detail).HasMaxLength(500);
        builder.HasIndex(x => new { x.Job, x.Period }).IsUnique();
        builder.HasIndex(x => x.StartedAt);
    }
}
