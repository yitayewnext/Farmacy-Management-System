using FFS.Implementation.Interfaces.Billing;
using FFS.Infrastructure.Models.Billing;
using FFS.Shared.Exceptions;
using Microsoft.EntityFrameworkCore;
using FFS.Infrastructure.DataContexts;

namespace FFS.Implementation.Services.Billing;

public sealed class PayerRepository(FFSDbContext db) : IPayerRepository
{
    public async Task<(IReadOnlyList<Payer> Items, int Total)> ListAsync(
        string? search,
        int skip,
        int take,
        CancellationToken cancellationToken = default)
    {
        var query = db.Payers.AsNoTracking().Where(x => !x.IsArchived);
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            query = query.Where(x =>
                x.Name.Contains(term) ||
                x.Code.Contains(term) ||
                x.ContactPerson.Contains(term));
        }

        var total = await query.CountAsync(cancellationToken);
        var items = await query
            .OrderBy(x => x.Name)
            .Skip(skip)
            .Take(take)
            .ToListAsync(cancellationToken);

        return (items, total);
    }

    public Task<Payer?> FindAsync(
        Guid id,
        bool includeArchived = false,
        bool tracking = false,
        CancellationToken cancellationToken = default)
    {
        var query = db.Payers.AsQueryable();
        if (!includeArchived)
        {
            query = query.Where(x => !x.IsArchived);
        }

        if (!tracking)
        {
            query = query.AsNoTracking();
        }

        return query.FirstOrDefaultAsync(x => x.Id == id, cancellationToken);
    }

    public Task<bool> NameExistsAsync(
        string name,
        Guid? excludePayerId = null,
        CancellationToken cancellationToken = default) =>
        db.Payers.AnyAsync(
            x => x.Name == name && (excludePayerId == null || x.Id != excludePayerId),
            cancellationToken);

    public void Add(Payer payer) => db.Payers.Add(payer);
}

public sealed class PolicyRepository(FFSDbContext db) : IPolicyRepository
{
    public async Task<(IReadOnlyList<Policy> Items, int Total)> ListAsync(
        Guid? customerId,
        Guid? payerId,
        string? status,
        DateOnly today,
        string? search,
        int skip,
        int take,
        CancellationToken cancellationToken = default)
    {
        var query = db.Policies
            .AsNoTracking()
            .Include(x => x.Payer)
            .Include(x => x.Customer)
            .AsQueryable();

        if (customerId is { } customer)
        {
            query = query.Where(x => x.CustomerId == customer);
        }

        if (payerId is { } payer)
        {
            query = query.Where(x => x.PayerId == payer);
        }

        if (!string.IsNullOrWhiteSpace(status))
        {
            if (status.Equals("Expired", StringComparison.OrdinalIgnoreCase))
            {
                query = query.Where(x => x.ValidUntil < today);
            }
            else
            {
                query = query.Where(x =>
                    x.ValidUntil >= today &&
                    x.Status == status);
            }
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            query = query.Where(x =>
                x.Number.Contains(term) ||
                x.MemberId.Contains(term) ||
                x.Plan.Contains(term) ||
                x.Customer.Name.Contains(term) ||
                x.Payer.Name.Contains(term));
        }

        var total = await query.CountAsync(cancellationToken);
        var items = await query
            .OrderBy(x => x.ValidUntil)
            .Skip(skip)
            .Take(take)
            .ToListAsync(cancellationToken);

        return (items, total);
    }

    public Task<Policy?> FindAsync(
        Guid id,
        bool withDetails = false,
        bool tracking = false,
        CancellationToken cancellationToken = default)
    {
        var query = db.Policies.AsQueryable();
        if (withDetails)
        {
            query = query
                .Include(x => x.Payer)
                .Include(x => x.Customer);
        }

        if (!tracking)
        {
            query = query.AsNoTracking();
        }

        return query.FirstOrDefaultAsync(x => x.Id == id, cancellationToken);
    }

