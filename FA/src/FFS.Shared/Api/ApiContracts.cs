namespace FFS.Shared.Api;

public sealed record ApiError(string Field, string Message, string? Code = null);

public sealed record ApiResponse<T>(
    bool Success,
    T? Data,
    string? Message,
    IReadOnlyList<ApiError>? Errors,
    string? TraceId)
{
    public static ApiResponse<T> Ok(T data, string? message = null, string? traceId = null) =>
        new(true, data, message, null, traceId);

    public static ApiResponse<T> Fail(
        string message,
        IReadOnlyList<ApiError>? errors = null,
        string? traceId = null) =>
        new(false, default, message, errors, traceId);
}

public sealed record PagedResult<T>(
    IReadOnlyList<T> Items,
    int Page,
    int PageSize,
    int TotalCount)
{
    public int TotalPages => PageSize <= 0 ? 0 : (int)Math.Ceiling(TotalCount / (double)PageSize);
    public bool HasPrevious => Page > 1;
    public bool HasNext => Page < TotalPages;

    public static PagedResult<T> From(IReadOnlyList<T> items, int page, int pageSize, int totalCount) =>
        new(items, page, pageSize, totalCount);

    public static PagedResult<T> Create(IEnumerable<T> source, PageRequest request)
    {
        var list = source as IReadOnlyList<T> ?? source.ToList();
        var page = request.NormalizedPage;
        var size = request.NormalizedPageSize;
        var items = list.Skip((page - 1) * size).Take(size).ToList();
        return new(items, page, size, list.Count);
    }
}

public sealed record PageRequest(int Page = 1, int PageSize = 25)
{
    public const int MaxPageSize = 200;
    public const int DefaultPageSize = 25;

    public int NormalizedPage => Page < 1 ? 1 : Page;

    public int NormalizedPageSize =>
        PageSize is < 1 or > MaxPageSize ? DefaultPageSize : PageSize;
}
