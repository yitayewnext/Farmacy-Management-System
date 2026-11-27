namespace FFS.Implementation.DTOs.Platform;

public sealed class SearchResultDto
{
    public string Id { get; init; } = string.Empty;
    public string Group { get; init; } = string.Empty;
    public string Title { get; init; } = string.Empty;
    public string Subtitle { get; init; } = string.Empty;
    public string Meta { get; init; } = string.Empty;
    public string Tone { get; init; } = "neutral";
    public string Url { get; init; } = string.Empty;
    public IReadOnlyDictionary<string, string> QueryParams { get; init; } =
        new Dictionary<string, string>();
}

public sealed class SearchGroupDto
{
    public string Key { get; init; } = string.Empty;
    public string Label { get; init; } = string.Empty;
    public IReadOnlyList<SearchResultDto> Results { get; init; } = [];
}