    public Task<bool> MemberExistsAsync(
        Guid payerId,
        string memberId,
        CancellationToken cancellationToken = default) =>
        db.Policies.AnyAsync(
            x => x.PayerId == payerId && x.MemberId == memberId,
            cancellationToken);

    public void Add(Policy policy) => db.Policies.Add(policy);
}

public sealed class ClaimRepository(FFSDbContext db) : IClaimRepository
{
    public async Task<(IReadOnlyList<Claim> Items, int Total)> ListAsync(
        string? status,
        Guid? payerId,
        Guid? branchId,
        int skip,
        int take,
        CancellationToken cancellationToken = default)
    {
        var query = db.Claims
            .AsNoTracking()
            .Include(x => x.Invoice)
            .Include(x => x.Payer)
            .Include(x => x.Customer)
            .AsQueryable();

        if (branchId is { } branch)
        {
            query = query.Where(x => x.Invoice.BranchId == branch);
        }

        if (!string.IsNullOrWhiteSpace(status))
        {
            query = query.Where(x => x.Status == status);
        }

        if (payerId is { } payer)
        {
            query = query.Where(x => x.PayerId == payer);
        }

        var total = await query.CountAsync(cancellationToken);
        var items = await query
            .OrderByDescending(x => x.CreatedAt)
            .Skip(skip)
            .Take(take)
            .ToListAsync(cancellationToken);

        return (items, total);
    }

    public Task<Claim?> FindAsync(
        Guid id,
        bool tracking = false,
        CancellationToken cancellationToken = default)
    {
        var query = db.Claims
            .Include(x => x.Invoice)
            .Include(x => x.Payer)
            .Include(x => x.Customer)
            .AsQueryable();

        if (!tracking)
        {
            query = query.AsNoTracking();
        }

        return query.FirstOrDefaultAsync(x => x.Id == id, cancellationToken);
    }

    public void Add(Claim claim) => db.Claims.Add(claim);

    public void RemoveRange(IEnumerable<Claim> claims) => db.Claims.RemoveRange(claims);
}

public sealed class InvoiceRepository(FFSDbContext db) : IInvoiceRepository
{
    public async Task<(IReadOnlyList<Invoice> Items, int Total)> ListAsync(
        Guid? branchId,
        Guid? customerId,
        string? status,
        DateOnly today,
        string? search,
        int skip,
        int take,
        CancellationToken cancellationToken = default)
    {
        var query = DetailedQuery();

        if (branchId is { } branch)
        {
            query = query.Where(x => x.BranchId == branch);
        }

        if (customerId is { } customer)
        {
            query = query.Where(x => x.CustomerId == customer);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            query = query.Where(x =>
                x.Number.Contains(term) ||
                x.CustomerName.Contains(term));
        }

        query = ApplyStatus(query, status, today);

        var total = await query.CountAsync(cancellationToken);
        var items = await query
            .OrderByDescending(x => x.IssuedAt)
            .ThenByDescending(x => x.CreatedAt)
            .Skip(skip)
            .Take(take)
            .ToListAsync(cancellationToken);

        return (items, total);
    }

    public Task<Invoice?> FindAsync(
        Guid id,
        bool withDetails = false,
        bool tracking = false,
        CancellationToken cancellationToken = default)
    {
        IQueryable<Invoice> query = withDetails
            ? DetailedQuery()
            : db.Invoices.AsQueryable();

        if (!tracking)
        {
            query = query.AsNoTracking();
        }

        return query.FirstOrDefaultAsync(x => x.Id == id, cancellationToken);
    }

    public Task<Invoice?> FindForVoidAsync(
        Guid id,
        CancellationToken cancellationToken = default) =>
        db.Invoices
            .Include(x => x.StockAllocations)
            .Include(x => x.Claims)
            .Include(x => x.PaymentAllocations)
            .FirstOrDefaultAsync(x => x.Id == id, cancellationToken);

