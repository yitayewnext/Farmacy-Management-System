using FFS.Api.Authorization;
using FFS.Implementation.DTOs.Platform;
using FFS.Implementation.Interfaces.Platform;
using FFS.Shared.Api;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FFS.Api.Controllers.V1.Platform;

[Authorize]
public sealed class SearchController(ISearchService search) : ApiControllerBase
{
    [HttpGet]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<SearchGroupDto>>>> Find(
        [FromQuery] string? query,
        CancellationToken cancellationToken) =>
        Envelope(await search.SearchAsync(query ?? string.Empty, cancellationToken));
}
