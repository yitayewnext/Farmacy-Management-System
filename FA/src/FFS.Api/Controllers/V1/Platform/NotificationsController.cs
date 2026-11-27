using FFS.Api.Authorization;
using FFS.Implementation.DTOs.Platform;
using FFS.Implementation.Interfaces.Platform;
using FFS.Shared.Api;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FFS.Api.Controllers.V1.Platform;

[Authorize]
public sealed class NotificationsController(INotificationService notifications) : ApiControllerBase
{
    [HttpGet]
    public async Task<ActionResult<ApiResponse<NotificationInboxDto>>> Inbox(
        CancellationToken cancellationToken) =>
        Envelope(await notifications.InboxAsync(cancellationToken));

    [HttpPost("read")]
    public async Task<ActionResult<ApiResponse<NotificationActionResult>>> MarkRead(
        [FromBody] MarkNotificationsReadRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await notifications.MarkReadAsync(request, cancellationToken));

    [HttpPost("read-all")]
    public async Task<ActionResult<ApiResponse<NotificationActionResult>>> MarkAllRead(
        CancellationToken cancellationToken) =>
        Envelope(await notifications.MarkAllReadAsync(cancellationToken));

    [HttpDelete("read/{id}")]
    public async Task<ActionResult<ApiResponse<NotificationActionResult>>> MarkUnread(
        string id,
        CancellationToken cancellationToken) =>
        Envelope(await notifications.MarkUnreadAsync(id, cancellationToken));
}