    public async Task<IReadOnlyList<Invoice>> ListOpenForAccountAsync(
        Guid accountId,
        CancellationToken cancellationToken = default) =>
        await db.Invoices
            .Where(x =>
                x.CustomerId == accountId &&
                x.OnAccount &&
                x.VoidedAt == null &&
                x.Paid < x.PatientDue)
            .OrderBy(x => x.IssuedAt)
            .ToListAsync(cancellationToken);

    public Task<Invoice?> FindForReturnAsync(
        Guid id,
        CancellationToken cancellationToken = default) =>
        db.Invoices
            .Include(x => x.Lines)
            .Include(x => x.StockAllocations)
            .Include(x => x.PaymentAllocations)
            .FirstOrDefaultAsync(x => x.Id == id, cancellationToken);

    public async Task<IReadOnlyList<InvoiceReturn>> ListReturnsAsync(
        Guid invoiceId,
        CancellationToken cancellationToken = default) =>
        await db.InvoiceReturns
            .AsNoTracking()
            .Include(x => x.Medicine)
            .Include(x => x.RefundPayment)
            .Where(x => x.InvoiceId == invoiceId)
            .OrderByDescending(x => x.LoggedAt)
            .ToListAsync(cancellationToken);

    public void Add(Invoice invoice) => db.Invoices.Add(invoice);

    public void AddReturn(InvoiceReturn invoiceReturn) => db.InvoiceReturns.Add(invoiceReturn);

    private IQueryable<Invoice> DetailedQuery() =>
        db.Invoices
            .AsNoTracking()
            .Include(x => x.Customer)
            .Include(x => x.Payer)
            .Include(x => x.Lines)
            .ThenInclude(x => x.Medicine)
            .Include(x => x.StockAllocations)
            .ThenInclude(x => x.Batch);

    private static IQueryable<Invoice> ApplyStatus(
        IQueryable<Invoice> query,
        string? status,
        DateOnly today)
    {
        if (string.IsNullOrWhiteSpace(status))
        {
            return query;
        }

        return status.ToLowerInvariant() switch
        {
            "void" => query.Where(x => x.VoidedAt != null),
            "covered" => query.Where(x => x.VoidedAt == null && x.PatientDue == 0m),
            "paid" => query.Where(x =>
                x.VoidedAt == null && x.PatientDue > 0m && x.Paid >= x.PatientDue),
            "overdue" => query.Where(x =>
                x.VoidedAt == null && x.Paid < x.PatientDue && x.DueAt < today),
            "on account" => query.Where(x =>
                x.VoidedAt == null && x.OnAccount && x.Paid == 0m &&
                x.DueAt >= today && x.Paid < x.PatientDue),
            "outstanding" => query.Where(x =>
                x.VoidedAt == null && !x.OnAccount && x.Paid == 0m &&
                x.DueAt >= today && x.Paid < x.PatientDue),
            "part paid" => query.Where(x =>
                x.VoidedAt == null && x.Paid > 0m && x.Paid < x.PatientDue && x.DueAt >= today),
            _ => throw new ValidationAppException("status", "Choose a supported invoice status.")
        };
    }
}

public sealed class PaymentRepository(FFSDbContext db) : IPaymentRepository
{
    public async Task<(IReadOnlyList<Payment> Items, int Total)> ListAsync(
        Guid? branchId,
        Guid? invoiceId,
        Guid? accountId,
        int skip,
        int take,
        CancellationToken cancellationToken = default)
    {
        var query = db.Payments
            .AsNoTracking()
            .Include(x => x.Invoice)
            .Include(x => x.Account)
            .Include(x => x.Claim)
            .Include(x => x.Allocations)
            .ThenInclude(x => x.Invoice)
            .AsQueryable();

        if (branchId is { } branch)
        {
            query = query.Where(x => x.BranchId == branch);
        }

        if (invoiceId is { } invoice)
        {
            query = query.Where(x =>
                x.InvoiceId == invoice ||
                x.Allocations.Any(allocation => allocation.InvoiceId == invoice));
        }

        if (accountId is { } account)
        {
            query = query.Where(x => x.AccountId == account);
        }

        var total = await query.CountAsync(cancellationToken);
        var items = await query
            .OrderByDescending(x => x.ReceivedAt)
            .Skip(skip)
            .Take(take)
            .ToListAsync(cancellationToken);

        return (items, total);
    }

