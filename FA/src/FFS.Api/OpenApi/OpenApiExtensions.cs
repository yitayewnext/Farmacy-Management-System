using Scalar.AspNetCore;

namespace FFS.Api.OpenApi;

public static class OpenApiExtensions
{
    public static IServiceCollection AddFFSOpenApi(this IServiceCollection services)
    {
        services.AddOpenApi();
        return services;
    }

    public static WebApplication MapFFSOpenApi(this WebApplication app)
    {
        app.MapOpenApi();
        app.MapScalarApiReference(options => options
            .WithTitle("FFS API")
            .WithTheme(ScalarTheme.Purple));

        return app;
    }
}
