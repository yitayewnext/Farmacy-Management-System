namespace FFS.Implementation.Interfaces.Jobs;

public sealed record EmailMessage(string To, string Subject, string Body);

public interface IEmailSender
{
    /// <summary>False until an SMTP host is configured.</summary>
    bool Enabled { get; }

    Task SendAsync(EmailMessage message, CancellationToken cancellationToken = default);
}

public interface IStaffInvitationMailer
{
    bool Enabled { get; }

    Task SendAsync(string address, string name, string token, CancellationToken cancellationToken = default);
}

/// <summary>Text messages. No provider is chosen yet, so the registered sender is always disabled.</summary>
public interface ISmsSender
{
    bool Enabled { get; }

    Task SendAsync(string phone, string text, CancellationToken cancellationToken = default);
}

public sealed class DisabledSmsSender : ISmsSender
{
    public bool Enabled => false;

    public Task SendAsync(string phone, string text, CancellationToken cancellationToken = default) =>
        throw new InvalidOperationException("No SMS provider is configured.");
}
