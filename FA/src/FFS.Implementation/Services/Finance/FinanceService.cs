using System.Text.Json;
using FFS.Implementation.Interfaces;
using FFS.Implementation.Interfaces.Finance;
using FFS.Implementation.Interfaces.Common;
using FFS.Implementation.Interfaces.Core;
using FFS.Implementation.Interfaces.Procurement;
using FFS.Infrastructure.Models.Core;
using FFS.Infrastructure.Models.Finance;
using FFS.Implementation.Services.Common;
using FFS.Implementation.DTOs.Finance;
using FFS.Shared.Api;
using FFS.Shared.Authentication;
using FFS.Shared.Constants;
using FFS.Shared.Domain;
using FFS.Shared.Exceptions;
using FFS.Shared.Time;

namespace FFS.Implementation.Services.Finance;

public sealed class FinanceService(
    IExpenseRepository expenseStore,
    ISupplierPaymentRepository supplierPaymentStore,
    IDayCloseRepository dayCloseStore,
    ISupplierRepository supplierStore,
    IFinanceQuery finance,
    IBranchRepository branchStore,
    IBranchLookup branchLookup,
    IStaffLookup staff,
    ICurrentUserService currentUser,
    IDocumentNumberGenerator numbers,
    IAuditWriter audit,
    IClock clock,
    IUnitOfWork unitOfWork) : IFinanceService
{
    private static readonly JsonSerializerOptions SnapshotOptions = new()
    {
        PropertyNameCaseInsensitive = true
    };

    public async Task<PagedResult<ExpenseDto>> ListExpensesAsync(
        PageRequest page,
        Guid? branchId,
        DateOnly? from,
        DateOnly? to,
        CancellationToken cancellationToken)
    {
        var scope = ServiceHelpers.BranchFilter(currentUser, branchId);

        var (expenses, total) = await expenseStore.ListPagedAsync(
            scope,
            from,
            to,
            (page.NormalizedPage - 1) * page.NormalizedPageSize,
            page.NormalizedPageSize,
            cancellationToken);

        var branches = await BranchNamesAsync(expenses.Select(x => x.BranchId), cancellationToken);
        var users = await UserNamesAsync(
            expenses.Select(x => (Guid?)x.RecordedByUserId),
            cancellationToken);

        return PagedResult<ExpenseDto>.From(
            expenses
                .Select(expense => MapExpense(
                    expense,
                    branches.GetValueOrDefault(expense.BranchId),
                    users.GetValueOrDefault(expense.RecordedByUserId)))
                .ToList(),
            page.NormalizedPage,
            page.NormalizedPageSize,
            total);
    }

    public async Task<ExpenseDto> CreateExpenseAsync(
        ExpenseRequest request,
        CancellationToken cancellationToken)
    {
        var branchId = ServiceHelpers.ResolveBranch(currentUser, request.BranchId);
        var branch = await ServiceHelpers.LoadBranchAsync(branchStore, branchId, cancellationToken);

        if (!ExpenseCategories.IsValid(request.Category))
        {
            throw new ValidationAppException("category", "Choose a supported expense category.");
        }

        if (!ExpenseMethods.IsValid(request.Method))
        {
            throw new ValidationAppException("method", "Choose a supported expense method.");
        }

        var amount = MoneyMath.Round(request.Amount);
        if (amount <= 0)
        {
            throw new ValidationAppException("amount", "The amount must be greater than zero.");
        }

        var date = request.Date ?? clock.Today;
        if (date > clock.Today)
        {
            throw new ValidationAppException("date", "The expense date cannot be in the future.");
        }

        var expense = new Expense
        {
            Number = await numbers.NextAsync(DocumentDefaults.Expense, cancellationToken),
            BranchId = branchId,
            Date = date,
            Category = ExpenseCategories.All.First(value =>
                string.Equals(value, request.Category, StringComparison.OrdinalIgnoreCase)),
            Vendor = request.Vendor.Trim(),
            Description = request.Description?.Trim() ?? string.Empty,
            Amount = amount,
            Method = ExpenseMethods.All.First(value =>
                string.Equals(value, request.Method, StringComparison.OrdinalIgnoreCase)),
            Reference = request.Reference?.Trim() ?? string.Empty,
            RecordedByUserId = currentUser.RequireUserId(),
            Note = request.Note?.Trim() ?? string.Empty
        };

        expenseStore.Add(expense);
        audit.Write("Expense recorded", "Expense", expense.Id.ToString(),
            $"{expense.Category} expense of {amount} via {expense.Method}" +
            (expense.Description.Length > 0 ? $" — {expense.Description}" : string.Empty) + ".",
            AuditCategories.Finance,
            amount >= 10_000m ? AuditSeverities.Warning : AuditSeverities.Info,
            expense.Number);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return MapExpense(expense, branch.Name, currentUser.Name);
    }

    public async Task<PagedResult<SupplierPaymentDto>> ListSupplierPaymentsAsync(
        PageRequest page,
        Guid? supplierId,
        CancellationToken cancellationToken)
    {
        var (payments, total) = await supplierPaymentStore.ListPagedAsync(
            supplierId,
            (page.NormalizedPage - 1) * page.NormalizedPageSize,
            page.NormalizedPageSize,
            cancellationToken);

        var users = await UserNamesAsync(
            payments.Select(x => (Guid?)x.RecordedByUserId),
            cancellationToken);

        return PagedResult<SupplierPaymentDto>.From(
            payments
                .Select(payment => MapSupplierPayment(
                    payment,
                    users.GetValueOrDefault(payment.RecordedByUserId)))
                .ToList(),
            page.NormalizedPage,
            page.NormalizedPageSize,
            total);
    }

    public async Task<SupplierPaymentDto> CreateSupplierPaymentAsync(
        Guid supplierId,
        SupplierPaymentRequest request,
        CancellationToken cancellationToken)
    {
        var supplier = await supplierStore.FindAsync(
                supplierId,
                tracking: true,
                cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("The supplier was not found.");

        if (!SupplierPaymentMethods.IsValid(request.Method))
        {
            throw new ValidationAppException("method", "Choose a supported supplier payment method.");
        }

        var amount = MoneyMath.Round(request.Amount);
        if (amount <= 0)
        {
            throw new ValidationAppException("amount", "The amount must be greater than zero.");
        }

        var payment = new SupplierPayment
        {
            Number = await numbers.NextAsync(DocumentDefaults.SupplierPayment, cancellationToken),
            SupplierId = supplier.Id,
            Amount = amount,
            Method = SupplierPaymentMethods.All.First(value =>
                string.Equals(value, request.Method, StringComparison.OrdinalIgnoreCase)),
            PaidAt = clock.Today,
            Reference = request.Reference?.Trim() ?? string.Empty,
            Note = request.Note?.Trim() ?? string.Empty,
            RecordedByUserId = currentUser.RequireUserId()
        };

        supplierPaymentStore.Add(payment);
        supplier.RecordSettlement(amount);
        audit.Write("Supplier payment recorded", "SupplierPayment", payment.Id.ToString(),
            $"{amount} paid to {supplier.Name} by {payment.Method}" +
            (payment.Reference.Length > 0 ? $" ({payment.Reference})" : string.Empty) + ".",
            AuditCategories.Finance, AuditSeverities.Warning, payment.Number);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        payment.Supplier = supplier;
        return MapSupplierPayment(payment, currentUser.Name);
    }

    public async Task<IReadOnlyList<SupplierLedgerDto>> GetPayablesAsync(
        string? search,
        CancellationToken cancellationToken)
    {
        var suppliers = await supplierStore.ListAsync(search, cancellationToken: cancellationToken);
        if (suppliers.Count == 0)
        {
            return [];
        }

        var supplierIds = suppliers.Select(x => x.Id).ToList();

        var receipts = await finance.ReceiptsAsync(supplierIds, cancellationToken);
        var returns = await finance.CreditsAsync(supplierIds, cancellationToken);
        var payments = await finance.SupplierPaymentsAsync(supplierIds, cancellationToken);

        var ledgers = new List<SupplierLedgerDto>(suppliers.Count);

        foreach (var supplier in suppliers)
        {
            var supplierReceipts = receipts
                .Where(x => x.SupplierId == supplier.Id)
                .ToList();
            var paid = payments
                .Where(x => x.SupplierId == supplier.Id)
                .Sum(x => x.Amount);
            var credits = returns
                .Where(x => x.SupplierId == supplier.Id)
                .Sum(x => x.Quantity * x.UnitValue);

            var termDays = TermDays(supplier.Terms);
            var unsettled = paid + credits;
            var rows = new List<PayableReceiptDto>(supplierReceipts.Count);

            foreach (var receipt in supplierReceipts)
            {
                var amount = MoneyMath.Round(receipt.Lines.Sum(x => x.Quantity * x.UnitCost));
                var settled = Math.Min(unsettled, amount);
                unsettled = Math.Max(unsettled - settled, 0m);
                var outstanding = MoneyMath.Round(amount - settled);
                var dueAt = DateOnly.FromDateTime(receipt.ReceivedAt.LocalDateTime).AddDays(termDays);
                var overdueDays = outstanding > 0m
                    ? Math.Max(0, clock.Today.DayNumber - dueAt.DayNumber)
                    : 0;

                rows.Add(new PayableReceiptDto
                {
                    ReceiptId = receipt.Id,
                    Number = receipt.Number,
                    ReceivedAt = receipt.ReceivedAt,
                    Amount = MoneyMath.Round(amount),
                    Settled = MoneyMath.Round(settled),
                    Outstanding = outstanding,
                    DueAt = dueAt,
                    OverdueDays = overdueDays
                });
            }

            var open = rows.Where(x => x.Outstanding > 0m).ToList();
            ledgers.Add(new SupplierLedgerDto
            {
                SupplierId = supplier.Id,
                SupplierCode = supplier.Code,
                SupplierName = supplier.Name,
                Terms = supplier.Terms,
                Received = MoneyMath.Round(rows.Sum(x => x.Amount)),
                Credits = MoneyMath.Round(credits),
                Paid = MoneyMath.Round(paid),
                Balance = MoneyMath.Round(open.Sum(x => x.Outstanding)),
                OverdueAmount = MoneyMath.Round(
                    open.Where(x => x.OverdueDays > 0).Sum(x => x.Outstanding)),
                DueSoonAmount = MoneyMath.Round(
                    open.Where(x =>
                            x.OverdueDays == 0 &&
                            x.DueAt.DayNumber - clock.Today.DayNumber <= 7)
                        .Sum(x => x.Outstanding)),
                NextDueAt = open.Count > 0 ? open[0].DueAt : null,
                OpenReceipts = open.Count,
                Receipts = rows
            });
        }

        return ledgers
            .Where(x => x.Received > 0m || x.Paid > 0m)
            .ToList();
    }

    public async Task<PagedResult<DayCloseDto>> ListDayClosesAsync(
        PageRequest page,
        Guid? branchId,
        CancellationToken cancellationToken)
    {
        var (closes, total) = await dayCloseStore.ListPagedAsync(
            ServiceHelpers.BranchFilter(currentUser, branchId),
            (page.NormalizedPage - 1) * page.NormalizedPageSize,
            page.NormalizedPageSize,
            cancellationToken);

        var users = await UserNamesAsync(
            closes
                .Select(x => (Guid?)x.ClosedByUserId)
                .Concat(closes.Select(x => x.ReopenedByUserId)),
            cancellationToken);
        var branches = await branchLookup.NamesAsync(
            closes.Select(x => x.BranchId).Distinct().ToList(),
            cancellationToken);

        return PagedResult<DayCloseDto>.From(
            closes
                .Select(close => MapDayClose(
                    close,
                    users.GetValueOrDefault(close.ClosedByUserId),
                    close.ReopenedByUserId is { } reopenedBy
                        ? users.GetValueOrDefault(reopenedBy)
                        : null,
                    branches.GetValueOrDefault(close.BranchId)))
                .ToList(),
            page.NormalizedPage,
            page.NormalizedPageSize,
            total);
    }

    public async Task<DayCloseDto> PreviewDayCloseAsync(
        DateOnly businessDate,
        decimal? countedCash,
        Guid? branchId,
        CancellationToken cancellationToken)
    {
        if (businessDate > clock.Today)
        {
            throw new ValidationAppException("businessDate", "A future business date cannot be closed.");
        }

        var branch = await ServiceHelpers.LoadBranchAsync(
            branchStore, ServiceHelpers.ResolveBranch(currentUser, branchId), cancellationToken);
        var snapshot = await BuildSnapshotAsync(
            branch,
            businessDate,
            countedCash is { } counted ? Math.Max(0m, MoneyMath.Round(counted)) : null,
            cancellationToken);

        return new DayCloseDto
        {
            Id = Guid.Empty,
            Number = string.Empty,
            BranchId = branch.Id,
            BranchName = branch.Name,
            BusinessDate = businessDate,
            ClosedAt = clock.UtcNow,
            ClosedByName = currentUser.Name ?? string.Empty,
            Snapshot = snapshot
        };
    }

    public async Task<DayCloseDto> CloseDayAsync(
        CloseDayRequest request,
        CancellationToken cancellationToken)
    {
        var businessDate = request.BusinessDate ?? clock.Today;
        if (businessDate > clock.Today)
        {
            throw new ValidationAppException("businessDate", "A future business date cannot be closed.");
        }

        if (request.CountedCash < 0)
        {
            throw new ValidationAppException("countedCash", "The counted cash cannot be negative.");
        }

        var branch = await ServiceHelpers.LoadBranchAsync(
            branchStore, ServiceHelpers.ResolveBranch(currentUser, request.BranchId), cancellationToken);
        var existing = await dayCloseStore.FindByDateAsync(
            branch.Id,
            businessDate,
            tracking: true,
            cancellationToken);
        if (existing is not null && existing.ReopenedAt is null)
        {
            throw new ConflictAppException($"{businessDate} is already closed for {branch.Name}.");
        }

        var counted = MoneyMath.Round(request.CountedCash);
        var snapshot = await BuildSnapshotAsync(branch, businessDate, counted, cancellationToken);
        var userId = currentUser.RequireUserId();

        DayClose close;
        if (existing is null)
        {
            close = new DayClose
            {
                Number = await numbers.NextAsync(DocumentDefaults.ZReport, cancellationToken),
                BranchId = branch.Id,
                BusinessDate = businessDate
            };
            dayCloseStore.Add(close);
        }
        else
        {
            close = existing;
            close.ReopenedAt = null;
            close.ReopenedByUserId = null;
            close.ReopenReason = string.Empty;
        }

        close.ClosedAt = clock.UtcNow;
        close.ClosedByUserId = userId;
        close.SnapshotJson = JsonSerializer.Serialize(snapshot, SnapshotOptions);
        close.Notes = request.Notes?.Trim() ?? string.Empty;

        audit.Write("Business day closed", "DayClose", close.Id.ToString(),
            $"{branch.Name} {businessDate} closed with {snapshot.SalesTotal} sales and a {snapshot.DrawerVariance} drawer variance.",
            AuditCategories.Finance,
            Math.Abs(snapshot.DrawerVariance) <= AppDefaults.DrawerTolerance
                ? AuditSeverities.Info
                : AuditSeverities.Warning,
            close.Number);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return MapDayClose(close, currentUser.Name, null, branch.Name);
    }

    public async Task<DayCloseDto> ReopenDayAsync(
        Guid id,
        ReopenDayRequest request,
        CancellationToken cancellationToken)
    {
        var close = await dayCloseStore.FindAsync(id, tracking: true, cancellationToken)
            ?? throw new AppNotFoundException("The day close was not found.");

        if (!currentUser.IsInRole(SystemRoles.SuperAdmin) && currentUser.BranchId != close.BranchId)
        {
            throw new ForbiddenAppException("This day close belongs to another branch.");
        }

        if (close.ReopenedAt is not null)
        {
            throw new BusinessRuleAppException("This business day is already reopened.");
        }

        close.ReopenedAt = clock.UtcNow;
        close.ReopenedByUserId = currentUser.RequireUserId();
        close.ReopenReason = request.Reason.Trim();

        audit.Write("Business day reopened", "DayClose", close.Id.ToString(),
            $"{close.BusinessDate} reopened" +
            (close.ReopenReason.Length > 0 ? $" — {close.ReopenReason}" : string.Empty) + ".",
            AuditCategories.Finance, AuditSeverities.Warning, close.Number);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return MapDayClose(close, currentUser.Name, currentUser.Name);
    }

    private async Task<DayCloseSnapshotDto> BuildSnapshotAsync(
        Branch branch,
        DateOnly businessDate,
        decimal? countedOverride,
        CancellationToken cancellationToken)
    {
        var inputs = await finance.DayCloseInputsAsync(
            businessDate,
            branch.Id,
            string.Equals(branch.Kind, BranchKinds.Warehouse, StringComparison.OrdinalIgnoreCase),
            cancellationToken);
        var invoices = inputs.InvoiceSubtotals;
        var payments = inputs.Payments;
        var claims = inputs.Claims;
        var returns = inputs.Returns;
        var expenses = inputs.Expenses;
        var supplierPayments = inputs.SupplierPaymentAmounts;
        var shifts = inputs.Shifts;

        var refundsCash = MoneyMath.Round(returns
            .Where(x => string.Equals(x.RefundMethod, RefundMethods.Cash, StringComparison.OrdinalIgnoreCase))
            .Sum(x => x.Refund));
        var expensesCash = MoneyMath.Round(expenses
            .Where(x => string.Equals(x.Method, ExpenseMethods.Cash, StringComparison.OrdinalIgnoreCase))
            .Sum(x => x.Amount));

        var drawerOpening = MoneyMath.Round(shifts.Sum(x => x.OpeningFloat));
        var drawerCashSales = MoneyMath.Round(shifts.Sum(x => x.CashSales));
        var drawerPayouts = MoneyMath.Round(shifts.Sum(x => x.Payouts));
        var drawerExpected = MoneyMath.Round(drawerOpening + drawerCashSales - drawerPayouts);
        var drawerCounted = countedOverride ?? MoneyMath.Round(
            shifts.Sum(x => x.CountedCash ?? x.OpeningFloat + x.CashSales - x.Payouts));

        var collectedCash = MoneyMath.Round(payments
            .Where(x => string.Equals(x.Method, PaymentMethods.Cash, StringComparison.OrdinalIgnoreCase))
            .Sum(x => x.Amount));
        var collectedCard = MoneyMath.Round(payments
            .Where(x => string.Equals(x.Method, PaymentMethods.Card, StringComparison.OrdinalIgnoreCase))
            .Sum(x => x.Amount));
        var collectedMobile = MoneyMath.Round(payments
            .Where(x => string.Equals(x.Method, PaymentMethods.MobileMoney, StringComparison.OrdinalIgnoreCase))
            .Sum(x => x.Amount));
        var collectedBank = MoneyMath.Round(payments
            .Where(x => string.Equals(x.Method, PaymentMethods.BankTransfer, StringComparison.OrdinalIgnoreCase))
            .Sum(x => x.Amount));
        var collectedInsurance = MoneyMath.Round(payments
            .Where(x => string.Equals(x.Method, PaymentMethods.InsuranceSettlement, StringComparison.OrdinalIgnoreCase))
            .Sum(x => x.Amount));

        return new DayCloseSnapshotDto
        {
            InvoiceCount = invoices.Count,
            SalesTotal = MoneyMath.Round(invoices.Sum()),
            CollectedTotal = MoneyMath.Round(payments.Sum(x => x.Amount)),
            CollectedCash = collectedCash,
            CollectedCard = collectedCard,
            CollectedMobile = collectedMobile,
            CollectedBank = collectedBank,
            CollectedInsurance = collectedInsurance,
            RefundCount = returns.Count,
            RefundsTotal = MoneyMath.Round(returns.Sum(x => x.Refund)),
            RefundsCash = refundsCash,
            ClaimsCount = claims.Count,
            ClaimsClaimed = MoneyMath.Round(claims.Sum(x => x.Claimed)),
            ClaimsApproved = MoneyMath.Round(claims
                .Where(x =>
                    x.Status == ClaimStatuses.Approved ||
                    x.Status == ClaimStatuses.PartiallyApproved ||
                    x.Status == ClaimStatuses.Paid)
                .Sum(x => x.Approved)),
            ExpenseCount = expenses.Count,
            ExpensesTotal = MoneyMath.Round(expenses.Sum(x => x.Amount)),
            ExpensesCash = expensesCash,
            SupplierPaymentCount = supplierPayments.Count,
            SupplierPaymentsTotal = MoneyMath.Round(supplierPayments.Sum()),
            ShiftCount = shifts.Count,
            OpenShiftCount = shifts.Count(x => x.ClosedAt is null),
            DrawerOpening = drawerOpening,
            DrawerCashSales = drawerCashSales,
            DrawerCardSales = MoneyMath.Round(shifts.Sum(x => x.CardSales)),
            DrawerMobileSales = MoneyMath.Round(shifts.Sum(x => x.MobileSales)),
            DrawerPayouts = drawerPayouts,
            DrawerExpected = drawerExpected,
            DrawerCounted = drawerCounted,
            DrawerVariance = MoneyMath.Round(drawerCounted - drawerExpected),
            NetCash = MoneyMath.Round(drawerCashSales - refundsCash - expensesCash)
        };
    }

    private static int TermDays(string terms) => terms switch
    {
        "Advance payment" => 0,
        "Cash on delivery" => 0,
        "Net 15" => 15,
        "Net 30" => 30,
        "Net 45" => 45,
        _ => ParseNetDays(terms)
    };

    private static int ParseNetDays(string terms)
    {
        const string prefix = "Net ";
        if (terms.StartsWith(prefix, StringComparison.OrdinalIgnoreCase) &&
            int.TryParse(terms[prefix.Length..], out var days))
        {
            return Math.Max(days, 0);
        }

        return AppDefaults.DefaultSettlementDays;
    }

    private Task<IReadOnlyDictionary<Guid, string>> BranchNamesAsync(
        IEnumerable<Guid> branchIds,
        CancellationToken cancellationToken) =>
        branchLookup.NamesAsync(branchIds.Distinct().ToList(), cancellationToken);

    private Task<IReadOnlyDictionary<Guid, string>> UserNamesAsync(
        IEnumerable<Guid?> userIds,
        CancellationToken cancellationToken) =>
        staff.NamesAsync(
            userIds
                .Where(x => x is not null)
                .Select(x => x!.Value)
                .Distinct()
                .ToList(),
            cancellationToken);

    private static ExpenseDto MapExpense(
        Expense expense,
        string? branchName,
        string? recordedByName) => new()
    {
        Id = expense.Id,
        Number = expense.Number,
        BranchId = expense.BranchId,
        BranchName = branchName ?? string.Empty,
        Date = expense.Date,
        Category = expense.Category,
        Vendor = expense.Vendor,
        Description = expense.Description,
        Amount = expense.Amount,
        Method = expense.Method,
        Reference = expense.Reference,
        RecordedByName = recordedByName ?? string.Empty,
        Note = expense.Note
    };

    private static SupplierPaymentDto MapSupplierPayment(
        SupplierPayment payment,
        string? recordedByName) => new()
    {
        Id = payment.Id,
        Number = payment.Number,
        SupplierId = payment.SupplierId,
        SupplierName = payment.Supplier?.Name ?? string.Empty,
        Amount = payment.Amount,
        Method = payment.Method,
        PaidAt = payment.PaidAt,
        Reference = payment.Reference,
        Note = payment.Note,
        RecordedByName = recordedByName ?? string.Empty
    };

    private static DayCloseDto MapDayClose(
        DayClose close,
        string? closedByName,
        string? reopenedByName,
        string? branchName = null)
    {
        DayCloseSnapshotDto snapshot;
        try
        {
            snapshot = JsonSerializer.Deserialize<DayCloseSnapshotDto>(
                close.SnapshotJson,
                SnapshotOptions) ?? new DayCloseSnapshotDto();
        }
        catch (JsonException)
        {
            snapshot = new DayCloseSnapshotDto();
        }

        return new DayCloseDto
        {
            Id = close.Id,
            Number = close.Number,
            BranchId = close.BranchId,
            BranchName = branchName ?? string.Empty,
            BusinessDate = close.BusinessDate,
            ClosedAt = close.ClosedAt,
            ClosedByName = closedByName ?? string.Empty,
            Snapshot = snapshot,
            Notes = close.Notes,
            ReopenedAt = close.ReopenedAt,
            ReopenedByName = reopenedByName ?? string.Empty,
            ReopenReason = close.ReopenReason
        };
    }
}
