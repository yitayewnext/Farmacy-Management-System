using FFS.Implementation.DTOs.Platform;

namespace FFS.Implementation.Interfaces.Platform;

public interface INotificationService
{
    Task<NotificationInboxDto> InboxAsync(CancellationToken cancellationToken);

    Task<NotificationActionResult> MarkReadAsync(
        MarkNotificationsReadRequest request,
        CancellationToken cancellationToken);

    Task<NotificationActionResult> MarkAllReadAsync(CancellationToken cancellationToken);

    Task<NotificationActionResult> MarkUnreadAsync(
        string id,
        CancellationToken cancellationToken);
}
