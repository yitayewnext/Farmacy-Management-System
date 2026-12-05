using System.Net;
using System.Net.Mail;
using System.Security.Cryptography;
using System.Threading.Channels;
using FFS.Implementation.Interfaces;
using FFS.Implementation.Interfaces.Auth;
using FFS.Implementation.Services.Common;
using FFS.Shared.Constants;
using FFS.Shared.Exceptions;
using FFS.Shared.Security;
using FFS.Shared.Time;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Options;

namespace FFS.Api.Services;

public sealed class PasswordResetOptions
{
    public string PublicOrigin { get; set; } = string.Empty;
    public string SmtpHost { get; set; } = string.Empty;
    public int SmtpPort { get; set; } = 587;
    public string FromAddress { get; set; } = string.Empty;
    public string UserName { get; set; } = string.Empty;
    public string Password { get; set; } = string.Empty;
    public bool Enabled => !string.IsNullOrWhiteSpace(SmtpHost);
}

public sealed class PasswordResetService(
    IDataProtectionProvider dataProtection,
    IUserAccountRepository users,
    IPasswordHasher hasher,
    IUnitOfWork unitOfWork,
    IAuditWriter audit,
    IClock clock)
{
    private readonly ITimeLimitedDataProtector _tokens =
        dataProtection.CreateProtector("FFS.PasswordReset.v1").ToTimeLimitedDataProtector();

    public async Task<string?> CreateTokenAsync(string email, CancellationToken cancellationToken)
    {
        var user = await users.FindByEmailAsync(email.Trim().ToLowerInvariant(), cancellationToken: cancellationToken);
        return user is null || user.Status != StaffStatuses.Active
            ? null
            : _tokens.Protect($"{user.Id:D}/{user.SecurityStamp}", TimeSpan.FromMinutes(30));
    }

    public async Task ResetAsync(string token, string password, CancellationToken cancellationToken)
    {
        if (!PasswordPolicy.IsAcceptable(password))
        {
            throw new ValidationAppException("newPassword", "Use a password of at least 8 characters.");
        }

        string[] parts;
        try
        {
            parts = _tokens.Unprotect(token).Split('/');
        }
        catch (CryptographicException)
        {
            throw InvalidLink();
        }

        if (parts.Length != 2 || !Guid.TryParse(parts[0], out var id)) throw InvalidLink();
        var user = await users.FindByIdAsync(id, tracking: true, cancellationToken: cancellationToken);
        if (user is null || user.Status != StaffStatuses.Active || user.SecurityStamp != parts[1])
        {
            throw InvalidLink();
        }

        user.PasswordHash = hasher.Hash(password);
        user.SecurityStamp = Guid.NewGuid().ToString("N");
        user.PasswordChangedAt = clock.Today;
        user.FailedLoginCount = 0;
        user.LockoutEnd = null;
        foreach (var refresh in await users.ListActiveRefreshTokensAsync(id, cancellationToken))
        {
            refresh.RevokedAt = clock.UtcNow;
        }

        audit.Write("Password reset", "User", id.ToString(), "Account password reset through a recovery link.",
            AuditCategories.Access, AuditSeverities.Warning, actorUserId: id, actorName: user.Name, actorRole: user.RoleCode);
        await unitOfWork.SaveChangesAsync(cancellationToken);
    }

    private static ValidationAppException InvalidLink() =>
        new("token", "This recovery link has expired or already been used. Request a new link.");
}

public sealed class PasswordResetQueue
{
    private readonly Channel<string> _requests = Channel.CreateBounded<string>(
        new BoundedChannelOptions(128) { SingleReader = true });

    public bool TryEnqueue(string email) => _requests.Writer.TryWrite(email);
    public IAsyncEnumerable<string> ReadAllAsync(CancellationToken cancellationToken) =>
        _requests.Reader.ReadAllAsync(cancellationToken);
}

public interface IPasswordResetMailer
{
    Task SendAsync(string email, string token, CancellationToken cancellationToken);
}

public sealed class SmtpPasswordResetMailer(IOptions<PasswordResetOptions> options) : IPasswordResetMailer
{
    public async Task SendAsync(string email, string token, CancellationToken cancellationToken)
    {
        var config = options.Value;
        var link = new Uri(new Uri(config.PublicOrigin), "/reset-password#" + Uri.EscapeDataString(token));
        using var client = new SmtpClient(config.SmtpHost, config.SmtpPort) { EnableSsl = true };
        if (config.UserName.Length > 0)
        {
            client.Credentials = new NetworkCredential(config.UserName, config.Password);
        }
        using var message = new MailMessage(config.FromAddress, email, "Reset your FFS password",
            $"Open this link within 30 minutes to reset your FFS password:\n\n{link}\n\n" +
            "If you did not request this, you can ignore this email.");
        await client.SendMailAsync(message, cancellationToken);
    }
}

public sealed class PasswordResetDelivery(
    PasswordResetQueue queue,
    IServiceScopeFactory scopes,
    IPasswordResetMailer mailer,
    ILogger<PasswordResetDelivery> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await foreach (var email in queue.ReadAllAsync(stoppingToken))
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                var service = scope.ServiceProvider.GetRequiredService<PasswordResetService>();
                var token = await service.CreateTokenAsync(email, stoppingToken);
                if (token is not null)
                {
                    using var timeout = CancellationTokenSource.CreateLinkedTokenSource(stoppingToken);
                    timeout.CancelAfter(TimeSpan.FromSeconds(30));
                    await mailer.SendAsync(email, token, timeout.Token);
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception exception)
            {
                logger.LogWarning("Password recovery delivery failed ({FailureType}).", exception.GetType().Name);
            }
        }
    }
}
