using System.Net;
using System.Net.Mail;
using FFS.Implementation.Interfaces.Jobs;
using Microsoft.Extensions.Options;

namespace FFS.Api.Services;

public sealed class EmailOptions
{
    /// <summary>The address people open the UI at; links in emails point here.</summary>
    public string PublicOrigin { get; set; } = string.Empty;
    public string SmtpHost { get; set; } = string.Empty;
    public int SmtpPort { get; set; } = 587;
    public string FromAddress { get; set; } = string.Empty;
    public string UserName { get; set; } = string.Empty;
    public string Password { get; set; } = string.Empty;
    public bool Enabled => !string.IsNullOrWhiteSpace(SmtpHost);
}

public sealed class SmtpEmailSender(IOptions<EmailOptions> options) : IEmailSender
{
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(30);

    public bool Enabled => options.Value.Enabled;

    public async Task SendAsync(EmailMessage message, CancellationToken cancellationToken = default)
    {
        var config = options.Value;
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        timeout.CancelAfter(Timeout);
        using var client = new SmtpClient(config.SmtpHost, config.SmtpPort) { EnableSsl = true };
        if (config.UserName.Length > 0)
        {
            client.Credentials = new NetworkCredential(config.UserName, config.Password);
        }

        using var mail = new MailMessage(config.FromAddress, message.To, message.Subject, message.Body);
        await client.SendMailAsync(mail, timeout.Token);
    }
}
