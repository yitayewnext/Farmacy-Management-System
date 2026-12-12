using FFS.Api.Authorization;
using FFS.Implementation.DTOs.Platform;
using FFS.Implementation.Interfaces.Jobs;
using FFS.Shared.Api;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FFS.Api.Controllers.V1.Platform;

[Authorize(Policy = ApiPolicies.SuperAdmin)]
public sealed class JobsController(IJobService jobs) : ApiControllerBase
{
    [HttpGet]
    public async Task<ActionResult<ApiResponse<JobBoardDto>>> List(CancellationToken cancellationToken) =>
        Envelope(await jobs.ListAsync(cancellationToken));

    /// <summary>Runs a job now and waits for it. The scheduled run still happens.</summary>
    [HttpPost("{name}/run")]
    public async Task<ActionResult<ApiResponse<JobDto>>> Run(string name, CancellationToken cancellationToken) =>
        Envelope(await jobs.RunNowAsync(name, cancellationToken));
}
