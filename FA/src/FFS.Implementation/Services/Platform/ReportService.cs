using FFS.Implementation.Interfaces;
using FFS.Implementation.Interfaces.Common;
using FFS.Implementation.Interfaces.Inventory;
using FFS.Implementation.Interfaces.Platform;
using FFS.Infrastructure.Models.Inventory;
using FFS.Implementation.Services.Common;
using FFS.Implementation.DTOs.Platform;
using FFS.Shared.Authentication;
using FFS.Shared.Constants;
using FFS.Shared.Exceptions;
using FFS.Shared.Time;

namespace FFS.Implementation.Services.Platform;

public sealed class ReportService(
    IReportQuery reports,
    IBatchRepository batchStore,
    IStaffLookup staff,
    IUnitOfWork unitOfWork,
    ICurrentUserService currentUser,
    IAuditWriter audit,
    IClock clock) : IReportService
{
    private const int MaxReportDays = 3650;
    private const int DefaultDays = 30;
    private const int MaxDailyPoints = 366;
    private const int MaxBatchMatches = 1000;

    public async Task<IReadOnlyList<MedicineSaleDto>> GetMedicineSalesAsync(
        Guid medicineId,
        ReportRange range,
        Guid? branchId,
        int take,
        CancellationToken cancellationToken)
    {
        var period = Resolve(range, DefaultDays);
        var scope = ServiceHelpers.BranchFilter(currentUser, branchId);
        var rows = await reports.MedicineSalesAsync(
            medicineId, period.From, period.To, scope, Math.Clamp(take, 1, 200), cancellationToken);

        return rows.Select(row => new MedicineSaleDto
        {
            Date = row.IssuedAt,
            InvoiceNumber = row.Number,
            Quantity = row.Quantity,
            UnitPrice = row.UnitPrice,
            LineTotal = row.LineTotal
        }).ToList();
    }

    public async Task<SalesSummaryDto> GetSalesSummaryAsync(
        ReportRange range,
        Guid? branchId,
        CancellationToken cancellationToken)
    {
        var period = Resolve(range, DefaultDays);
        var scope = ServiceHelpers.BranchFilter(currentUser, branchId);

        var sales = await LoadSalesAsync(period, scope, cancellationToken);
        var totals = Totals(sales);

        // One point per day across the window (the most recent MaxDailyPoints days of a longer one).
        var last = period.To ?? clock.Today;
        var first = period.From is { } start && start > last.AddDays(-(MaxDailyPoints - 1))
            ? start
            : last.AddDays(-(MaxDailyPoints - 1));
        var byDate = sales
            .GroupBy(x => x.IssuedAt)
            .ToDictionary(group => group.Key, group => (Revenue: group.Sum(x => x.LineTotal), Units: group.Sum(x => x.Quantity)));
        var daily = Enumerable.Range(0, last.DayNumber - first.DayNumber + 1)
            .Select(offset => first.AddDays(offset))
            .Select(date =>
            {
                var day = byDate.GetValueOrDefault(date);
                return new DailySalesDto { Date = date, Revenue = day.Revenue, Units = day.Units };
            })
            .ToList();

        return new SalesSummaryDto
        {
            Days = period.Days,
            From = period.From,
            To = period.To,
            Totals = totals,
            Invoices = sales.Select(x => x.Number).Distinct(StringComparer.Ordinal).Count(),
            SalesLines = sales.Count,
            Daily = daily
        };
    }

    public async Task<IReadOnlyList<MovementRowDto>> GetMovementAsync(
        ReportRange range,
        Guid? branchId,
        CancellationToken cancellationToken)
    {
        var period = Resolve(range, DefaultDays);
        var days = period.Days;
        var scope = ServiceHelpers.BranchFilter(currentUser, branchId);
        var sales = await LoadSalesAsync(period, scope, cancellationToken);
        var onHand = await OnHandAsync(scope, cancellationToken);

        var unitsSold = sales
            .GroupBy(x => x.MedicineId)
            .ToDictionary(group => group.Key, group => group.Sum(x => x.Quantity));

        var medicines = await reports.ActiveMedicinesAsync(cancellationToken);

        var rank = new Dictionary<string, int>
        {
            ["dead"] = 0,
            ["slow"] = 1,
            ["steady"] = 2,
            ["fast"] = 3
        };

        return medicines
            .Select(medicine =>
            {
                var units = unitsSold.GetValueOrDefault(medicine.Id);
                var stock = onHand.GetValueOrDefault(medicine.Id);
                var velocity = units / (decimal)days;
                decimal? daysCover = units > 0 ? stock / velocity : null;
                var band = units == 0
                    ? "dead"
                    : (daysCover ?? decimal.MaxValue) < 30m
                        ? "fast"
                        : (daysCover ?? decimal.MaxValue) < 90m
                            ? "steady"
                            : "slow";

                return new MovementRowDto
                {
                    Medicine = PlatformMapper.Medicine(medicine, stock),
                    Units = units,
                    Velocity = Math.Round(velocity, 4, MidpointRounding.AwayFromZero),
                    DaysCover = daysCover is { } cover
                        ? Math.Round(cover, 1, MidpointRounding.AwayFromZero)
                        : null,
                    Capital = Math.Round(stock * medicine.CostPrice, 2, MidpointRounding.AwayFromZero),
                    Band = band
                };
            })
            .OrderBy(row => rank[row.Band])
            .ThenByDescending(row => row.Capital)
            .ToList();
    }

    public async Task<MarginReportDto> GetMarginsAsync(
        ReportRange range,
        Guid? branchId,
        CancellationToken cancellationToken)
    {
        var period = Resolve(range, DefaultDays);
        var scope = ServiceHelpers.BranchFilter(currentUser, branchId);
        var sales = await LoadSalesAsync(period, scope, cancellationToken);

        var categories = sales
            .GroupBy(x => x.Category)
            .Select(group =>
            {
                var totals = Totals(group);
                return new CategoryMarginRowDto
                {
                    Category = group.Key,
                    Revenue = totals.Revenue,
                    Cost = totals.Cost,
                    Margin = totals.Margin,
                    MarginPct = totals.MarginPct,
                    Units = totals.Units,
                    Medicines = group.Select(x => x.MedicineId).Distinct().Count()
                };
            })
            .OrderByDescending(row => row.Revenue)
            .ToList();

        var segments = new List<SegmentMarginRowDto>();
        AddSegment(segments, sales, DrugSchedules.Prescription, "Prescription (Rx)",
            "Invoiced prescription medicines");
        AddSegment(segments, sales, DrugSchedules.OverTheCounter, "Over the counter (OTC)",
            "Invoiced counter sales without a prescription");

        return new MarginReportDto
        {
            Days = period.Days,
            From = period.From,
            To = period.To,
            Totals = Totals(sales),
            Categories = categories,
            Segments = segments
        };
    }

    public async Task<IReadOnlyList<MedicineMarginRowDto>> GetMedicineMarginsAsync(
        string? category,
        ReportRange range,
        Guid? branchId,
        CancellationToken cancellationToken)
    {
        var filter = string.IsNullOrWhiteSpace(category) ? null : category.Trim();
        var period = Resolve(range, DefaultDays);
        var scope = ServiceHelpers.BranchFilter(currentUser, branchId);
        var sales = (await LoadSalesAsync(period, scope, cancellationToken))
            .Where(x => filter is null || string.Equals(x.Category, filter, StringComparison.OrdinalIgnoreCase))
            .ToList();

        var medicines = await reports.MedicinesByCategoryAsync(filter, cancellationToken);
        var onHand = await OnHandAsync(scope, cancellationToken);
        var byId = medicines.ToDictionary(x => x.Id);

        return sales
            .GroupBy(x => x.MedicineId)
            .Select(group =>
            {
                var totals = Totals(group);
                var medicine = byId.GetValueOrDefault(group.Key);
                return new MedicineMarginRowDto
                {
                    Medicine = medicine is null
                        ? new MedicineRefDto { Id = group.Key, Category = group.First().Category }
                        : PlatformMapper.Medicine(medicine, onHand.GetValueOrDefault(medicine.Id)),
                    Revenue = totals.Revenue,
                    Cost = totals.Cost,
                    Margin = totals.Margin,
                    MarginPct = totals.MarginPct,
                    Units = totals.Units
                };
            })
            .OrderByDescending(row => row.Revenue)
            .ToList();
    }

    public async Task<ExpiryReportDto> GetExpiryReportAsync(
        ReportRange range,
        int atRiskDays,
        Guid? branchId,
        CancellationToken cancellationToken)
    {
        var period = Resolve(range, null);
        atRiskDays = Math.Clamp(atRiskDays, 0, 365);
        var scope = ServiceHelpers.BranchFilter(currentUser, branchId);
        var today = clock.Today;

        var adjustments = await reports.ExpiredAdjustmentsAsync(
            scope, StartOf(period.From), StartOf(period.To?.AddDays(1)), cancellationToken);
        var userIds = adjustments.Select(x => x.LoggedByUserId).Distinct().ToList();
        var users = userIds.Count == 0
            ? new Dictionary<Guid, string>()
            : await staff.NamesAsync(userIds, cancellationToken);

        var writeOffs = adjustments
            .Select(adjustment =>
            {
                var qty = Math.Abs(adjustment.QuantityDelta);
                return new ExpiryWriteOffDto
                {
                    Id = adjustment.Id,
                    MedicineId = adjustment.MedicineId,
                    Medicine = adjustment.Medicine is null
                        ? null
                        : PlatformMapper.Medicine(adjustment.Medicine, 0),
                    BatchNo = adjustment.Batch?.BatchNo ?? string.Empty,
                    Qty = qty,
                    Value = Math.Round(qty * (adjustment.Medicine?.CostPrice ?? 0m), 2,
                        MidpointRounding.AwayFromZero),
                    LoggedAt = adjustment.LoggedAt,
                    User = users.GetValueOrDefault(adjustment.LoggedByUserId, "Unknown staff"),
                    Note = adjustment.Note
                };
            })
            .OrderByDescending(row => row.LoggedAt)
            .ToList();

        var branchNames = await reports.BranchNamesAsync(cancellationToken);
        var batches = await reports.ExpiryBatchesAsync(scope, cancellationToken);

        var atRisk = batches
            .Where(x => x.Expiry >= today && x.Expiry <= today.AddDays(atRiskDays))
            .Select(x => MapBatchValue(x, branchNames))
            .OrderBy(row => row.Expiry)
            .ToList();

        var expired = batches
            .Where(x => x.Expiry < today)
            .Select(x => MapBatchValue(x, branchNames))
            .OrderByDescending(row => row.Value)
            .ToList();

        var writeOffBuckets = new Dictionary<string, (decimal Value, int Units)>(StringComparer.OrdinalIgnoreCase);
        foreach (var writeOff in writeOffs)
        {
            var category = writeOff.Medicine?.Category ?? "Unclassified";
            var current = writeOffBuckets.GetValueOrDefault(category);
            writeOffBuckets[category] = (current.Value + writeOff.Value, current.Units + writeOff.Qty);
        }

        var atRiskBuckets = new Dictionary<string, (decimal Value, int Units)>(StringComparer.OrdinalIgnoreCase);
        var atRiskBatches = batches
            .Where(x => x.Expiry >= today && x.Expiry <= today.AddDays(atRiskDays))
            .ToList();

        foreach (var batch in atRiskBatches)
        {
            var category = batch.Medicine?.Category ?? "Unclassified";
            var current = atRiskBuckets.GetValueOrDefault(category);
            atRiskBuckets[category] = (
                current.Value + Math.Round(batch.QuantityOnHand * (batch.Medicine?.CostPrice ?? 0m), 2,
                    MidpointRounding.AwayFromZero),
                current.Units + batch.QuantityOnHand);
        }

        var byCategory = writeOffBuckets.Keys
            .Union(atRiskBuckets.Keys, StringComparer.OrdinalIgnoreCase)
            .Select(category =>
            {
                var writeOff = writeOffBuckets.GetValueOrDefault(category);
                var risk = atRiskBuckets.GetValueOrDefault(category);
                return new ExpiryCategoryRowDto
                {
                    Category = category,
                    WriteOffValue = writeOff.Value,
                    WriteOffUnits = writeOff.Units,
                    AtRiskValue = risk.Value,
                    AtRiskUnits = risk.Units
                };
            })
            .Where(row => row.WriteOffValue > 0 || row.AtRiskValue > 0)
            .OrderByDescending(row => row.WriteOffValue + row.AtRiskValue)
            .ToList();

        return new ExpiryReportDto
        {
            Days = period.From is null ? null : period.Days,
            From = period.From,
            To = period.To,
            AtRiskDays = atRiskDays,
            WriteOffValue = writeOffs.Sum(x => x.Value),
            AtRiskValue = atRisk.Sum(x => x.Value),
            ExpiredValue = expired.Sum(x => x.Value),
            WriteOffs = writeOffs,
            ByCategory = byCategory,
            AtRiskBatches = atRisk,
            ExpiredBatches = expired
        };
    }

    public async Task<ControlledReportDto> GetControlledReportAsync(
        ReportRange range,
        Guid? branchId,
        CancellationToken cancellationToken)
    {
        var period = Resolve(range, null);
        var scope = ServiceHelpers.BranchFilter(currentUser, branchId);

        var entries = await reports.ControlledEntriesAsync(
            scope, StartOf(period.From), StartOf(period.To?.AddDays(1)), cancellationToken);
        var onHand = await OnHandAsync(scope, cancellationToken);
        var branchNames = await BranchNamesAsync(cancellationToken);

        var rows = entries.Select(entry => new ControlledRowDto
        {
            Id = entry.Id,
            MedicineId = entry.MedicineId,
            Medicine = entry.Medicine is null
                ? null
                : PlatformMapper.Medicine(entry.Medicine, onHand.GetValueOrDefault(entry.MedicineId)),
            Schedule = entry.Schedule,
            Direction = entry.Direction,
            Quantity = entry.Quantity,
            PatientId = entry.PatientId,
            Patient = PlatformMapper.Patient(entry.Patient),
            DoctorId = entry.DoctorId,
            DoctorName = entry.Doctor?.Name ?? "—",
            Pharmacist = entry.Pharmacist,
            PrescriptionId = entry.PrescriptionId,
            PrescriptionNumber = entry.PrescriptionNumber,
            DispenseId = entry.DispenseId,
            BranchId = entry.BranchId,
            BranchName = branchNames.GetValueOrDefault(entry.BranchId, string.Empty),
            LoggedAt = entry.LoggedAt,
            BalanceAfter = entry.BalanceAfter,
            Note = entry.Note
        }).ToList();

        return new ControlledReportDto
        {
            Days = period.From is null ? null : period.Days,
            From = period.From,
            To = period.To,
            Summary = new ControlledSummaryDto
            {
                Entries = rows.Count,
                DispensedUnits = rows
                    .Where(x => x.Direction == "Dispensed")
                    .Sum(x => x.Quantity),
                ReturnedUnits = rows
                    .Where(x => x.Direction == "Returned")
                    .Sum(x => x.Quantity),
                ScheduleTwo = rows.Count(x => x.Schedule == ControlledSchedules.ScheduleII)
            },
            Rows = rows
        };
    }

    public async Task<IReadOnlyList<BatchMatchDto>> FindBatchesAsync(
        string query,
        Guid? branchId,
        CancellationToken cancellationToken)
    {
        var needle = query?.Trim().ToLowerInvariant() ?? string.Empty;
        if (needle.Length == 0)
        {
            return [];
        }

        var scope = ServiceHelpers.BranchFilter(currentUser, branchId);
        var batches = await reports.FindBatchesAsync(needle, scope, MaxBatchMatches, cancellationToken);

        if (batches.Count == 0)
        {
            return [];
        }

        var batchNumbers = batches.Select(x => x.BatchNo).Distinct().ToList();
        var sold = await reports.SoldUnitsByBatchAsync(batchNumbers, scope, cancellationToken);
        var onHand = await reports.OnHandAsync(scope, cancellationToken);
        var today = clock.Today;

        var groups = new Dictionary<string, BatchGroup>(StringComparer.Ordinal);

        foreach (var batch in batches)
        {
            if (!groups.TryGetValue(batch.BatchNo, out var group))
            {
                group = new BatchGroup(batch.Medicine);
                groups[batch.BatchNo] = group;
            }

            group.Units += batch.QuantityOnHand;
            if (batch.QuantityOnHand > 0 && !string.IsNullOrWhiteSpace(batch.Location))
            {
                group.Locations.Add(batch.Location);
            }

            if (batch.Expiry < today)
            {
                group.Expired = true;
            }

            if (!batch.Quarantined)
            {
                group.Quarantined = false;
            }
        }

        return groups
            .Select(pair => new BatchMatchDto
            {
                BatchNo = pair.Key,
                Medicine = pair.Value.Medicine is null
                    ? null
                    : PlatformMapper.Medicine(
                        pair.Value.Medicine,
                        onHand.GetValueOrDefault(pair.Value.Medicine.Id)),
                Units = pair.Value.Units,
                Locations = pair.Value.Locations.OrderBy(x => x).ToList(),
                SoldUnits = sold.GetValueOrDefault(pair.Key),
                Expired = pair.Value.Expired,
                Quarantined = pair.Value.Quarantined
            })
            .OrderByDescending(row => row.Units)
            .ToList();
    }

    public async Task<IReadOnlyList<string>> GetSoldBatchNumbersAsync(
        Guid? branchId,
        CancellationToken cancellationToken)
    {
        var scope = ServiceHelpers.BranchFilter(currentUser, branchId);
        return await reports.SoldBatchNumbersAsync(scope, cancellationToken);
    }

    public async Task<RecallResultDto?> GetRecallAsync(
        string batchNo,
        Guid? branchId,
        CancellationToken cancellationToken)
    {
        var number = batchNo?.Trim() ?? string.Empty;
        if (number.Length == 0)
        {
            throw new ValidationAppException("batchNo", "Enter a batch number.");
        }

        var scope = ServiceHelpers.BranchFilter(currentUser, branchId);
        var batches = await reports.BatchesByNumberAsync(number, scope, cancellationToken);
        if (batches.Count == 0)
        {
            return null;
        }

        var medicine = batches[0].Medicine;
        var onHand = await OnHandAsync(scope, cancellationToken);

        var dispenseLines = await reports.DispenseLinesByBatchAsync(number, scope, cancellationToken);
        var returns = await reports.ReturnsByBatchAsync(number, scope, cancellationToken);

        var customers = dispenseLines
            .Select(line => new RecallCustomerDto
            {
                Patient = PlatformMapper.Patient(line.Dispense.Patient),
                DispensedAt = line.Dispense.DispensedAt,
                DispenseNo = line.Dispense.Number,
                Pharmacist = line.Dispense.Pharmacist,
                Qty = line.Quantity
            })
            .OrderByDescending(row => row.DispensedAt)
            .ToList();

        var shelfUnits = batches.Sum(x => x.QuantityOnHand);
        var dispensedUnits = dispenseLines.Sum(x => x.Quantity);
        var returnedUnits = returns.Sum(x => x.Quantity);

        return new RecallResultDto
        {
            BatchNo = number,
            Medicine = PlatformMapper.Medicine(medicine, onHand.GetValueOrDefault(medicine.Id)),
            Batches = batches.Select(batch => new RecallBatchDto
            {
                Id = batch.Id,
                MedicineId = batch.MedicineId,
                BranchId = batch.BranchId,
                BranchName = batch.Branch?.Name ?? string.Empty,
                BatchNo = batch.BatchNo,
                Expiry = batch.Expiry,
                QuantityOnHand = batch.QuantityOnHand,
                Location = batch.Location,
                Quarantined = batch.Quarantined
            }).ToList(),
            ShelfUnits = shelfUnits,
            DispensedUnits = dispensedUnits,
            ReturnedUnits = returnedUnits,
            ExposureUnits = shelfUnits + dispensedUnits - returnedUnits,
            Customers = customers,
            Returns = returns
                .Select(item => new RecallReturnDto
                {
                    Id = item.Id,
                    Number = item.Number,
                    Patient = PlatformMapper.Patient(item.Patient),
                    Qty = item.Quantity,
                    Reason = item.Reason,
                    Disposition = item.Disposition,
                    LoggedAt = item.LoggedAt
                })
                .OrderByDescending(row => row.LoggedAt)
                .ToList()
        };
    }

    public async Task<QuarantineResultDto> QuarantineBatchAsync(
        string batchNo,
        Guid? branchId,
        CancellationToken cancellationToken)
    {
        var number = batchNo?.Trim() ?? string.Empty;
        if (number.Length == 0)
        {
            throw new ValidationAppException("batchNo", "Enter a batch number.");
        }

        var scope = ServiceHelpers.BranchFilter(currentUser, branchId);
        var batches = await batchStore.ListByNumberAsync(
            number,
            scope,
            tracking: true,
            cancellationToken);
        if (batches.Count == 0)
        {
            throw new AppNotFoundException($"No batches matching '{number}' were found.");
        }

        foreach (var batch in batches)
        {
            batch.Quarantined = true;
        }

        audit.Write("Batch quarantined", "Batch", number,
            $"{batches.Count} shelf batch(es) of {number} quarantined for recall review.",
            AuditCategories.Facility,
            AuditSeverities.Critical,
            number);

        await unitOfWork.SaveChangesAsync(cancellationToken);

        return new QuarantineResultDto
        {
            BatchNo = number,
            Batches = batches.Count,
            Message = $"{batches.Count} shelf batch(es) of {number} quarantined."
        };
    }

    private async Task<List<SalesLine>> LoadSalesAsync(
        ReportPeriod period,
        Guid? scope,
        CancellationToken cancellationToken)
    {
        var rows = await reports.SalesLinesAsync(period.From, period.To, scope, cancellationToken);

        return rows
            .Select(row => new SalesLine(
                row.MedicineId,
                row.Quantity,
                row.LineTotal,
                row.CostPrice,
                row.Category,
                row.Schedule,
                row.IssuedAt,
                row.Number))
            .ToList();
    }

    private static MoneyTotalsDto Totals(IEnumerable<SalesLine> lines)
    {
        var revenue = 0m;
        var cost = 0m;
        var units = 0;

        foreach (var line in lines)
        {
            revenue += line.LineTotal;
            cost += line.Quantity * line.CostPrice;
            units += line.Quantity;
        }

        var margin = revenue - cost;
        return new MoneyTotalsDto
        {
            Revenue = revenue,
            Cost = cost,
            Margin = margin,
            MarginPct = revenue > 0 ? Math.Round(margin / revenue * 100m, 1, MidpointRounding.AwayFromZero) : 0m,
            Units = units
        };
    }

    private static void AddSegment(
        ICollection<SegmentMarginRowDto> target,
        IReadOnlyCollection<SalesLine> lines,
        string schedule,
        string label,
        string detail)
    {
        var totals = Totals(lines.Where(x => string.Equals(x.Schedule, schedule, StringComparison.OrdinalIgnoreCase)));
        target.Add(new SegmentMarginRowDto
        {
            Label = label,
            Detail = detail,
            Revenue = totals.Revenue,
            Cost = totals.Cost,
            Margin = totals.Margin,
            MarginPct = totals.MarginPct,
            Units = totals.Units
        });
    }

    private Task<IReadOnlyDictionary<Guid, int>> OnHandAsync(
        Guid? scope,
        CancellationToken cancellationToken) =>
        reports.OnHandAsync(scope, cancellationToken);

    private Task<IReadOnlyDictionary<Guid, string>> BranchNamesAsync(CancellationToken cancellationToken) =>
        reports.BranchNamesAsync(cancellationToken);

    private static BatchValueDto MapBatchValue(
        Batch batch,
        IReadOnlyDictionary<Guid, string> branchNames) => new()
    {
        BatchId = batch.Id,
        MedicineId = batch.MedicineId,
        MedicineName = batch.Medicine is null
            ? string.Empty
            : Label(batch.Medicine.Brand, batch.Medicine.Strength),
        BatchNo = batch.BatchNo,
        BranchId = batch.BranchId,
        BranchName = branchNames.GetValueOrDefault(batch.BranchId, string.Empty),
        Expiry = batch.Expiry,
        Qty = batch.QuantityOnHand,
        Value = Math.Round(batch.QuantityOnHand * (batch.Medicine?.CostPrice ?? 0m), 2,
            MidpointRounding.AwayFromZero),
        Quarantined = batch.Quarantined
    };

    private void EnsureDays(int days)
    {
        if (days is < 1 or > MaxReportDays)
        {
            throw new ValidationAppException(
                "days",
                $"Choose a report period between 1 and {MaxReportDays} days.");
        }
    }

    private DateOnly StartDate(int days) => clock.Today.AddDays(-(days - 1));

    /// <summary>
    /// Turns the request into a window. Explicit dates win; otherwise the last <c>days</c> up to today
    /// (open-ended, as before). With neither and no default the report covers all time.
    /// </summary>
    private ReportPeriod Resolve(ReportRange? range, int? defaultDays)
    {
        if (range?.From is not null || range?.To is not null)
        {
            if (range.From is not { } start || range.To is not { } end)
            {
                throw new ValidationAppException("from", "Choose both a start and an end date.");
            }

            if (end < start)
            {
                throw new ValidationAppException("to", "The end date must be on or after the start date.");
            }

            var span = end.DayNumber - start.DayNumber + 1;
            if (span > MaxReportDays)
            {
                throw new ValidationAppException("from", $"Choose a report period of at most {MaxReportDays} days.");
            }

            return new ReportPeriod(start, end, span);
        }

        if ((range?.Days ?? defaultDays) is not { } days)
        {
            return new ReportPeriod(null, null, 0);
        }

        EnsureDays(days);
        return new ReportPeriod(StartDate(days), null, days);
    }

    private static DateTimeOffset? StartOf(DateOnly? date) =>
        date is { } value ? new DateTimeOffset(value.ToDateTime(TimeOnly.MinValue), TimeSpan.Zero) : null;

    private sealed record ReportPeriod(DateOnly? From, DateOnly? To, int Days);

    private static string Label(string brand, string strength) =>
        string.Join(' ', new[] { brand, strength }.Where(value => !string.IsNullOrWhiteSpace(value)));

    private sealed record SalesLine(
        Guid MedicineId,
        int Quantity,
        decimal LineTotal,
        decimal CostPrice,
        string Category,
        string Schedule,
        DateOnly IssuedAt,
        string Number);

    private sealed class BatchGroup(Medicine? medicine)
    {
        public Medicine? Medicine { get; } = medicine;
        public int Units { get; set; }
        public HashSet<string> Locations { get; } = new(StringComparer.Ordinal);
        public bool Expired { get; set; }
        public bool Quarantined { get; set; } = true;
    }
}
