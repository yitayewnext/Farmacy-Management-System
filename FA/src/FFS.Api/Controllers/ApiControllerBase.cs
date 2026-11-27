using FFS.Shared.Api;
using Microsoft.AspNetCore.Mvc;

namespace FFS.Api.Controllers;

[ApiController]
[Route("api/v1/[controller]")]
public abstract class ApiControllerBase : ControllerBase
{
    protected ActionResult<ApiResponse<T>> Envelope<T>(T data, string? message = null) =>
        Ok(ApiResponse<T>.Ok(data, message, HttpContext.TraceIdentifier));

    protected ActionResult<ApiResponse<object?>> Acknowledged(string message) =>
        Ok(ApiResponse<object?>.Ok(null, message, HttpContext.TraceIdentifier));

    protected string? ClientIp => HttpContext.Connection.RemoteIpAddress?.ToString();

    protected string? ClientAgent =>
        Request.Headers.UserAgent.Count > 0 ? Request.Headers.UserAgent.ToString() : null;
}