    public Task<Payment?> FindWithDetailsAsync(
        Guid id,
        CancellationToken cancellationToken = default) =>
        db.Payments
            .AsNoTracking()
            .Include(x => x.Invoice)
            .Include(x => x.Account)
            .Include(x => x.Claim)
            .Include(x => x.Allocations)
            .ThenInclude(x => x.Invoice)
            .FirstOrDefaultAsync(x => x.Id == id, cancellationToken);

    public Task<Payment?> FindForRefundAsync(
        Guid id,
        CancellationToken cancellationToken = default) =>
        db.Payments
            .Include(x => x.Invoice)
            .FirstOrDefaultAsync(x => x.Id == id, cancellationToken);

    public void Add(Payment payment) => db.Payments.Add(payment);
}

public sealed class CustomerAccountRepository(FFSDbContext db) : ICustomerAccountRepository
{
    public async Task<(IReadOnlyList<CustomerAccount> Items, int Total)> ListAsync(
        string? search,
        int skip,
        int take,
        CancellationToken cancellationToken = default)
    {
        var query = db.CustomerAccounts.AsNoTracking().Where(x => !x.IsArchived);
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            query = query.Where(x =>
                x.Name.Contains(term) ||
                x.Code.Contains(term) ||
                x.Phone.Contains(term) ||
                x.Contact.Contains(term));
        }

        var total = await query.CountAsync(cancellationToken);
        var items = await query
            .OrderBy(x => x.Name)
            .Skip(skip)
            .Take(take)
            .ToListAsync(cancellationToken);

        return (items, total);
    }

    public Task<CustomerAccount?> FindAsync(
        Guid id,
        bool includeArchived = false,
        bool tracking = false,
        CancellationToken cancellationToken = default)
    {
        var query = db.CustomerAccounts.AsQueryable();
        if (!includeArchived)
        {
            query = query.Where(x => !x.IsArchived);
        }

        if (!tracking)
        {
            query = query.AsNoTracking();
        }

        return query.FirstOrDefaultAsync(x => x.Id == id, cancellationToken);
    }

    public Task<bool> ExistsAsync(
        Guid id,
        bool includeArchived = false,
        CancellationToken cancellationToken = default)
    {
        var query = db.CustomerAccounts.AsQueryable();
        if (!includeArchived)
        {
            query = query.Where(x => !x.IsArchived);
        }

        return query.AnyAsync(x => x.Id == id, cancellationToken);
    }

    public void Add(CustomerAccount account) => db.CustomerAccounts.Add(account);
}

public sealed class ChronicMedicationRepository(FFSDbContext db) : IChronicMedicationRepository
{
    public async Task<IReadOnlyList<ChronicMedication>> ListForAccountAsync(
        Guid accountId,
        CancellationToken cancellationToken = default) =>
        await db.ChronicMedications
            .AsNoTracking()
            .Include(x => x.Medicine)
            .Where(x => x.AccountId == accountId)
            .OrderBy(x => x.NextRefill)
            .ToListAsync(cancellationToken);

    public Task<ChronicMedication?> FindAsync(
        Guid id,
        bool withDetails = false,
        bool tracking = false,
        CancellationToken cancellationToken = default)
    {
        var query = db.ChronicMedications.AsQueryable();
        if (withDetails)
        {
            query = query
                .Include(x => x.Account)
                .Include(x => x.Medicine);
        }

        if (!tracking)
        {
            query = query.AsNoTracking();
        }

        return query.FirstOrDefaultAsync(x => x.Id == id, cancellationToken);
    }

    public void Add(ChronicMedication medication) => db.ChronicMedications.Add(medication);
}
