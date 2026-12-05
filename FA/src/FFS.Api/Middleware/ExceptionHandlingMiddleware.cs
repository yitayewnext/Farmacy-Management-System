using System.Diagnostics;
using System.Text.Json;
using FFS.Shared.Api;
using FFS.Shared.Exceptions;
using FluentValidation;
using Microsoft.EntityFrameworkCore;

namespace FFS.Api.Middleware;

public sealed class ExceptionHandlingMiddleware(
    RequestDelegate next,
    ILogger<ExceptionHandlingMiddleware> logger,
    IHostEnvironment environment)
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    public async Task InvokeAsync(HttpContext context)
    {
        try
        {
            await next(context);
        }
        catch (Exception exception) when (!context.Response.HasStarted)
        {
            await WriteAsync(context, exception);
        }
    }

    private async Task WriteAsync(HttpContext context, Exception exception)
    {
        var traceId = Activity.Current?.Id ?? context.TraceIdentifier;

        var (status, message, errors) = exception switch
        {
            AppException app => (app.StatusCode, app.Message, app.Errors),
            ValidationException validation => (
                StatusCodes.Status400BadRequest,
                "Please correct the highlighted fields.",
                (IReadOnlyList<ApiError>?)validation.Errors
                    .Select(failure => new ApiError(failure.PropertyName, failure.ErrorMessage))
                    .ToList()),
            BadHttpRequestException => (
                StatusCodes.Status400BadRequest,
                "The request could not be read. Check the submitted values and try again.",
                null),
            DbUpdateConcurrencyException => (
                StatusCodes.Status409Conflict,
                "This record changed while you were editing it. Reload and try again.",
                null),
            DbUpdateException => (
                StatusCodes.Status409Conflict,
                "The change conflicts with existing data. Reload and try again.",
                null),
            UnauthorizedAccessException => (
                StatusCodes.Status401Unauthorized,
                "Authentication is required.",
                null),
            _ => (
                StatusCodes.Status500InternalServerError,
                "Something went wrong on our side. Try again or contact your administrator.",
                null)
        };

        if (status >= StatusCodes.Status500InternalServerError)
        {
            logger.LogError(exception, "Unhandled exception on {Method} {Path}", context.Request.Method, context.Request.Path);
        }
        else if (status != StatusCodes.Status400BadRequest)
        {
            logger.LogWarning("Request rejected with {StatusCode} on {Method} {Path}", status, context.Request.Method, context.Request.Path);
        }

        if (environment.IsDevelopment() && status >= StatusCodes.Status500InternalServerError)
        {
            message = $"{message} ({exception.GetType().Name}: {exception.Message})";
        }

        context.Response.Clear();
        context.Response.StatusCode = status;
        context.Response.ContentType = "application/json";

        var payload = ApiResponse<object?>.Fail(message, errors, traceId);
        await context.Response.WriteAsync(JsonSerializer.Serialize(payload, JsonOptions));
    }
}
