using FFS.Infrastructure.Models;
using FFS.Shared.Authentication;
using FFS.Shared.Time;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace FFS.Infrastructure.DataContexts.Interceptors;

public sealed class AuditFieldsInterceptor(ICurrentUserService currentUser, IClock clock)
    : SaveChangesInterceptor
{
    public override InterceptionResult<int> SavingChanges(
        DbContextEventData eventData,
        InterceptionResult<int> result)
    {
        Apply(eventData.Context);
        return base.SavingChanges(eventData, result);
    }

    public override ValueTask<InterceptionResult<int>> SavingChangesAsync(
        DbContextEventData eventData,
        InterceptionResult<int> result,
        CancellationToken cancellationToken = default)
    {
        Apply(eventData.Context);
        return base.SavingChangesAsync(eventData, result, cancellationToken);
    }

    private void Apply(DbContext? context)
    {
        if (context is null or FFSDbContext { PreserveAuditFields: true })
        {
            return;
        }

        var now = clock.UtcNow;
        var actor = currentUser.UserId;

        foreach (var entry in context.ChangeTracker.Entries())
        {
            if (entry.Entity is IAuditable auditable)
            {
                switch (entry.State)
                {
                    case EntityState.Added:
                        if (auditable.CreatedAt == default)
                        {
                            auditable.CreatedAt = now;
                        }

                        auditable.CreatedByUserId ??= actor;
                        break;
                    case EntityState.Modified:
                        auditable.UpdatedAt = now;
                        auditable.UpdatedByUserId = actor;
                        break;
                }
            }

            if (entry.Entity is IVersioned versioned &&
                entry.State is EntityState.Added or EntityState.Modified)
            {
                versioned.Version++;
            }
        }
    }
}
