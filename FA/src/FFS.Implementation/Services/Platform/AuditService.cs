using System.Globalization;
using System.Text;
using FFS.Implementation.Interfaces.Common;
using FFS.Implementation.Interfaces.Platform;
using FFS.Infrastructure.Models.Platform;
using FFS.Implementation.Services.Common;
using FFS.Implementation.DTOs.Platform;
using FFS.Shared.Api;
using FFS.Shared.Authentication;
using FFS.Shared.Constants;
using FFS.Shared.Exceptions;

namespace FFS.Implementation.Services.Platform;

public sealed class AuditService(
    IAuditEntryRepository entries,
    IBranchLookup branches,
    ICurrentUserService currentUser) : IAuditService
{
    public async Task<PagedResult<AuditEntryDto>> ListAsync(
        PageRequest page,
        DateOnly? from,
        DateOnly? to,
        string? category,
        string? severity,
        string? search,
        Guid? branchId,
        CancellationToken cancellationToken)
    {
        var filter = BuildFilter(from, to, category, severity, search, branchId);

        var (items, total) = await entries.ListAsync(
            filter,
            (page.NormalizedPage - 1) * page.NormalizedPageSize,
            page.NormalizedPageSize,
            cancellationToken);

        var branchNames = await BranchNamesAsync(
            items.Where(x => x.BranchId is not null).Select(x => x.BranchId!.Value),
            cancellationToken);

        return PagedResult<AuditEntryDto>.From(
            items
                .Select(entry => Map(entry, branchNames.GetValueOrDefault(entry.BranchId ?? Guid.Empty)))
                .ToList(),
            page.NormalizedPage,
            page.NormalizedPageSize,
            total);
    }

    public async Task<AuditExportDto> ExportAsync(
        DateOnly? from,
        DateOnly? to,
        string? category,
        string? severity,
        string? search,
        Guid? branchId,
        CancellationToken cancellationToken)
    {
        var filter = BuildFilter(from, to, category, severity, search, branchId);
        var all = await entries.ListAllAsync(filter, cancellationToken);

        var builder = new StringBuilder();
        AppendRow(builder, "Timestamp", "Actor", "Role", "Category", "Severity", "Action",
            "Entity", "Reference", "Detail");

        foreach (var entry in all)
        {
            AppendRow(
                builder,
                entry.OccurredAt.UtcDateTime.ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture),
                entry.ActorName,
                entry.ActorRole,
                entry.Category,
                entry.Severity,
                entry.Action,
                entry.Entity,
                entry.Reference,
                entry.Detail);
        }

        return new AuditExportDto
        {
            FileName = $"audit-trail-{DateTime.UtcNow:yyyyMMdd-HHmmss}.csv",
            ContentType = "text/csv",
            Content = builder.ToString(),
            Rows = all.Count
        };
    }

    private AuditFilter BuildFilter(
        DateOnly? from,
        DateOnly? to,
        string? category,
        string? severity,
        string? search,
        Guid? branchId)
    {
        if (!string.IsNullOrWhiteSpace(category) && !AuditCategories.IsValid(category))
        {
            throw new ValidationAppException("category", "Choose a supported audit category.");
        }

        if (!string.IsNullOrWhiteSpace(severity) && !AuditSeverities.IsValid(severity))
        {
            throw new ValidationAppException("severity", "Choose a supported audit severity.");
        }

        return new AuditFilter(
            from,
            to,
            string.IsNullOrWhiteSpace(category) ? null : category,
            string.IsNullOrWhiteSpace(severity) ? null : severity,
            string.IsNullOrWhiteSpace(search) ? null : search,
            ServiceHelpers.BranchFilter(currentUser, branchId));
    }

    private Task<IReadOnlyDictionary<Guid, string>> BranchNamesAsync(
        IEnumerable<Guid> ids,
        CancellationToken cancellationToken) =>
        branches.NamesAsync(ids.Distinct().ToList(), cancellationToken);

    private static AuditEntryDto Map(AuditEntry entry, string? branchName) => new()
    {
        Id = entry.Id,
        At = entry.OccurredAt,
        Actor = entry.ActorName,
        Role = entry.ActorRole,
        Action = entry.Action,
        Entity = entry.Entity,
        EntityId = entry.EntityId,
        Detail = entry.Detail,
        Category = entry.Category,
        Severity = entry.Severity,
        Reference = entry.Reference,
        BranchId = entry.BranchId,
        BranchName = branchName ?? string.Empty,
        IpAddress = entry.IpAddress
    };

    private static void AppendRow(StringBuilder builder, params string[] values)
    {
        for (var index = 0; index < values.Length; index++)
        {
            if (index > 0)
            {
                builder.Append(',');
            }

            builder.Append(Quote(values[index]));
        }

        builder.Append('\n');
    }

    private static string Quote(string value)
    {
        var text = value ?? string.Empty;

        // Stop spreadsheet apps from treating free-text audit values as formulas.
        if (text.Length > 0 && text[0] is '=' or '+' or '-' or '@' or '\t' or '\r')
        {
            text = $"'{text}";
        }

        return $"\"{text.Replace("\"", "\"\"")}\"";
    }
}
