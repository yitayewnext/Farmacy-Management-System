using FFS.Api.Extensions;
using FFS.Api.Filters;
using FFS.Api.Middleware;
using FFS.Api.OpenApi;
using FFS.Api.Services;
using FFS.Implementation;
using FFS.Implementation.DTOs.Core;
using FFS.Implementation.Services.Dispensing;
using FFS.Infrastructure;
using FFS.Infrastructure.DataContexts;
using FFS.Shared.Api;
using FFS.Shared.Authentication;
using Microsoft.AspNetCore.DataProtection;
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
builder.Services.AddSingleton(new DrugInteractionCatalog(builder.Configuration["DrugInteractions:CatalogPath"]));
builder.Services.AddFFSSecurity(builder.Configuration);
var protection = builder.Services.AddDataProtection().SetApplicationName("FFS");
if (builder.Configuration["DataProtection:KeyDirectory"] is { Length: > 0 } keyDirectory)
{
    protection.PersistKeysToFileSystem(new DirectoryInfo(keyDirectory));
}
builder.Services.AddOptions<PasswordResetOptions>().BindConfiguration("PasswordReset").Validate(
    settings => !settings.Enabled ||
        (Uri.TryCreate(settings.PublicOrigin, UriKind.Absolute, out var origin) &&
         (origin.Scheme == Uri.UriSchemeHttps || (builder.Environment.IsDevelopment() && origin.IsLoopback)) &&
         string.IsNullOrEmpty(origin.UserInfo) &&
         !string.IsNullOrWhiteSpace(settings.FromAddress) && settings.SmtpPort is > 0 and <= 65535),
    "Configure an HTTPS public origin and SMTP sender for password recovery.").ValidateOnStart();
builder.Services.AddScoped<PasswordResetService>();
builder.Services.AddSingleton<PasswordResetQueue>();
builder.Services.AddSingleton<IPasswordResetMailer, SmtpPasswordResetMailer>();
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

var app = builder.Build();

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
