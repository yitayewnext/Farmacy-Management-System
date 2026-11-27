using FFS.Shared.Api;

namespace FFS.Shared.Exceptions;

public abstract class AppException : Exception
{
    protected AppException(
        string message,
        int statusCode,
        string code,
        IReadOnlyList<ApiError>? errors = null,
        Exception? innerException = null)
        : base(message, innerException)
    {
        StatusCode = statusCode;
        Code = code;
        Errors = errors;
    }

    public int StatusCode { get; }
    public string Code { get; }
    public IReadOnlyList<ApiError>? Errors { get; }
}

public sealed class AppNotFoundException : AppException
{
    public AppNotFoundException(string message, string? code = null)
        : base(message, StatusCodes.Status404NotFound, code ?? "not_found") { }

    public static AppNotFoundException For(string entity, object id) =>
        new($"{entity} '{id}' was not found.", "not_found");
}

public class ValidationAppException : AppException
{
    public ValidationAppException(IEnumerable<ApiError> errors, string message = "One or more validation errors occurred.")
        : base(message, StatusCodes.Status400BadRequest, "validation_failed", errors.ToList()) { }

    public ValidationAppException(string field, string message)
        : this([new ApiError(field, message)]) { }
}

public sealed class UnauthorizedAppException : AppException
{
    public UnauthorizedAppException(string message = "Authentication is required.")
        : base(message, StatusCodes.Status401Unauthorized, "unauthorized") { }
}

public sealed class ForbiddenAppException : AppException
{
    public ForbiddenAppException(string message = "You do not have permission to perform this action.")
        : base(message, StatusCodes.Status403Forbidden, "forbidden") { }
}

public class ConflictAppException : AppException
{
    public ConflictAppException(string message, string? code = null)
        : base(message, StatusCodes.Status409Conflict, code ?? "conflict") { }
}

public class BusinessRuleAppException : AppException
{
    public BusinessRuleAppException(string message, string? code = null)
        : base(message, StatusCodes.Status400BadRequest, code ?? "business_rule") { }
}

internal static class StatusCodes
{
    public const int Status400BadRequest = 400;
    public const int Status401Unauthorized = 401;
    public const int Status403Forbidden = 403;
    public const int Status404NotFound = 404;
    public const int Status409Conflict = 409;
    public const int Status500InternalServerError = 500;
}
