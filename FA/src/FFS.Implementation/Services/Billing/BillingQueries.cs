using FFS.Implementation.Interfaces.Billing;
using FFS.Infrastructure.DataContexts;
using FFS.Shared.Constants;
using Microsoft.EntityFrameworkCore;

namespace FFS.Implementation.Services.Billing;

public sealed class BillingQuery(FFSDbContext db) : IBillingQuery
{
    public async Task<BillingKpiInputs> KpiInputsAsync(
        Guid? branchId,
        DateOnly weekStart,
        DateTimeOffset weekStartAt,
        DateOnly refillHorizon,
        CancellationToken cancellationToken = default)
    {
        var invoices = db.Invoices.AsNoTracking().AsQueryable();
        var payments = db.Payments.AsNoTracking().AsQueryable();
        var claims = db.Claims.AsNoTracking().AsQueryable();

        if (branchId is { } branch)
        {
            invoices = invoices.Where(x => x.BranchId == branch);
            payments = payments.Where(x => x.BranchId == branch);
            claims = claims.Where(x => x.Invoice.BranchId == branch);
        }

        var weekInvoiceSubtotals = await invoices
            .Where(x => x.VoidedAt == null && x.IssuedAt >= weekStart)
            .Select(x => x.Subtotal)
            .ToListAsync(cancellationToken);

        var weekPaymentAmounts = await payments
            .Where(x => x.ReceivedAt >= weekStartAt)
            .Select(x => x.Amount)
            .ToListAsync(cancellationToken);

        var nonAccountInvoices = await invoices
            .Where(x => x.VoidedAt == null && !x.OnAccount)
            .Select(x => new InvoiceBalanceRow(x.PatientDue, x.Paid, x.DueAt))
            .ToListAsync(cancellationToken);

        var accounts = await db.CustomerAccounts
            .AsNoTracking()
            .Where(x => !x.IsArchived)
            .Select(x => new AccountCreditRow(x.Balance, x.CreditLimit))
            .ToListAsync(cancellationToken);

        var openClaimCount = await claims.CountAsync(
            x =>
                x.Status == ClaimStatuses.Draft ||
                x.Status == ClaimStatuses.Submitted ||
                x.Status == ClaimStatuses.InReview,
            cancellationToken);

        var receivableClaims = await claims
            .Where(x => x.Status != ClaimStatuses.Paid && x.Status != ClaimStatuses.Rejected)
            .Select(x => new ClaimReceivableRow(x.Claimed, x.Approved))
            .ToListAsync(cancellationToken);

        var refillsDue = await db.ChronicMedications
            .AsNoTracking()
            .CountAsync(x => x.NextRefill <= refillHorizon, cancellationToken);

        return new BillingKpiInputs(
            weekInvoiceSubtotals,
            weekPaymentAmounts,
            nonAccountInvoices,
            accounts,
            openClaimCount,
            receivableClaims,
            refillsDue);
    }
}
