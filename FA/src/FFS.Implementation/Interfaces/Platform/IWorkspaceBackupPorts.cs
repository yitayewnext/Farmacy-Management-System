using System.Text.Json;
using FFS.Implementation.DTOs.Platform;

namespace FFS.Implementation.Interfaces.Platform;

public sealed record WorkspaceBackupSection(
    string Label,
    IReadOnlyList<object> Records);

public interface IWorkspaceRestore
{
    Task<RestoreResultDto> RestoreAsync(JsonElement snapshot, CancellationToken cancellationToken);
}

public interface IWorkspaceBackupQuery
{
    Task<IReadOnlyList<(string Label, int Count)>> CountsAsync(
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<WorkspaceBackupSection>> SectionsAsync(
        CancellationToken cancellationToken = default);
}
