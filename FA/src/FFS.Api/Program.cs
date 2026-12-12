using FFS.Api.Extensions;
using FFS.Api.Filters;
using FFS.Api.Middleware;
using FFS.Api.OpenApi;
using FFS.Api.Services;
using FFS.Implementation;
using FFS.Implementation.DTOs.Core;
using FFS.Implementation.Interfaces.Jobs;
using FFS.Implementation.Services.Dispensing;
using FFS.Infrastructure;
using FFS.Infrastructure.DataContexts;
using FFS.Shared.Api;
using FFS.Shared.Authentication;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Mvc;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Mvc.ApplicationModels;
using Microsoft.EntityFrameworkCore;
using Serilog;

var builder = WebApplication.CreateBuilder(args);

builder.Host.UseSerilog((_, _, configuration) => configuration
    .MinimumLevel.Information()
    .Enrich.FromLogContext()
    .WriteTo.Console()
    .WriteTo.File(
        "logs/ffs-api-.log",
        rollingInterval: RollingInterval.Day,
        retainedFileCountLimit: 14));

builder.Services.AddHttpContextAccessor();
builder.Services.AddSingleton<ICurrentUserService, HttpContextCurrentUserService>();

builder.Services.AddFFSInfrastructure(builder.Configuration);
builder.Services.AddFFSApplication();
builder.Services.Configure<SupportContactDto>(builder.Configuration.GetSection("Support"));
builder.Services.AddSingleton(new DrugInteractionCatalog(
    builder.Configuration["DrugInteractions:CatalogPath"] is { Length: > 0 } catalogPath
        ? Path.Combine(builder.Environment.ContentRootPath, catalogPath)
        : null));
builder.Services.AddFFSSecurity(builder.Configuration);
var protection = builder.Services.AddDataProtection().SetApplicationName("FFS");
if (builder.Configuration["DataProtection:KeyDirectory"] is { Length: > 0 } keyDirectory)
{
    protection.PersistKeysToFileSystem(new DirectoryInfo(keyDirectory));
}
// "PasswordReset" is the section's original name; existing deployments keep working and "Email" wins.
builder.Services.AddOptions<EmailOptions>().BindConfiguration("PasswordReset").BindConfiguration("Email").Validate(
    settings => !settings.Enabled ||
        (Uri.TryCreate(settings.PublicOrigin, UriKind.Absolute, out var origin) &&
         (origin.Scheme == Uri.UriSchemeHttps || (builder.Environment.IsDevelopment() && origin.IsLoopback)) &&
         string.IsNullOrEmpty(origin.UserInfo) &&
         !string.IsNullOrWhiteSpace(settings.FromAddress) && settings.SmtpPort is > 0 and <= 65535),
    "Configure an HTTPS public origin and SMTP sender for email.").ValidateOnStart();
builder.Services.AddOptions<JobOptions>().BindConfiguration(JobOptions.SectionName).Validate(
    settings => settings.IsValid,
    "Jobs:BackupKeep must be at least 1, and Jobs:AuditRetentionDays must be 0 or at least 365.").ValidateOnStart();
builder.Services.AddSingleton<IEmailSender, SmtpEmailSender>();
builder.Services.AddHostedService<JobScheduler>();
builder.Services.AddScoped<PasswordResetService>();
builder.Services.AddSingleton<PasswordResetQueue>();
builder.Services.AddSingleton<IPasswordResetMailer, PasswordResetMailer>();
builder.Services.AddSingleton<IStaffInvitationMailer, StaffInvitationMailer>();
builder.Services.AddHostedService<PasswordResetDelivery>();
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddPolicy("password-reset", context => RateLimitPartition.GetFixedWindowLimiter(
        context.Connection.RemoteIpAddress?.ToString() ?? "local",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 10, Window = TimeSpan.FromMinutes(5) }));
});

var corsOrigins = builder.Configuration
    .GetSection("Cors:AllowedOrigins")
    .Get<string[]>() ?? ["http://localhost:1644", "http://localhost:4200"];

builder.Services.AddCors(options => options.AddDefaultPolicy(policy => policy
    .WithOrigins(corsOrigins)
    .AllowAnyHeader()
    .AllowAnyMethod()));

builder.Services.AddControllers(options =>
    {
        options.Filters.Add<ValidationFilter>();
        options.Conventions.Add(new RouteTokenTransformerConvention(new KebabCaseParameterTransformer()));
    })
    .ConfigureApiBehaviorOptions(options =>
    {
        options.InvalidModelStateResponseFactory = context =>
        {
            var errors = context.ModelState
                .Where(entry => entry.Value?.Errors.Count > 0)
                .SelectMany(entry => entry.Value!.Errors.Select(error => new ApiError(
                    entry.Key,
                    string.IsNullOrWhiteSpace(error.ErrorMessage)
                        ? "The value is not valid."
                        : error.ErrorMessage)))
                .ToList();

            var payload = ApiResponse<object?>.Fail(
                "Please correct the highlighted fields.",
                errors,
                context.HttpContext.TraceIdentifier);

            return new BadRequestObjectResult(payload);
        };
    });

builder.Services.AddFFSOpenApi();

var proxyNetworks = builder.Configuration.GetSection("ReverseProxy:Networks").Get<string[]>() ?? [];

var app = builder.Build();

// Off unless configured: trusting this header from anyone would let callers choose their own address.
if (proxyNetworks.Length > 0)
{
    var forwarded = new ForwardedHeadersOptions { ForwardedHeaders = ForwardedHeaders.XForwardedFor };
    foreach (var network in proxyNetworks)
    {
        forwarded.KnownIPNetworks.Add(System.Net.IPNetwork.Parse(network));
    }

    app.UseForwardedHeaders(forwarded);
}

app.UseSerilogRequestLogging();
app.UseMiddleware<ExceptionHandlingMiddleware>();

if (!app.Environment.IsDevelopment())
{
    app.UseHttpsRedirection();
}

app.UseCors();
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();
app.MapFFSOpenApi();
app.MapGet("/health", () => Results.Ok(new { status = "ok", time = DateTimeOffset.UtcNow }))
    .AllowAnonymous();

if (builder.Configuration.GetValue<bool>("Database:ApplyMigrationsOnStartup"))
{
    await using var scope = app.Services.CreateAsyncScope();
    var dbContext = scope.ServiceProvider.GetRequiredService<FFSDbContext>();
    await dbContext.Database.MigrateAsync();
}

app.Run();

public partial class Program { }
