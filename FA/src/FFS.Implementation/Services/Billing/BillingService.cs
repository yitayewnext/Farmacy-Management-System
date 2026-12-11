using FFS.Infrastructure.Models.Inventory;
using FFS.Implementation.Services.Common;
using FFS.Implementation.DTOs.Billing;
using FFS.Implementation.Interfaces.Billing;
using FFS.Implementation.Interfaces;
using FFS.Implementation.Interfaces.Common;
using FFS.Implementation.Interfaces.Core;
using FFS.Implementation.Interfaces.Dispensing;
using FFS.Implementation.Interfaces.Inventory;
using FFS.Infrastructure.Models.Billing;
using FFS.Shared.Api;
using FFS.Shared.Authentication;
using FFS.Shared.Constants;
using FFS.Shared.Domain;
using FFS.Shared.Exceptions;
using FFS.Shared.Time;

namespace FFS.Implementation.Services.Billing;

public sealed class BillingService(
    IPayerRepository payerStore,
    IPolicyRepository policyStore,
    IClaimRepository claimStore,
    IInvoiceRepository invoiceStore,
    IPaymentRepository paymentStore,
    ICustomerAccountRepository accountStore,
    IChronicMedicationRepository chronicStore,
    IBillingQuery billing,
    IMedicineRepository medicineStore,
    IBatchRepository batchStore,
    IPatientRepository patientStore,
    ISettingsRepository settingsStore,
    IBranchRepository branchStore,
    IBranchLookup branchLookup,
    IStaffLookup staff,
    ICurrentUserService currentUser,
    IDocumentNumberGenerator numbers,
    IAuditWriter audit,
    IClock clock,
    IUnitOfWork unitOfWork) : IBillingService
{
    public async Task<PagedResult<PayerDto>> ListPayersAsync(
        PageRequest page,
        string? search,
        CancellationToken cancellationToken)
    {
        var (payers, total) = await payerStore.ListAsync(
            search,
            (page.NormalizedPage - 1) * page.NormalizedPageSize,
            page.NormalizedPageSize,
            cancellationToken);

        return PagedResult<PayerDto>.From(
            payers.Select(MapPayer).ToList(),
            page.NormalizedPage,
            page.NormalizedPageSize,
            total);
    }

    public async Task<PayerDto> CreatePayerAsync(
        PayerRequest request,
        CancellationToken cancellationToken)
    {
        var payer = new Payer
        {
            Code = await numbers.NextAsync(DocumentDefaults.Payer, cancellationToken)
        };

        Apply(payer, request);

        if (await payerStore.NameExistsAsync(payer.Name, cancellationToken: cancellationToken))
        {
            throw new BusinessRuleAppException("A payer with this name already exists.");
        }

        payerStore.Add(payer);
        audit.Write("Payer added", "Payer", payer.Id.ToString(),
            $"{payer.Name} ({payer.Type}) added at {payer.DefaultCopay:0.##}% copay, {payer.SettlementDays}-day settlement.",
            AuditCategories.Finance, AuditSeverities.Info, payer.Code);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return MapPayer(payer);
    }

    public async Task<PayerDto> UpdatePayerAsync(
        Guid id,
        PayerRequest request,
        CancellationToken cancellationToken)
    {
        var payer = await payerStore.FindAsync(id, tracking: true, cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("The payer was not found.");

        Apply(payer, request);

        if (await payerStore.NameExistsAsync(payer.Name, payer.Id, cancellationToken))
        {
            throw new BusinessRuleAppException("A payer with this name already exists.");
        }

        audit.Write("Payer updated", "Payer", payer.Id.ToString(),
            $"{payer.Name} details were updated.",
            AuditCategories.Finance, AuditSeverities.Info, payer.Code);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return MapPayer(payer);
    }

    public async Task<PayerDto> ArchivePayerAsync(Guid id, CancellationToken cancellationToken)
    {
        var payer = await payerStore.FindAsync(id, tracking: true, cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("The payer was not found.");

        payer.IsArchived = true;
        audit.Write("Payer archived", "Payer", payer.Id.ToString(),
            $"{payer.Name} was archived; it can no longer be chosen on new invoices.",
            AuditCategories.Finance, AuditSeverities.Warning, payer.Code);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return MapPayer(payer);
    }

    public async Task<PagedResult<PolicyDto>> ListPoliciesAsync(
        PageRequest page,
        Guid? customerId,
        Guid? payerId,
        string? status,
        string? search,
        CancellationToken cancellationToken)
    {
        var today = clock.Today;
        var (policies, total) = await policyStore.ListAsync(
            customerId,
            payerId,
            status,
            today,
            search,
            (page.NormalizedPage - 1) * page.NormalizedPageSize,
            page.NormalizedPageSize,
            cancellationToken);

        return PagedResult<PolicyDto>.From(
            policies.Select(policy => MapPolicy(policy, today)).ToList(),
            page.NormalizedPage,
            page.NormalizedPageSize,
            total);
    }

    public async Task<PolicyDto> CreatePolicyAsync(
        PolicyRequest request,
        CancellationToken cancellationToken)
    {
        var payer = await payerStore.FindAsync(request.PayerId, cancellationToken: cancellationToken)
            ?? throw new ValidationAppException("payerId", "Choose an active payer.");

        var customer = await accountStore.FindAsync(request.CustomerId, cancellationToken: cancellationToken)
            ?? throw new ValidationAppException("customerId", "Choose an existing customer account.");

        if (request.ValidUntil < clock.Today)
        {
            throw new ValidationAppException("validUntil", "The cover end date has already passed.");
        }

        var memberId = request.MemberId.Trim();
        if (await policyStore.MemberExistsAsync(payer.Id, memberId, cancellationToken))
        {
            throw new BusinessRuleAppException(
                "A policy with this member number already exists for the payer.");
        }

        var policy = new Policy
        {
            Number = await numbers.NextAsync(DocumentDefaults.Policy, cancellationToken),
            PayerId = payer.Id,
            CustomerId = customer.Id,
            Plan = request.Plan.Trim(),
            MemberId = memberId,
            Copay = Math.Clamp(request.Copay, 0m, 100m),
            AnnualLimit = Math.Max(request.AnnualLimit, 0m),
            UsedAmount = 0m,
            ValidUntil = request.ValidUntil,
            Status = "Pending",
            Note = request.Note?.Trim() ?? string.Empty
        };

        policyStore.Add(policy);
        audit.Write("Insurance policy added", "Policy", policy.Id.ToString(),
            $"{payer.Name} · {policy.Plan}: member {policy.MemberId} at {policy.Copay:0.##}% copay with a {policy.AnnualLimit} annual limit.",
            AuditCategories.Finance, AuditSeverities.Info, policy.Number);

        await unitOfWork.SaveChangesAsync(cancellationToken);

        var saved = await policyStore.FindAsync(
                policy.Id,
                withDetails: true,
                cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("The insurance policy was not found.");

        return MapPolicy(saved, clock.Today);
    }

    public async Task<PolicyDto> VerifyPolicyAsync(Guid id, CancellationToken cancellationToken)
    {
        var policy = await policyStore.FindAsync(
                id,
                withDetails: true,
                tracking: true,
                cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("The insurance policy was not found.");

        var today = clock.Today;
        var renewed = policy.Verify(today, clock.UtcNow);

        audit.Write("Insurance policy verified", "Policy", policy.Id.ToString(),
            $"{policy.Plan} verified for {policy.Payer?.Name ?? "payer"}{(renewed ? $"; expired cover renewed to {policy.ValidUntil}" : string.Empty)}.",
            AuditCategories.Finance, AuditSeverities.Info, policy.Number);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return MapPolicy(policy, today);
    }

    public async Task<PagedResult<ClaimDto>> ListClaimsAsync(
        PageRequest page,
        string? status,
        Guid? payerId,
        Guid? branchId,
        CancellationToken cancellationToken)
    {
        var scope = ServiceHelpers.BranchFilter(currentUser, branchId);

        var (claims, total) = await claimStore.ListAsync(
            status,
            payerId,
            scope,
            (page.NormalizedPage - 1) * page.NormalizedPageSize,
            page.NormalizedPageSize,
            cancellationToken);

        return PagedResult<ClaimDto>.From(
            claims.Select(MapClaim).ToList(),
            page.NormalizedPage,
            page.NormalizedPageSize,
            total);
    }

    public async Task<ClaimDto> SubmitClaimAsync(Guid id, CancellationToken cancellationToken)
    {
        var claim = await LoadClaimAsync(id, cancellationToken);
        claim.Submit(clock.UtcNow);

        audit.Write("Insurance claim submitted", "Claim", claim.Id.ToString(),
            $"{claim.Claimed} claim sent to {claim.Payer?.Name ?? "payer"}.",
            AuditCategories.Finance, AuditSeverities.Info, claim.Number);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return MapClaim(await LoadClaimAsync(id, cancellationToken));
    }

    public async Task<ClaimDto> StartClaimReviewAsync(Guid id, CancellationToken cancellationToken)
    {
        var claim = await LoadClaimAsync(id, cancellationToken);
        claim.BeginReview();

        audit.Write("Insurance claim in review", "Claim", claim.Id.ToString(),
            $"{claim.Payer?.Name ?? "Payer"} started reviewing the {claim.Claimed} claim.",
            AuditCategories.Finance, AuditSeverities.Info, claim.Number);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return MapClaim(await LoadClaimAsync(id, cancellationToken));
    }

    public async Task<ClaimDto> ApproveClaimAsync(
        Guid id,
        ApproveClaimRequest request,
        CancellationToken cancellationToken)
    {
        var claim = await LoadClaimAsync(id, cancellationToken);
        claim.Approve(request.Amount);

        audit.Write("Insurance claim approved", "Claim", claim.Id.ToString(),
            $"{claim.Approved} of {claim.Claimed} approved ({claim.Status.ToLowerInvariant()}).",
            AuditCategories.Finance,
            claim.Status == ClaimStatuses.Approved ? AuditSeverities.Info : AuditSeverities.Warning,
            claim.Number);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return MapClaim(await LoadClaimAsync(id, cancellationToken));
    }

    public async Task<ClaimDto> RejectClaimAsync(Guid id, CancellationToken cancellationToken)
    {
        var claim = await LoadClaimAsync(id, cancellationToken);
        claim.Reject();

        audit.Write("Insurance claim rejected", "Claim", claim.Id.ToString(),
            $"{claim.Payer?.Name ?? "Payer"} rejected the {claim.Claimed} claim.",
            AuditCategories.Finance, AuditSeverities.Warning, claim.Number);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return MapClaim(await LoadClaimAsync(id, cancellationToken));
    }

    public async Task<ClaimDto> SettleClaimAsync(Guid id, CancellationToken cancellationToken)
    {
        var claim = await LoadClaimAsync(id, cancellationToken);

        if (!currentUser.IsInRole(SystemRoles.SuperAdmin) &&
            currentUser.BranchId != claim.Invoice.BranchId)
        {
            throw new ForbiddenAppException("This claim belongs to another branch.");
        }

        var amount = claim.Approved > 0 ? claim.Approved : claim.Claimed;
        var payment = new Payment
        {
            Number = await numbers.NextAsync(DocumentDefaults.Payment, cancellationToken),
            BranchId = claim.Invoice.BranchId,
            InvoiceId = claim.InvoiceId,
            ClaimId = claim.Id,
            PayerName = claim.Payer?.Name ?? "Insurance payer",
            Amount = amount,
            Method = PaymentMethods.InsuranceSettlement,
            ReceivedAt = clock.UtcNow,
            ReceivedByUserId = currentUser.RequireUserId(),
            Note = $"Claim {claim.Number} settlement."
        };

        payment.Allocations.Add(new PaymentAllocation
        {
            InvoiceId = claim.InvoiceId,
            Amount = amount
        });

        paymentStore.Add(payment);
        claim.Settle(payment.ReceivedAt);

        audit.Write("Insurance claim settled", "Claim", claim.Id.ToString(),
            $"{payment.Method} of {amount} booked as {payment.Number} against {claim.Invoice.Number}.",
            AuditCategories.Finance, AuditSeverities.Info, claim.Number);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return MapClaim(await LoadClaimAsync(id, cancellationToken));
    }

    public async Task<PagedResult<InvoiceDto>> ListInvoicesAsync(
        PageRequest page,
        Guid? branchId,
        string? status,
        Guid? customerId,
        string? search,
        CancellationToken cancellationToken)
    {
        var scope = ServiceHelpers.BranchFilter(currentUser, branchId);
        var today = clock.Today;

        var (invoices, total) = await invoiceStore.ListAsync(
            scope,
            customerId,
            status,
            today,
            search,
            (page.NormalizedPage - 1) * page.NormalizedPageSize,
            page.NormalizedPageSize,
            cancellationToken);

        var branches = await BranchNamesAsync(invoices.Select(x => x.BranchId), cancellationToken);
        return PagedResult<InvoiceDto>.From(
            invoices.Select(invoice => MapInvoice(invoice, branches, today)).ToList(),
            page.NormalizedPage,
            page.NormalizedPageSize,
            total);
    }

    public async Task<InvoiceDto> GetInvoiceAsync(Guid id, CancellationToken cancellationToken)
    {
        var invoice = await invoiceStore.FindAsync(
                id,
                withDetails: true,
                cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("The invoice was not found.");

        EnsureInvoiceVisible(invoice);
        var branches = await BranchNamesAsync([invoice.BranchId], cancellationToken);
        return MapInvoice(invoice, branches, clock.Today);
    }

    public async Task<InvoiceDto> CreateInvoiceAsync(
        CreateInvoiceRequest request,
        CancellationToken cancellationToken)
    {
        var branchId = ServiceHelpers.ResolveBranch(currentUser, request.BranchId);
        await ServiceHelpers.LoadBranchAsync(branchStore, branchId, cancellationToken);

        if (request.Lines.Count == 0)
        {
            throw new ValidationAppException("lines", "Add at least one medicine to the invoice.");
        }

        if (request.Lines.Any(line => line.Quantity <= 0))
        {
            throw new ValidationAppException("lines", "Every quantity must be greater than zero.");
        }

        var issuedAt = request.IssuedAt ?? clock.Today;
        if (issuedAt > clock.Today)
        {
            throw new ValidationAppException("issuedAt", "The issue date cannot be in the future.");
        }

        CustomerAccount? customer = null;
        if (request.CustomerId is { } customerId)
        {
            customer = await accountStore.FindAsync(
                    customerId,
                    tracking: true,
                    cancellationToken: cancellationToken)
                ?? throw new ValidationAppException("customerId", "Choose an existing customer account.");
        }

        var walkInName = request.WalkInName?.Trim() ?? string.Empty;
        if (customer is null && walkInName.Length == 0)
        {
            throw new ValidationAppException(
                "walkInName",
                "Choose a customer account or enter the walk-in customer name.");
        }

        Payer? payer = null;
        if (request.PayerId is { } payerId)
        {
            payer = await payerStore.FindAsync(payerId, cancellationToken: cancellationToken)
                ?? throw new ValidationAppException("payerId", "Choose an active payer.");
        }

        Policy? policy = null;
        if (request.PolicyId is { } policyId)
        {
            policy = await policyStore.FindAsync(policyId, tracking: true, cancellationToken: cancellationToken)
                ?? throw new ValidationAppException("policyId", "Choose an existing policy.");
        }

        var policyApplies = payer is not null &&
                            policy is not null &&
                            policy.PayerId == payer.Id &&
                            (customer is null || policy.CustomerId == customer.Id);

        var medicineIds = request.Lines.Select(line => line.MedicineId).Distinct().ToArray();
        var medicines = (await medicineStore.ListByIdsAsync(medicineIds, cancellationToken: cancellationToken))
            .ToDictionary(item => item.Id);
        if (medicines.Count != medicineIds.Length)
        {
            throw new ValidationAppException("lines", "One or more medicines no longer exist.");
        }

        var desired = new Dictionary<Guid, int>();
        foreach (var line in request.Lines)
        {
            var quantity = InventoryQuantity.ToBase(medicines[line.MedicineId], line.Quantity, line.QuantityUnit);
            var totalQuantity = (long)desired.GetValueOrDefault(line.MedicineId) + quantity;
            if (totalQuantity > int.MaxValue)
            {
                throw new ValidationAppException("lines", "The combined quantity exceeds the stock limit.");
            }
            desired[line.MedicineId] = (int)totalQuantity;
        }

        if (medicines.Values.Any(medicine => !string.IsNullOrWhiteSpace(medicine.ControlledSchedule)))
        {
            throw new BusinessRuleAppException("Controlled medicines must be sold through a verified prescription.");
        }

        var prescriptionOnly = medicines.Values
            .Where(medicine => string.Equals(medicine.Schedule, DrugSchedules.Prescription, StringComparison.OrdinalIgnoreCase))
            .Select(medicine => medicine.Generic)
            .ToList();
        if (prescriptionOnly.Count > 0)
        {
            throw new BusinessRuleAppException(
                $"Prescription-only medicines must be dispensed against a verified prescription: {string.Join(", ", prescriptionOnly)}.");
        }

        var batches = await batchStore.ListAvailableAsync(
            branchId,
            desired.Keys.ToList(),
            clock.Today,
            cancellationToken);

        var settings = await settingsStore.FindAsync(cancellationToken: cancellationToken);

        var invoice = new Invoice
        {
            Number = await numbers.NextAsync(DocumentDefaults.Invoice, cancellationToken),
            BranchId = branchId,
            CustomerId = customer?.Id,
            CustomerName = customer?.Name ?? walkInName,
            PayerId = payer?.Id,
            PolicyId = policyApplies ? policy!.Id : null,
            TaxRate = settings?.VatRate ?? AppDefaults.VatRate,
            OnAccount = customer is not null && request.OnAccount,
            IssuedAt = issuedAt,
            DueAt = issuedAt.AddDays(customer?.TermsDays ?? 0),
            Note = request.Note?.Trim() ?? string.Empty
        };

        invoice.AllocateFromStock(
            desired.Select(x => (medicines[x.Key], x.Value)).ToList(),
            batches);

        if (request.Discount != 0m)
        {
            if (!currentUser.HasPermission(SystemPermissions.ApplyBillingDiscount))
            {
                throw new ForbiddenAppException("You do not have permission to apply invoice discounts.");
            }
            invoice.ApplyDiscount(request.Discount, request.DiscountReason ?? string.Empty);
            audit.Write("Invoice discount applied", "Invoice", invoice.Id.ToString(),
                $"Discount {invoice.Discount:0.00}: {invoice.DiscountReason}",
                AuditCategories.Pricing, AuditSeverities.Warning, invoice.Number);
        }

        var total = MoneyMath.Round(invoice.Subtotal + invoice.Tax);
        var copay = policyApplies && policy is not null
            ? policy.Copay
            : payer?.DefaultCopay ?? 0m;
        invoice.ApplyCoverage(payer is null ? null : copay, settings?.Rounding ?? AppDefaults.Rounding);

        if (policyApplies && policy is not null)
        {
            if (policy.RemainingLimit is { } remaining && invoice.Coverage > remaining)
            {
                var requested = invoice.Coverage;
                invoice.CapCoverage(remaining, settings?.Rounding ?? AppDefaults.Rounding);
                audit.Write("Policy limit reached", "Policy", policy.Id.ToString(),
                    $"Coverage on {invoice.Number} capped at {invoice.Coverage} (requested {requested}); " +
                    $"{policy.AnnualLimit} annual limit, {policy.UsedAmount} already used.",
                    AuditCategories.Finance, AuditSeverities.Warning, policy.Number);
            }

            policy.Consume(invoice.Coverage);
        }

        if (invoice.OnAccount && customer is not null)
        {
            customer.ChargeOnAccount(invoice.PatientDue);
        }

        invoiceStore.Add(invoice);

        Claim? claim = null;
        if (payer is not null && invoice.Coverage > 0)
        {
            claim = new Claim
            {
                Number = await numbers.NextAsync(DocumentDefaults.Claim, cancellationToken),
                InvoiceId = invoice.Id,
                PayerId = payer.Id,
                PolicyId = invoice.PolicyId,
                CustomerId = customer?.Id,
                Claimed = invoice.Coverage,
                Approved = 0m,
                Status = ClaimStatuses.Draft,
                Note = policyApplies
                    ? string.Empty
                    : "No verified policy on file — coverage uses the payer default copay."
            };

            claimStore.Add(claim);
        }

        audit.Write("Invoice issued", "Invoice", invoice.Id.ToString(),
            $"{invoice.CustomerName} invoiced {invoice.Lines.Count} line(s) for {total}" +
            (invoice.Coverage > 0 ? $", {invoice.Coverage} claimed from insurance" : string.Empty) +
            (invoice.OnAccount ? ", charged to the customer account" : string.Empty) + ".",
            AuditCategories.Finance, AuditSeverities.Info, invoice.Number);

        await unitOfWork.SaveChangesAsync(cancellationToken);

        if (claim is not null)
        {
            audit.Write("Insurance claim created", "Claim", claim.Id.ToString(),
                $"{claim.Number} drafted for {claim.Claimed} against {invoice.Number}.",
                AuditCategories.Finance, AuditSeverities.Info, claim.Number);
            await unitOfWork.SaveChangesAsync(cancellationToken);
        }

        return await GetInvoiceAsync(invoice.Id, cancellationToken);
    }

    public async Task<InvoiceDto> VoidInvoiceAsync(
        Guid id,
        VoidInvoiceRequest request,
        CancellationToken cancellationToken)
    {
        var invoice = await invoiceStore.FindForVoidAsync(id, cancellationToken)
            ?? throw new AppNotFoundException("The invoice was not found.");

        EnsureInvoiceVisible(invoice);
        invoice.Void(clock.UtcNow, request.Reason);

        var batchIds = invoice.StockAllocations
            .Where(x => !x.Restored)
            .Select(x => x.BatchId)
            .Distinct()
            .ToList();
        var batches = (await batchStore.ListByIdsAsync(
                batchIds,
                tracking: true,
                cancellationToken: cancellationToken))
            .ToDictionary(x => x.Id);

        invoice.RestoreAllocatedStock(batches);

        var draftClaims = invoice.Claims
            .Where(claim => string.Equals(claim.Status, ClaimStatuses.Draft, StringComparison.OrdinalIgnoreCase))
            .ToList();
        claimStore.RemoveRange(draftClaims);

        if (invoice.PolicyId is { } voidedPolicyId && invoice.Coverage > 0)
        {
            var policy = await policyStore.FindAsync(voidedPolicyId, tracking: true, cancellationToken: cancellationToken);
            policy?.Release(invoice.Coverage);
        }

        if (invoice.OnAccount && invoice.CustomerId is { } customerId)
        {
            var customer = await accountStore.FindAsync(
                customerId,
                includeArchived: true,
                tracking: true,
                cancellationToken: cancellationToken);

            if (customer is not null)
            {
                customer.ReverseCharge(invoice.OutstandingBalance);
            }
        }

        audit.Write("Invoice voided", "Invoice", invoice.Id.ToString(),
            $"{invoice.CustomerName} invoice voided" +
            (invoice.VoidReason.Length > 0 ? $" — {invoice.VoidReason}" : string.Empty) +
            $". {invoice.StockAllocations.Count} stock allocation(s) returned, {draftClaims.Count} draft claim(s) cleared.",
            AuditCategories.Finance, AuditSeverities.Warning, invoice.Number);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return await GetInvoiceAsync(invoice.Id, cancellationToken);
    }

    public async Task<PagedResult<PaymentDto>> ListPaymentsAsync(
        PageRequest page,
        Guid? branchId,
        Guid? invoiceId,
        Guid? accountId,
        CancellationToken cancellationToken)
    {
        var scope = ServiceHelpers.BranchFilter(currentUser, branchId);

        var (payments, total) = await paymentStore.ListAsync(
            scope,
            invoiceId,
            accountId,
            (page.NormalizedPage - 1) * page.NormalizedPageSize,
            page.NormalizedPageSize,
            cancellationToken);

        var users = await UserNamesAsync(
            payments.Select(x => (Guid?)x.ReceivedByUserId),
            cancellationToken);

        return PagedResult<PaymentDto>.From(
            payments
                .Select(payment => MapPayment(
                    payment,
                    users.GetValueOrDefault(payment.ReceivedByUserId)))
                .ToList(),
            page.NormalizedPage,
            page.NormalizedPageSize,
            total);
    }

    public async Task<PaymentDto> RecordInvoicePaymentAsync(
        Guid invoiceId,
        RecordPaymentRequest request,
        CancellationToken cancellationToken)
    {
        var invoice = await invoiceStore.FindAsync(
                invoiceId,
                tracking: true,
                cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("The invoice was not found.");

        EnsureInvoiceVisible(invoice);
        var amount = invoice.RecordPatientPayment(request.Amount);

        var method = NormalizePaymentMethod(request.Method);
        var payment = new Payment
        {
            Number = await numbers.NextAsync(DocumentDefaults.Receipt, cancellationToken),
            BranchId = invoice.BranchId,
            InvoiceId = invoice.Id,
            PayerName = invoice.CustomerName,
            Amount = amount,
            Method = method,
            ReceivedAt = clock.UtcNow,
            ReceivedByUserId = currentUser.RequireUserId(),
            Note = request.Note?.Trim() ?? string.Empty
        };

        payment.Allocations.Add(new PaymentAllocation
        {
            InvoiceId = invoice.Id,
            Amount = amount
        });

        paymentStore.Add(payment);

        audit.Write("Invoice payment received", "Payment", payment.Id.ToString(),
            $"{method} of {amount} received against {invoice.Number} from {invoice.CustomerName}.",
            AuditCategories.Finance, AuditSeverities.Info, payment.Number);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return await LoadPaymentAsync(payment.Id, cancellationToken);
    }

    public async Task<PaymentDto> RefundPaymentAsync(
        Guid paymentId,
        RefundPaymentRequest request,
        CancellationToken cancellationToken)
    {
        var original = await paymentStore.FindForRefundAsync(paymentId, cancellationToken)
            ?? throw new AppNotFoundException("The payment was not found.");

        if (original.IsRefund)
        {
            throw new BusinessRuleAppException("A refund cannot itself be refunded.");
        }

        if (original.RefundedAt is not null)
        {
            throw new BusinessRuleAppException($"Receipt {original.Number} has already been refunded.");
        }

        if (original.Invoice is not { } invoice || original.AccountId is not null || original.ClaimId is not null)
        {
            throw new BusinessRuleAppException(
                "Only receipts taken directly against an invoice can be refunded here.");
        }

        EnsureInvoiceVisible(invoice);
        var amount = invoice.RecordPatientRefund(original.Amount);
        var reason = request.Reason.Trim();
        var now = clock.UtcNow;

        original.RefundedAt = now;
        original.RefundReason = reason;

        var refund = new Payment
        {
            Number = await numbers.NextAsync(DocumentDefaults.Receipt, cancellationToken),
            BranchId = invoice.BranchId,
            InvoiceId = invoice.Id,
            PayerName = original.PayerName,
            Amount = -amount,
            Method = original.Method,
            ReceivedAt = now,
            ReceivedByUserId = currentUser.RequireUserId(),
            Note = $"Refund of {original.Number} — {reason}",
            RefundOfPaymentId = original.Id,
            RefundReason = reason
        };
        refund.Allocations.Add(new PaymentAllocation
        {
            InvoiceId = invoice.Id,
            Amount = -amount
        });
        paymentStore.Add(refund);

        audit.Write("Payment refunded", "Payment", original.Id.ToString(),
            $"{original.Method} receipt {original.Number} of {amount} refunded on {invoice.Number} — {reason}.",
            AuditCategories.Finance, AuditSeverities.Warning, refund.Number);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return await LoadPaymentAsync(refund.Id, cancellationToken);
    }

    public async Task<IReadOnlyList<InvoiceReturnDto>> ListInvoiceReturnsAsync(
        Guid invoiceId,
        CancellationToken cancellationToken)
    {
        var invoice = await invoiceStore.FindAsync(invoiceId, cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("The invoice was not found.");
        EnsureInvoiceVisible(invoice);

        return (await invoiceStore.ListReturnsAsync(invoiceId, cancellationToken))
            .Select(MapInvoiceReturn)
            .ToList();
    }

    public async Task<InvoiceReturnDto> CreateInvoiceReturnAsync(
        Guid invoiceId,
        CreateInvoiceReturnRequest request,
        CancellationToken cancellationToken)
    {
        var invoice = await invoiceStore.FindForReturnAsync(invoiceId, cancellationToken)
            ?? throw new AppNotFoundException("The invoice was not found.");
        EnsureInvoiceVisible(invoice);

        var batch = (await batchStore.ListByIdsAsync(
                [request.BatchId],
                tracking: true,
                cancellationToken: cancellationToken))
            .FirstOrDefault()
            ?? throw new ValidationAppException("batchId", "Choose a batch sold on this invoice.");
        var medicine = await medicineStore.FindAsync(
                request.MedicineId,
                includeArchived: true,
                cancellationToken: cancellationToken)
            ?? throw new ValidationAppException("medicineId", "The medicine was not found.");

        var disposition = ReturnDispositions.All.First(value =>
            string.Equals(value, request.Disposition, StringComparison.OrdinalIgnoreCase));
        if (disposition == ReturnDispositions.Restock && batch.Expiry < clock.Today)
        {
            throw new BusinessRuleAppException("Expired stock cannot be restocked. Choose Quarantine or Destroy.");
        }

        var (net, tax, refund) = invoice.RecordReturn(request.MedicineId, request.BatchId, request.Quantity);

        if (disposition == ReturnDispositions.Restock)
        {
            batch.QuantityOnHand += request.Quantity;
        }
        else if (disposition == ReturnDispositions.Quarantine)
        {
            batch.Quarantined = true;
        }

        // Pay the money back the way it came in: the most recent receipt on the invoice sets the method.
        var (receipts, _) = await paymentStore.ListAsync(null, invoice.Id, null, 0, 50, cancellationToken);
        var method = receipts.FirstOrDefault(x => x.Amount > 0)?.Method ?? PaymentMethods.Cash;
        var now = clock.UtcNow;
        var userId = currentUser.RequireUserId();
        var number = await numbers.NextAsync(DocumentDefaults.InvoiceReturn, cancellationToken);

        Payment? refundPayment = null;
        if (refund > 0)
        {
            refundPayment = new Payment
            {
                Number = await numbers.NextAsync(DocumentDefaults.Receipt, cancellationToken),
                BranchId = invoice.BranchId,
                InvoiceId = invoice.Id,
                PayerName = invoice.CustomerName,
                Amount = -refund,
                Method = method,
                ReceivedAt = now,
                ReceivedByUserId = userId,
                Note = $"Refund for return {number}",
                RefundReason = request.Reason
            };
            refundPayment.Allocations.Add(new PaymentAllocation { InvoiceId = invoice.Id, Amount = -refund });
            paymentStore.Add(refundPayment);
        }

        var invoiceReturn = new InvoiceReturn
        {
            Number = number,
            InvoiceId = invoice.Id,
            BranchId = invoice.BranchId,
            MedicineId = medicine.Id,
            BatchId = batch.Id,
            BatchNo = batch.BatchNo,
            Quantity = request.Quantity,
            NetAmount = net,
            Tax = tax,
            Refund = refund,
            Reason = DispenseReturnReasons.All.First(value =>
                string.Equals(value, request.Reason, StringComparison.OrdinalIgnoreCase)),
            Disposition = disposition,
            RefundPayment = refundPayment,
            LoggedAt = now,
            LoggedByUserId = userId,
            Note = request.Note?.Trim() ?? string.Empty
        };
        invoiceStore.AddReturn(invoiceReturn);

        audit.Write("Sale return recorded", "Invoice", invoice.Id.ToString(),
            $"{request.Quantity} × {medicine.Generic} (batch {batch.BatchNo}) returned on {invoice.Number} — " +
            $"{invoiceReturn.Reason}, {disposition.ToLowerInvariant()}. {method} refund of {refund}.",
            AuditCategories.Finance, AuditSeverities.Warning, number);

        await unitOfWork.SaveChangesAsync(cancellationToken);

        invoiceReturn.Medicine = medicine;
        return MapInvoiceReturn(invoiceReturn);
    }

    private static InvoiceReturnDto MapInvoiceReturn(InvoiceReturn item) => new()
    {
        Id = item.Id,
        Number = item.Number,
        InvoiceId = item.InvoiceId,
        MedicineId = item.MedicineId,
        MedicineName = item.Medicine is null ? string.Empty : $"{item.Medicine.Generic} {item.Medicine.Strength}".Trim(),
        BatchId = item.BatchId,
        BatchNo = item.BatchNo,
        Quantity = item.Quantity,
        NetAmount = item.NetAmount,
        Tax = item.Tax,
        Refund = item.Refund,
        Reason = item.Reason,
        Disposition = item.Disposition,
        RefundPaymentNumber = item.RefundPayment?.Number,
        RefundMethod = item.RefundPayment?.Method ?? string.Empty,
        LoggedAt = item.LoggedAt,
        Note = item.Note
    };

    public async Task<PaymentDto> RecordAccountPaymentAsync(
        Guid accountId,
        RecordPaymentRequest request,
        CancellationToken cancellationToken)
    {
        var account = await accountStore.FindAsync(
                accountId,
                tracking: true,
                cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("The customer account was not found.");

        var amount = MoneyMath.Round(request.Amount);
        if (amount <= 0)
        {
            throw new ValidationAppException("amount", "The amount must be greater than zero.");
        }

        if (amount > account.Balance)
        {
            throw new ValidationAppException(
                "amount",
                $"The outstanding balance on this account is {account.Balance}.");
        }

        var method = NormalizePaymentMethod(request.Method);
        var openInvoices = await invoiceStore.ListOpenForAccountAsync(account.Id, cancellationToken);

        var payment = new Payment
        {
            Number = await numbers.NextAsync(DocumentDefaults.Receipt, cancellationToken),
            BranchId = currentUser.BranchId
                       ?? openInvoices.FirstOrDefault()?.BranchId
                       ?? throw new ForbiddenAppException(
                           "Your account has no branch assigned, so payments cannot be recorded."),
            AccountId = account.Id,
            PayerName = account.Name,
            Amount = amount,
            Method = method,
            ReceivedAt = clock.UtcNow,
            ReceivedByUserId = currentUser.RequireUserId(),
            Note = request.Note?.Trim() ?? string.Empty
        };

        var unapplied = amount;
        foreach (var invoice in openInvoices)
        {
            if (unapplied <= 0)
            {
                break;
            }

            var applied = invoice.ApplyAccountAllocation(unapplied);
            if (applied <= 0)
            {
                continue;
            }

            payment.Allocations.Add(new PaymentAllocation
            {
                InvoiceId = invoice.Id,
                Amount = applied
            });
            unapplied = MoneyMath.Round(unapplied - applied);
        }

        paymentStore.Add(payment);

        account.ApplyAccountPayment(amount, unapplied);

        audit.Write("Account payment received", "Payment", payment.Id.ToString(),
            $"{method} of {amount} received from {account.Name}, applied to {payment.Allocations.Count} invoice(s).",
            AuditCategories.Finance, AuditSeverities.Info, payment.Number);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return await LoadPaymentAsync(payment.Id, cancellationToken);
    }

    public async Task<PagedResult<CustomerAccountDto>> ListAccountsAsync(
        PageRequest page,
        string? search,
        CancellationToken cancellationToken)
    {
        var (accounts, total) = await accountStore.ListAsync(
            search,
            (page.NormalizedPage - 1) * page.NormalizedPageSize,
            page.NormalizedPageSize,
            cancellationToken);

        return PagedResult<CustomerAccountDto>.From(
            accounts.Select(MapAccount).ToList(),
            page.NormalizedPage,
            page.NormalizedPageSize,
            total);
    }

    public async Task<CustomerAccountDto> GetAccountAsync(Guid id, CancellationToken cancellationToken)
    {
        var account = await accountStore.FindAsync(id, cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("The customer account was not found.");

        return MapAccount(account);
    }

    public async Task<CustomerAccountDto> CreateAccountAsync(
        CustomerAccountRequest request,
        CancellationToken cancellationToken)
    {
        ValidateAccount(request);

        if (request.PatientId is { } patientId)
        {
            var patient = await patientStore.FindAsync(patientId, cancellationToken: cancellationToken);
            if (patient is null)
            {
                throw new ValidationAppException("patientId", "Choose a registered patient.");
            }
        }

        var account = new CustomerAccount
        {
            Code = await numbers.NextAsync(DocumentDefaults.Account, cancellationToken)
        };

        Apply(account, request);
        account.OpenedAt = clock.Today;

        accountStore.Add(account);
        audit.Write("Customer account opened", "CustomerAccount", account.Id.ToString(),
            $"{account.Type} account with {account.CreditLimit} credit at {account.TermsDays}-day terms.",
            AuditCategories.Finance, AuditSeverities.Info, account.Code);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return MapAccount(account);
    }

    public async Task<CustomerAccountDto> UpdateAccountAsync(
        Guid id,
        CustomerAccountRequest request,
        CancellationToken cancellationToken)
    {
        ValidateAccount(request);

        var account = await accountStore.FindAsync(
                id,
                tracking: true,
                cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("The customer account was not found.");

        Apply(account, request);

        audit.Write("Customer account updated", "CustomerAccount", account.Id.ToString(),
            $"{account.Name} details were updated.",
            AuditCategories.Finance, AuditSeverities.Info, account.Code);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return MapAccount(account);
    }

    public async Task<CustomerAccountDto> ArchiveAccountAsync(Guid id, CancellationToken cancellationToken)
    {
        var account = await accountStore.FindAsync(id, tracking: true, cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("The customer account was not found.");

        if (account.Balance != 0m)
        {
            throw new BusinessRuleAppException(
                $"Settle the outstanding balance of {account.Balance:0.00} before archiving this account.");
        }

        account.IsArchived = true;
        audit.Write("Customer account archived", "CustomerAccount", account.Id.ToString(),
            $"{account.Name} was archived.",
            AuditCategories.Finance, AuditSeverities.Warning, account.Code);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return MapAccount(account);
    }

    public async Task<IReadOnlyList<ChronicMedicationDto>> ListChronicAsync(
        Guid accountId,
        CancellationToken cancellationToken)
    {
        var accountExists = await accountStore.ExistsAsync(
            accountId,
            includeArchived: true,
            cancellationToken);
        if (!accountExists)
        {
            throw new AppNotFoundException("The customer account was not found.");
        }

        var medications = await chronicStore.ListForAccountAsync(accountId, cancellationToken);
        return medications.Select(MapChronic).ToList();
    }

    public async Task<ChronicMedicationDto> CreateChronicAsync(
        Guid accountId,
        ChronicMedicationRequest request,
        CancellationToken cancellationToken)
    {
        var accountExists = await accountStore.ExistsAsync(accountId, cancellationToken: cancellationToken);
        if (!accountExists)
        {
            throw new AppNotFoundException("The customer account was not found.");
        }

        if (request.RefillEveryDays < 7)
        {
            throw new ValidationAppException(
                "refillEveryDays",
                "The refill interval must be at least 7 days.");
        }

        var medicine = await medicineStore.FindAsync(request.MedicineId, cancellationToken: cancellationToken)
            ?? throw new ValidationAppException("medicineId", "Choose an existing medicine.");

        var medication = new ChronicMedication
        {
            AccountId = accountId,
            MedicineId = medicine.Id,
            Dose = request.Dose.Trim(),
            RefillEveryDays = request.RefillEveryDays,
            NextRefill = request.NextRefill,
            LastRefilledAt = clock.Today,
            Note = request.Note?.Trim() ?? string.Empty
        };

        chronicStore.Add(medication);
        audit.Write("Chronic medication enrolled", "ChronicMedication", medication.Id.ToString(),
            $"{medicine.Generic} {medicine.Strength} — {medication.Dose}, refill every {medication.RefillEveryDays} days from {medication.NextRefill}.",
            AuditCategories.Finance, AuditSeverities.Info);

        await unitOfWork.SaveChangesAsync(cancellationToken);

        var saved = await chronicStore.FindAsync(
                medication.Id,
                withDetails: true,
                cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("The chronic medication was not found.");

        return MapChronic(saved);
    }

    public async Task<ChronicMedicationDto> MarkRefilledAsync(Guid id, CancellationToken cancellationToken)
    {
        var medication = await chronicStore.FindAsync(
                id,
                withDetails: true,
                tracking: true,
                cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("The chronic medication was not found.");

        medication.LastRefilledAt = clock.Today;
        medication.NextRefill = clock.Today.AddDays(medication.RefillEveryDays);

        audit.Write("Chronic refill recorded", "ChronicMedication", medication.Id.ToString(),
            $"{medication.Medicine?.Generic ?? "Medicine"} refilled for {medication.Account?.Name ?? "customer"} — next refill {medication.NextRefill}.",
            AuditCategories.Finance, AuditSeverities.Info);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return MapChronic(medication);
    }

    public async Task<BillingKpiDto> GetKpisAsync(Guid? branchId, CancellationToken cancellationToken)
    {
        var scope = ServiceHelpers.BranchFilter(currentUser, branchId);
        var today = clock.Today;
        var weekStart = today.AddDays(-6);
        var weekStartAt = new DateTimeOffset(weekStart.ToDateTime(TimeOnly.MinValue), TimeSpan.Zero);
        var refillHorizon = today.AddDays(7);

        var inputs = await billing.KpiInputsAsync(
            scope,
            weekStart,
            weekStartAt,
            refillHorizon,
            cancellationToken);

        var overdue = inputs.NonAccountInvoices.Count(x => x.DueAt < today && x.Paid < x.PatientDue);

        return new BillingKpiDto
        {
            WeekBilled = MoneyMath.Round(inputs.WeekInvoiceSubtotals.Sum()),
            WeekCollected = MoneyMath.Round(inputs.WeekPaymentAmounts.Sum()),
            CustomerOutstanding = MoneyMath.Round(
                inputs.NonAccountInvoices.Sum(x => Math.Max(x.PatientDue - x.Paid, 0m)) +
                inputs.Accounts.Sum(x => x.Balance)),
            OverdueInvoices = overdue,
            OpenClaims = inputs.OpenClaimCount,
            InsuranceReceivable = MoneyMath.Round(
                inputs.ReceivableClaims.Sum(x => x.Approved > 0 ? x.Approved : x.Claimed)),
            CreditExposure = MoneyMath.Round(inputs.Accounts.Sum(x => x.Balance)),
            AccountsNearLimit = inputs.Accounts.Count(x =>
                CreditState(x.Balance, x.CreditLimit) != "ok"),
            RefillsDue = inputs.RefillsDue
        };
    }

    private async Task<Claim> LoadClaimAsync(Guid id, CancellationToken cancellationToken)
    {
        var claim = await claimStore.FindAsync(id, tracking: true, cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("The claim was not found.");

        if (!currentUser.IsInRole(SystemRoles.SuperAdmin) &&
            currentUser.BranchId != claim.Invoice.BranchId)
        {
            throw new ForbiddenAppException("This claim belongs to another branch.");
        }

        return claim;
    }

    private async Task<PaymentDto> LoadPaymentAsync(Guid id, CancellationToken cancellationToken)
    {
        var payment = await paymentStore.FindWithDetailsAsync(id, cancellationToken)
            ?? throw new AppNotFoundException("The payment was not found.");

        var users = await UserNamesAsync([payment.ReceivedByUserId], cancellationToken);
        return MapPayment(payment, users.GetValueOrDefault(payment.ReceivedByUserId));
    }

    private static void Apply(Payer payer, PayerRequest request)
    {
        payer.Name = request.Name.Trim();
        payer.Type = request.Type.Trim();
        payer.ContactPerson = request.ContactPerson.Trim();
        payer.Phone = request.Phone.Trim();
        payer.Email = request.Email?.Trim() ?? string.Empty;
        payer.DefaultCopay = Math.Clamp(request.DefaultCopay, 0m, 100m);
        payer.SettlementDays = Math.Max(request.SettlementDays, 0);
        payer.Notes = request.Notes?.Trim() ?? string.Empty;
    }

    private static void Apply(CustomerAccount account, CustomerAccountRequest request)
    {
        account.Type = request.Type.Trim().Equals("Corporate", StringComparison.OrdinalIgnoreCase)
            ? "Corporate"
            : "Regular patient";
        account.Name = request.Name.Trim();
        account.Contact = request.Contact?.Trim() is { Length: > 0 } contact
            ? contact
            : account.Name;
        account.Phone = request.Phone.Trim();
        account.CreditLimit = Math.Max(request.CreditLimit, 0m);
        account.TermsDays = Math.Max(request.TermsDays, 0);
        account.PatientId = request.PatientId;
        account.Notes = request.Notes?.Trim() ?? string.Empty;
    }

    private static void ValidateAccount(CustomerAccountRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Name))
        {
            throw new ValidationAppException("name", "The account name is required.");
        }

        if (string.IsNullOrWhiteSpace(request.Phone))
        {
            throw new ValidationAppException("phone", "The phone number is required.");
        }

        if (!string.Equals(request.Type, "Corporate", StringComparison.OrdinalIgnoreCase) &&
            !string.Equals(request.Type, "Regular patient", StringComparison.OrdinalIgnoreCase))
        {
            throw new ValidationAppException("type", "Choose Corporate or Regular patient.");
        }
    }

    private static string NormalizePaymentMethod(string? method)
    {
        if (!PaymentMethods.IsValid(method))
        {
            throw new ValidationAppException("method", "Choose a supported payment method.");
        }

        return PaymentMethods.All.First(value =>
            string.Equals(value, method, StringComparison.OrdinalIgnoreCase));
    }

    private void EnsureInvoiceVisible(Invoice invoice)
    {
        if (!currentUser.IsInRole(SystemRoles.SuperAdmin) &&
            currentUser.BranchId != invoice.BranchId)
        {
            throw new ForbiddenAppException("This invoice belongs to another branch.");
        }
    }

    private async Task<IReadOnlyDictionary<Guid, string>> BranchNamesAsync(
        IEnumerable<Guid> branchIds,
        CancellationToken cancellationToken)
    {
        var ids = branchIds.Distinct().ToList();
        if (ids.Count == 0)
        {
            return new Dictionary<Guid, string>();
        }

        return await branchLookup.NamesAsync(ids, cancellationToken);
    }

    private async Task<IReadOnlyDictionary<Guid, string>> UserNamesAsync(
        IEnumerable<Guid?> userIds,
        CancellationToken cancellationToken)
    {
        var ids = userIds
            .Where(x => x is not null)
            .Select(x => x!.Value)
            .Distinct()
            .ToList();
        if (ids.Count == 0)
        {
            return new Dictionary<Guid, string>();
        }

        return await staff.NamesAsync(ids, cancellationToken);
    }

    private static PayerDto MapPayer(Payer payer) => new()
    {
        Id = payer.Id,
        Code = payer.Code,
        Name = payer.Name,
        Type = payer.Type,
        ContactPerson = payer.ContactPerson,
        Phone = payer.Phone,
        Email = payer.Email,
        DefaultCopay = payer.DefaultCopay,
        SettlementDays = payer.SettlementDays,
        Notes = payer.Notes
    };

    private static PolicyDto MapPolicy(Policy policy, DateOnly today)
    {
        var expired = policy.ValidUntil < today;
        return new PolicyDto
        {
            Id = policy.Id,
            Number = policy.Number,
            PayerId = policy.PayerId,
            PayerName = policy.Payer?.Name ?? string.Empty,
            CustomerId = policy.CustomerId,
            CustomerName = policy.Customer?.Name ?? string.Empty,
            MemberId = policy.MemberId,
            Plan = policy.Plan,
            Copay = policy.Copay,
            AnnualLimit = policy.AnnualLimit,
            UsedAmount = policy.UsedAmount,
            UsagePercent = policy.AnnualLimit > 0
                ? (int)Math.Min(
                    Math.Round(policy.UsedAmount / policy.AnnualLimit * 100m),
                    100m)
                : 0,
            ValidUntil = policy.ValidUntil,
            Status = expired ? "Expired" : policy.Status,
            VerifiedAt = policy.VerifiedAt,
            Note = policy.Note
        };
    }

    private static ClaimDto MapClaim(Claim claim) => new()
    {
        Id = claim.Id,
        Number = claim.Number,
        InvoiceId = claim.InvoiceId,
        InvoiceNumber = claim.Invoice?.Number ?? string.Empty,
        PayerId = claim.PayerId,
        PayerName = claim.Payer?.Name ?? string.Empty,
        PolicyId = claim.PolicyId,
        CustomerId = claim.CustomerId,
        CustomerName = claim.Customer?.Name ?? claim.Invoice?.CustomerName ?? string.Empty,
        BranchId = claim.Invoice?.BranchId ?? Guid.Empty,
        Claimed = claim.Claimed,
        Approved = claim.Approved,
        Due = claim.Due,
        Status = claim.Status,
        CreatedAt = claim.CreatedAt,
        SubmittedAt = claim.SubmittedAt,
        SettledAt = claim.SettledAt,
        Note = claim.Note
    };

    private static InvoiceDto MapInvoice(
        Invoice invoice,
        IReadOnlyDictionary<Guid, string> branches,
        DateOnly today)
    {
        var balance = Math.Max(MoneyMath.Round(invoice.PatientDue - invoice.Paid), 0m);

        return new InvoiceDto
        {
            Id = invoice.Id,
            Number = invoice.Number,
            BranchId = invoice.BranchId,
            BranchName = branches.GetValueOrDefault(invoice.BranchId) ?? string.Empty,
            CustomerId = invoice.CustomerId,
            CustomerName = invoice.CustomerName,
            PayerId = invoice.PayerId,
            PayerName = invoice.Payer?.Name ?? string.Empty,
            PolicyId = invoice.PolicyId,
            DispenseId = invoice.DispenseId,
            Discount = invoice.Discount,
            DiscountReason = invoice.DiscountReason,
            Subtotal = invoice.Subtotal,
            TaxRate = invoice.TaxRate,
            Tax = invoice.Tax,
            Coverage = invoice.Coverage,
            PatientDue = invoice.PatientDue,
            Paid = invoice.Paid,
            Balance = balance,
            Status = InvoiceStatus(invoice, today),
            OnAccount = invoice.OnAccount,
            IssuedAt = invoice.IssuedAt,
            DueAt = invoice.DueAt,
            Note = invoice.Note,
            VoidedAt = invoice.VoidedAt,
            VoidReason = invoice.VoidReason,
            Lines = invoice.Lines
                .Select(line => new InvoiceLineDto
                {
                    MedicineId = line.MedicineId,
                    MedicineName = line.Medicine?.Generic ?? string.Empty,
                    Strength = line.Medicine?.Strength ?? string.Empty,
                    Quantity = line.Quantity,
                    UnitPrice = line.UnitPrice,
                    LineTotal = line.LineTotal
                })
                .ToList(),
            StockAllocations = invoice.StockAllocations
                .Select(allocation => new StockAllocationDto
                {
                    BatchId = allocation.BatchId,
                    BatchNo = allocation.Batch?.BatchNo ?? string.Empty,
                    MedicineId = allocation.MedicineId,
                    Quantity = allocation.Quantity,
                    ReturnedQuantity = allocation.ReturnedQuantity,
                    Restored = allocation.Restored
                })
                .ToList()
        };
    }

    private static string InvoiceStatus(Invoice invoice, DateOnly today)
    {
        if (invoice.VoidedAt is not null)
        {
            return "Void";
        }

        if (invoice.PatientDue == 0m)
        {
            return "Covered";
        }

        if (invoice.Paid >= invoice.PatientDue)
        {
            return "Paid";
        }

        if (invoice.DueAt < today)
        {
            return "Overdue";
        }

        if (invoice.OnAccount)
        {
            return invoice.Paid > 0m ? "Part paid" : "On account";
        }

        return invoice.Paid > 0m ? "Part paid" : "Outstanding";
    }

    private static PaymentDto MapPayment(Payment payment, string? receivedByName) => new()
    {
        Id = payment.Id,
        Number = payment.Number,
        BranchId = payment.BranchId,
        InvoiceId = payment.InvoiceId,
        InvoiceNumber = payment.Invoice?.Number,
        AccountId = payment.AccountId,
        AccountName = payment.Account?.Name,
        ClaimId = payment.ClaimId,
        ClaimNumber = payment.Claim?.Number,
        PayerName = payment.PayerName,
        Amount = payment.Amount,
        Method = payment.Method,
        ReceivedAt = payment.ReceivedAt,
        ReceivedByName = receivedByName ?? string.Empty,
        Note = payment.Note,
        RefundOfPaymentId = payment.RefundOfPaymentId,
        RefundedAt = payment.RefundedAt,
        RefundReason = payment.RefundReason,
        Allocations = payment.Allocations
            .Select(allocation => new PaymentAllocationDto
            {
                InvoiceId = allocation.InvoiceId,
                InvoiceNumber = allocation.Invoice?.Number ?? string.Empty,
                Amount = allocation.Amount
            })
            .ToList()
    };

    private static CustomerAccountDto MapAccount(CustomerAccount account) => new()
    {
        Id = account.Id,
        Code = account.Code,
        Type = account.Type,
        Name = account.Name,
        Contact = account.Contact,
        Phone = account.Phone,
        CreditLimit = account.CreditLimit,
        Balance = account.Balance,
        OpeningBalance = account.OpeningBalance,
        AvailableCredit = Math.Max(account.CreditLimit - account.Balance, 0m),
        CreditState = CreditState(account.Balance, account.CreditLimit),
        TermsDays = account.TermsDays,
        PatientId = account.PatientId,
        Notes = account.Notes,
        OpenedAt = account.OpenedAt
    };

    private static string CreditState(decimal balance, decimal creditLimit)
    {
        if (creditLimit <= 0m)
        {
            return balance > 0m ? "over" : "ok";
        }

        var used = balance / creditLimit;
        return used >= 1m ? "over" : used >= 0.8m ? "near" : "ok";
    }

    private ChronicMedicationDto MapChronic(ChronicMedication medication)
    {
        var days = medication.NextRefill.DayNumber - clock.Today.DayNumber;
        return new ChronicMedicationDto
        {
            Id = medication.Id,
            AccountId = medication.AccountId,
            MedicineId = medication.MedicineId,
            MedicineName = medication.Medicine?.Generic ?? string.Empty,
            Dose = medication.Dose,
            RefillEveryDays = medication.RefillEveryDays,
            NextRefill = medication.NextRefill,
            LastRefilledAt = medication.LastRefilledAt,
            State = days <= 0 ? "overdue" : days <= 7 ? "due" : "upcoming",
            Note = medication.Note
        };
    }
}
