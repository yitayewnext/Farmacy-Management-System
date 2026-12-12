namespace FFS.Implementation.DTOs.Platform;

public sealed class NotificationDto
{
    public string Id { get; init; } = string.Empty;
    public string Kind { get; init; } = string.Empty;
    public string Title { get; init; } = string.Empty;
    public string Detail { get; init; } = string.Empty;
    public string Meta { get; init; } = string.Empty;
    public string Severity { get; init; } = "info";
    public string Route { get; init; } = string.Empty;
    public bool Read { get; init; }
}

public sealed class NotificationCountsDto
{
    public int LowStock { get; init; }
    public int Expiry { get; init; }
    public int Claim { get; init; }
    public int Requisition { get; init; }
    public int Transfer { get; init; }
    public int Summary { get; init; }
    public int Licence { get; init; }
    public int System { get; init; }
}

public sealed class NotificationInboxDto
{
    public IReadOnlyList<NotificationDto> Items { get; init; } = [];
    public NotificationCountsDto Counts { get; init; } = new();
    public int Total { get; init; }
    public int Unread { get; init; }
}

public sealed class MarkNotificationsReadRequest
{
    public IReadOnlyList<string> Ids { get; set; } = [];
}

public sealed class NotificationActionResult
{
    public int Updated { get; init; }
    public int Unread { get; init; }
}
