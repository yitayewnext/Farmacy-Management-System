using FFS.Implementation.Interfaces;
using FFS.Implementation.Interfaces.Core;
using FFS.Infrastructure.Models.Core;
using FFS.Implementation.Services.Common;
using FFS.Implementation.DTOs.Core;
using FFS.Shared.Constants;
using FFS.Shared.Exceptions;
using FFS.Shared.Time;

namespace FFS.Implementation.Services.Core;

public sealed class BranchService(
    IBranchRepository branches,
    IBranchStatisticsQuery statistics,
    IAuditWriter audit,
    IClock clock,
    IUnitOfWork unitOfWork) : IBranchService
{
    public async Task<IReadOnlyList<BranchDto>> ListAsync(
        bool includeArchived,
        CancellationToken cancellationToken)
    {
        var list = await branches.ListAsync(includeArchived, cancellationToken);

        var stats = await statistics.GetAsync(list.Select(x => x.Id).ToList(), cancellationToken);
        return list
            .Select(branch => Map(branch, stats.GetValueOrDefault(branch.Id)))
            .ToList();
    }

    public async Task<BranchDto> GetAsync(Guid id, CancellationToken cancellationToken)
    {
        var branch = await branches.FindAsync(id, includeArchived: false, cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("The branch was not found.");

        var stats = await statistics.GetAsync([id], cancellationToken);
        return Map(branch, stats.GetValueOrDefault(id));
    }

    public async Task<BranchDto> CreateAsync(BranchRequest request, CancellationToken cancellationToken)
    {
        Validate(request);

        var code = request.Code.Trim().ToUpperInvariant();
        if (await branches.CodeExistsAsync(code, cancellationToken: cancellationToken))
        {
            throw new ConflictAppException("Another branch already uses this code.");
        }

        var branch = new Branch
        {
            Code = code,
            Name = request.Name.Trim(),
            Kind = Normalize(request.Kind),
            State = Normalize(request.State),
            City = request.City.Trim(),
            ManagerName = request.ManagerName.Trim(),
            Phone = request.Phone.Trim(),
            Address = request.Address.Trim(),
            Hours = request.Hours.Trim(),
            LicenceNo = request.LicenceNo.Trim(),
            LicenceExpiry = request.LicenceExpiry,
            OpenedOn = IsActive(request.State) ? clock.Today : null
        };

        branches.Add(branch);
        audit.Write("Branch created", "Branch", branch.Id.ToString(),
            $"{branch.Name} ({branch.Code}) was created as a {branch.Kind}.",
            AuditCategories.Facility, AuditSeverities.Info);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return Map(branch, null);
    }

    public async Task<BranchDto> UpdateAsync(
        Guid id,
        BranchRequest request,
        CancellationToken cancellationToken)
    {
        Validate(request);

        var branch = await branches.FindAsync(id, includeArchived: false, tracking: true, cancellationToken)
            ?? throw new AppNotFoundException("The branch was not found.");

        var code = request.Code.Trim().ToUpperInvariant();
        if (await branches.CodeExistsAsync(code, id, cancellationToken))
        {
            throw new ConflictAppException("Another branch already uses this code.");
        }

        branch.Code = code;
        branch.Name = request.Name.Trim();
        branch.Kind = Normalize(request.Kind);
        branch.State = Normalize(request.State);
        branch.City = request.City.Trim();
        branch.ManagerName = request.ManagerName.Trim();
        branch.Phone = request.Phone.Trim();
        branch.Address = request.Address.Trim();
        branch.Hours = request.Hours.Trim();
        branch.LicenceNo = request.LicenceNo.Trim();
        branch.LicenceExpiry = request.LicenceExpiry;
        if (IsActive(branch.State) && branch.OpenedOn is null)
        {
            branch.OpenedOn = clock.Today;
        }

        audit.Write("Branch updated", "Branch", branch.Id.ToString(),
            $"{branch.Name} ({branch.Code}) details were updated.",
            AuditCategories.Facility, AuditSeverities.Info);

        await unitOfWork.SaveChangesAsync(cancellationToken);

        var stats = await statistics.GetAsync([id], cancellationToken);
        return Map(branch, stats.GetValueOrDefault(id));
    }

    public async Task<BranchDto> SetStateAsync(
        Guid id,
        SetBranchStateRequest request,
        CancellationToken cancellationToken)
    {
        if (!BranchStates.IsValid(request.State))
        {
            throw new ValidationAppException(
                "state",
                $"Choose one of: {string.Join(", ", BranchStates.All)}.");
        }

        var branch = await branches.FindAsync(id, includeArchived: false, tracking: true, cancellationToken)
            ?? throw new AppNotFoundException("The branch was not found.");

        var next = Normalize(request.State);
        if (string.Equals(branch.State, next, StringComparison.Ordinal))
        {
            var current = await statistics.GetAsync([id], cancellationToken);
            return Map(branch, current.GetValueOrDefault(id));
        }

        var previous = branch.State;
        branch.State = next;
        if (IsActive(next) && branch.OpenedOn is null)
        {
            branch.OpenedOn = clock.Today;
        }

        audit.Write("Branch state changed", "Branch", branch.Id.ToString(),
            $"{branch.Name} moved from {previous} to {next}.",
            AuditCategories.Facility, AuditSeverities.Warning);

        await unitOfWork.SaveChangesAsync(cancellationToken);

        var stats = await statistics.GetAsync([id], cancellationToken);
        return Map(branch, stats.GetValueOrDefault(id));
    }

    public async Task<BranchDto> ArchiveAsync(Guid id, CancellationToken cancellationToken)
    {
        var branch = await branches.FindAsync(id, includeArchived: false, tracking: true, cancellationToken)
            ?? throw new AppNotFoundException("The branch was not found.");

        var open = await branches.OpenWorkAsync(id, cancellationToken);
        if (open.Count > 0)
        {
            throw new BusinessRuleAppException(
                $"{branch.Name} still has {string.Join(", ", open)}. Move or close them before archiving.");
        }

        branch.IsArchived = true;
        branch.State = BranchStates.Paused;
        audit.Write("Branch archived", "Branch", branch.Id.ToString(),
            $"{branch.Name} ({branch.Code}) was archived.",
            AuditCategories.Facility, AuditSeverities.Warning);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return Map(branch, null);
    }

    private static void Validate(BranchRequest request)
    {
        if (!BranchKinds.IsValid(request.Kind))
        {
            throw new ValidationAppException(
                "kind",
                $"Choose one of: {string.Join(", ", BranchKinds.All)}.");
        }

        if (!BranchStates.IsValid(request.State))
        {
            throw new ValidationAppException(
                "state",
                $"Choose one of: {string.Join(", ", BranchStates.All)}.");
        }

        if (string.IsNullOrWhiteSpace(request.Name) || string.IsNullOrWhiteSpace(request.Code))
        {
            throw new ValidationAppException("name", "A branch name and code are required.");
        }
    }

    private static string Normalize(string value) =>
        value.Trim().ToLowerInvariant();

    private static bool IsActive(string state) =>
        string.Equals(state, BranchStates.Active, StringComparison.OrdinalIgnoreCase);

    private static BranchDto Map(Branch branch, BranchStatistics? stats) => new()
    {
        Id = branch.Id,
        Code = branch.Code,
        Name = branch.Name,
        Kind = branch.Kind,
        State = branch.State,
        City = branch.City,
        ManagerName = branch.ManagerName,
        Phone = branch.Phone,
        Address = branch.Address,
        Hours = branch.Hours,
        LicenceNo = branch.LicenceNo,
        LicenceExpiry = branch.LicenceExpiry,
        OpenedOn = branch.OpenedOn,
        StaffCount = stats?.StaffCount ?? 0,
        StockUnits = stats?.StockUnits ?? 0,
        StockValue = stats?.StockValue ?? 0m
    };
}
