using FFS.Infrastructure.DataContexts;
using FFS.Infrastructure.DataContexts.Interceptors;
using FFS.Infrastructure.Storage;
using FFS.Shared.Storage;
using FFS.Shared.Time;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace FFS.Infrastructure;

public static class DependencyInjection
{
    public const string ConnectionStringName = "Default";

    public static IServiceCollection AddFFSInfrastructure(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        var connectionString = configuration.GetConnectionString(ConnectionStringName);
        if (string.IsNullOrWhiteSpace(connectionString))
        {
            throw new InvalidOperationException(
                $"Connection string '{ConnectionStringName}' is not configured.");
        }

        services.AddSingleton<IClock, SystemClock>();

        var storageOptions = new StorageOptions
        {
            RootPath = configuration[$"{StorageOptions.SectionName}:RootPath"] ?? string.Empty,
            MaxFileBytes = long.TryParse(
                configuration[$"{StorageOptions.SectionName}:MaxFileBytes"],
                out var maxFileBytes) && maxFileBytes > 0
                ? maxFileBytes
                : StorageOptions.DefaultMaxFileBytes
        };
        services.AddSingleton(storageOptions);
        services.AddSingleton<IFileStorage, LocalFileStorage>();

        services.AddScoped<AuditFieldsInterceptor>();
        services.AddScoped<SessionContextInterceptor>();

        services.AddDbContext<FFSDbContext>((provider, options) =>
        {
            options.UseSqlServer(connectionString, sql =>
                sql.MigrationsAssembly(typeof(FFSDbContext).Assembly.FullName));
            options.AddInterceptors(
                provider.GetRequiredService<AuditFieldsInterceptor>(),
                provider.GetRequiredService<SessionContextInterceptor>());
        });

        return services;
    }
}
