namespace FFS.Implementation.DTOs.Platform;

public sealed class AuditEntryDto
{
    public Guid Id { get; init; }
    public DateTimeOffset At { get; init; }
    public string Actor { get; init; } = string.Empty;
    public string Role { get; init; } = string.Empty;
    public string Action { get; init; } = string.Empty;
    public string Entity { get; init; } = string.Empty;
    public string? EntityId { get; init; }
    public string Detail { get; init; } = string.Empty;
    public string Category { get; init; } = string.Empty;
    public string Severity { get; init; } = string.Empty;
    public string Reference { get; init; } = string.Empty;
    public Guid? BranchId { get; init; }
    public string BranchName { get; init; } = string.Empty;
    public string? IpAddress { get; init; }
}

public sealed class AuditExportDto
{
    public string FileName { get; init; } = string.Empty;
    public string ContentType { get; init; } = "text/csv";
    public string Content { get; init; } = string.Empty;
    public int Rows { get; init; }
}
