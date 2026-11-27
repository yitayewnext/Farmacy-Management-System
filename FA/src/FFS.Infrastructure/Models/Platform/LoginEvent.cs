namespace FFS.Infrastructure.Models.Platform;

public sealed class LoginEvent : EntityBase
{
    public Guid? UserId { get; set; }
    public string Email { get; set; } = string.Empty;
    public bool Succeeded { get; set; }
    public string FailureReason { get; set; } = string.Empty;
    public DateTimeOffset OccurredAt { get; set; }
    public string? IpAddress { get; set; }
    public string? UserAgent { get; set; }
}
