using FFS.Infrastructure.Models.Auth;

namespace FFS.Infrastructure.Models.Core;

public sealed class UserPreference : AuditableEntity
{
    public Guid UserId { get; set; }
    public AppUser User { get; set; } = null!;
    public bool LowStock { get; set; } = true;
    public bool Expiry { get; set; } = true;
    public bool Transfers { get; set; } = true;
    public bool Claims { get; set; } = true;
    public bool Requisitions { get; set; }
    public bool DailySummary { get; set; } = true;
    public bool WeeklyReport { get; set; }
    public int SessionTimeoutMinutes { get; set; } = 30;
    public DateOnly? LastPasswordChangeAt { get; set; }
}
