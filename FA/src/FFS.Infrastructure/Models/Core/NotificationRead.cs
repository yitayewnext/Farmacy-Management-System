using FFS.Infrastructure.Models.Auth;

namespace FFS.Infrastructure.Models.Core;

public sealed class NotificationRead
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid UserId { get; set; }
    public AppUser User { get; set; } = null!;
    public string NotificationKey { get; set; } = string.Empty;
    public DateTimeOffset ReadAt { get; set; }
}
