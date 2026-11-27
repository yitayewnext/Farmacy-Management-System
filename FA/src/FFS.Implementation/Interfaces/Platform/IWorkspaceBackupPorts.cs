namespace FFS.Implementation.Interfaces.Platform;

public sealed record WorkspaceBackupSection(
    string Label,
    IReadOnlyList<object> Records);

public interface IWorkspaceBackupQuery
{
    Task<IReadOnlyList<(string Label, int Count)>> CountsAsync(
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<WorkspaceBackupSection>> SectionsAsync(
        CancellationToken cancellationToken = default);
}
