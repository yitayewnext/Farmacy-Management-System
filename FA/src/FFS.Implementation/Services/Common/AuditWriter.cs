using FFS.Implementation.Interfaces.Platform;
using FFS.Infrastructure.Models.Platform;
using FFS.Shared.Authentication;
using FFS.Shared.Constants;
using FFS.Shared.Time;

namespace FFS.Implementation.Services.Common;

public interface IAuditWriter
{
    void Write(
        string action,
        string entity,
        string? entityId,
        string detail,
        string category,
        string severity = AuditSeverities.Info,
        string reference = "",
        Guid? actorUserId = null,
        string? actorName = null,
        string? actorRole = null);
}

public sealed class AuditWriter(
    IAuditEntryRepository audits,
    ICurrentUserService currentUser,
    IClock clock) : IAuditWriter
{
    public void Write(
        string action,
        string entity,
        string? entityId,
        string detail,
        string category,
        string severity = AuditSeverities.Info,
        string reference = "",
        Guid? actorUserId = null,
        string? actorName = null,
        string? actorRole = null)
    {
        audits.Add(new AuditEntry
        {
            OccurredAt = clock.UtcNow,
            ActorUserId = actorUserId ?? currentUser.UserId,
            ActorName = actorName ?? currentUser.Name ?? "System",
            ActorRole = actorRole ?? currentUser.Role ?? "System",
            Action = action,
            Entity = entity,
            EntityId = entityId,
            Detail = detail,
            Category = category,
            Severity = severity,
            Reference = reference,
            BranchId = currentUser.BranchId
        });
    }
}
