using FFS.Implementation.Services.Common;
using FFS.Implementation.DTOs.Platform;
using FFS.Implementation.Interfaces.Platform;
using FFS.Shared.Authentication;
using FFS.Shared.Constants;
using FFS.Shared.Time;

namespace FFS.Implementation.Services.Platform;

public sealed class SearchService(
    ISearchQuery search,
    ICurrentUserService currentUser,
    IClock clock) : ISearchService
{
    private const int MinQueryLength = 2;
    private const int MaxPerGroup = 4;

    public async Task<IReadOnlyList<SearchGroupDto>> SearchAsync(
        string query,
        CancellationToken cancellationToken)
    {
        var raw = query?.Trim() ?? string.Empty;
        if (raw.Length < MinQueryLength)
        {
            return [];
        }

        var tokens = raw
            .ToLowerInvariant()
            .Split(' ', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        if (tokens.Length == 0)
        {
            return [];
        }

        var primary = tokens.OrderByDescending(token => token.Length).First();
        var scope = ServiceHelpers.BranchFilter(currentUser, null);
        var groups = new List<SearchGroupDto>();

        if (CanAny(
                SystemPermissions.VerifyPrescriptions,
                SystemPermissions.ProcessPosSales,
                SystemPermissions.ManageDrawer,
                SystemPermissions.RecordRefunds))
        {
            Add(groups, "patients", "Patients",
                Rank(await PatientCandidatesAsync(primary, cancellationToken), tokens));
            Add(groups, "prescriptions", "Prescriptions",
                Rank(await PrescriptionCandidatesAsync(primary, scope, cancellationToken), tokens));
        }

        if (CanAny(
                SystemPermissions.AddDrugItems,
                SystemPermissions.ApproveStockAdjustments,
                SystemPermissions.AuditStockCounts,
                SystemPermissions.ReceiveGrn))
        {
            Add(groups, "medicines", "Medicines",
                Rank(await MedicineCandidatesAsync(primary, scope, cancellationToken), tokens));
        }

        if (CanAny(
                SystemPermissions.ReceiveGrn,
                SystemPermissions.RaiseSupplierOrders,
                SystemPermissions.ApproveStockAdjustments))
        {
            Add(groups, "suppliers", "Suppliers",
                Rank(await SupplierCandidatesAsync(primary, cancellationToken), tokens));
            Add(groups, "orders", "Purchase orders",
                Rank(await OrderCandidatesAsync(primary, cancellationToken), tokens));
        }

        if (Can(SystemPermissions.ViewFinancialReports))
        {
            Add(groups, "invoices", "Invoices",
                Rank(await InvoiceCandidatesAsync(primary, scope, cancellationToken), tokens));
            Add(groups, "claims", "Insurance claims",
                Rank(await ClaimCandidatesAsync(primary, scope, cancellationToken), tokens));
            Add(groups, "accounts", "Accounts",
                Rank(await AccountCandidatesAsync(primary, cancellationToken), tokens));
        }

        if (CanAny(
                SystemPermissions.AuditStockCounts,
                SystemPermissions.ApproveStockAdjustments,
                SystemPermissions.ManageStaff))
        {
            Add(groups, "transfers", "Stock transfers",
                Rank(await TransferCandidatesAsync(primary, scope, cancellationToken), tokens));
            Add(groups, "requisitions", "Requisitions",
                Rank(await RequisitionCandidatesAsync(primary, scope, cancellationToken), tokens));
        }

        return groups;
    }

    private async Task<List<Candidate>> PatientCandidatesAsync(
        string primary,
        CancellationToken cancellationToken)
    {
        var patients = await search.PatientsAsync(primary, cancellationToken);

        return patients.Select(patient => new Candidate(
            [
                patient.Name,
                patient.Code,
                patient.Phone,
                string.Join(' ', patient.Allergies),
                string.Join(' ', patient.Conditions)
            ],
            new SearchResultDto
            {
                Id = patient.Id.ToString(),
                Group = "patients",
                Title = patient.Name,
                Subtitle = $"{patient.Sex}, {patient.Age} yrs · {patient.Phone}",
                Meta = patient.Code,
                Tone = "neutral",
                Url = "/dispensing/patients",
                QueryParams = new Dictionary<string, string> { ["patient"] = patient.Id.ToString() }
            })).ToList();
    }

    private async Task<List<Candidate>> PrescriptionCandidatesAsync(
        string primary,
        Guid? scope,
        CancellationToken cancellationToken)
    {
        var prescriptions = await search.PrescriptionsAsync(primary, scope, cancellationToken);

        return prescriptions.Select(rx =>
        {
            var status = PlatformMapper.PrescriptionStatusLabel(rx.Status);
            return new Candidate(
                [
                    rx.Number,
                    rx.PatientName,
                    rx.PatientCode,
                    rx.DoctorName,
                    status,
                    rx.Note
                ],
                new SearchResultDto
                {
                    Id = rx.Id.ToString(),
                    Group = "prescriptions",
                    Title = rx.Number,
                    Subtitle = $"{rx.PatientName} · {PlatformMapper.Date(rx.IssuedAt)}",
                    Meta = status,
                    Tone = PlatformMapper.PrescriptionTone(rx.Status),
                    Url = "/dispensing/prescriptions",
                    QueryParams = new Dictionary<string, string> { ["rx"] = rx.Id.ToString() }
                });
        }).ToList();
    }

    private async Task<List<Candidate>> MedicineCandidatesAsync(
        string primary,
        Guid? scope,
        CancellationToken cancellationToken)
    {
        var medicines = await search.MedicinesAsync(primary, scope, cancellationToken);

        return medicines.Select(medicine =>
        {
            var state = PlatformMapper.StockState(medicine.OnHand, medicine.ReorderMin);

            return new Candidate(
                [
                    medicine.Brand,
                    medicine.Generic,
                    medicine.Strength,
                    medicine.Sku,
                    medicine.Barcode,
                    medicine.Category,
                    medicine.Form,
                    medicine.SupplierName
                ],
                new SearchResultDto
                {
                    Id = medicine.Id.ToString(),
                    Group = "medicines",
                    Title = Label(medicine.Brand, medicine.Strength),
                    Subtitle = $"{medicine.Generic} · {medicine.Form} · {medicine.SupplierName}",
                    Meta = $"{medicine.OnHand} on hand",
                    Tone = state switch
                    {
                        "out" => "danger",
                        "low" => "warning",
                        _ => "success"
                    },
                    Url = "/inventory/catalog",
                    QueryParams = new Dictionary<string, string> { ["medicine"] = medicine.Id.ToString() }
                });
        }).ToList();
    }

    private async Task<List<Candidate>> SupplierCandidatesAsync(
        string primary,
        CancellationToken cancellationToken)
    {
        var suppliers = await search.SuppliersAsync(primary, cancellationToken);

        return suppliers.Select(supplier => new Candidate(
            [
                supplier.Name,
                supplier.ContactPerson,
                supplier.Phone,
                supplier.Email,
                supplier.Tin,
                supplier.Address,
                string.Join(' ', supplier.Products)
            ],
            new SearchResultDto
            {
                Id = supplier.Id.ToString(),
                Group = "suppliers",
                Title = supplier.Name,
                Subtitle = $"{supplier.ContactPerson} · {supplier.Phone}",
                Meta = supplier.Status == SupplierStatuses.Active ? "Active" : "On hold",
                Tone = supplier.Status == SupplierStatuses.Active ? "success" : "warning",
                Url = "/procurement/suppliers",
                QueryParams = new Dictionary<string, string> { ["supplier"] = supplier.Id.ToString() }
            })).ToList();
    }

    private async Task<List<Candidate>> OrderCandidatesAsync(
        string primary,
        CancellationToken cancellationToken)
    {
        var orders = await search.PurchaseOrdersAsync(primary, cancellationToken);
        var today = clock.Today;

        return orders.Select(order =>
        {
            var view = new PurchaseOrderStatusView(
                order.Status,
                order.ExpectedAt < today && order.Status == PurchaseOrderStatuses.Sent);
            var label = PlatformMapper.OrderLabel(view);

            return new Candidate(
                [order.Number, order.SupplierName, label, order.CreatedByName, order.Note],
                new SearchResultDto
                {
                    Id = order.Id.ToString(),
                    Group = "orders",
                    Title = order.Number,
                    Subtitle = $"{order.SupplierName} · {order.LineCount} " +
                               $"{(order.LineCount == 1 ? "line" : "lines")}",
                    Meta = label,
                    Tone = PlatformMapper.OrderTone(view),
                    Url = "/procurement/purchase-orders",
                    QueryParams = new Dictionary<string, string> { ["po"] = order.Id.ToString() }
                });
        }).ToList();
    }

    private async Task<List<Candidate>> InvoiceCandidatesAsync(
        string primary,
        Guid? scope,
        CancellationToken cancellationToken)
    {
        var invoices = await search.InvoicesAsync(primary, scope, cancellationToken);
        var today = clock.Today;

        return invoices.Select(invoice =>
        {
            var status = PlatformMapper.InvoiceStatus(
                invoice.PatientDue,
                invoice.Paid,
                invoice.DueAt,
                invoice.OnAccount,
                invoice.Voided,
                today);

            return new Candidate(
                [
                    invoice.Number,
                    invoice.CustomerName,
                    invoice.CustomerCode,
                    invoice.PayerName,
                    status,
                    invoice.Note
                ],
                new SearchResultDto
                {
                    Id = invoice.Id.ToString(),
                    Group = "invoices",
                    Title = invoice.Number,
                    Subtitle = $"{invoice.CustomerName} · {PlatformMapper.Date(invoice.IssuedAt)}",
                    Meta = status,
                    Tone = PlatformMapper.InvoiceTone(status),
                    Url = "/billing/invoices",
                    QueryParams = new Dictionary<string, string> { ["invoice"] = invoice.Id.ToString() }
                });
        }).ToList();
    }

    private async Task<List<Candidate>> ClaimCandidatesAsync(
        string primary,
        Guid? scope,
        CancellationToken cancellationToken)
    {
        var claims = await search.ClaimsAsync(primary, scope, cancellationToken);

        return claims.Select(claim => new Candidate(
            [
                claim.Number,
                claim.CustomerName,
                claim.PayerName,
                claim.InvoiceNumber,
                claim.PolicyNumber,
                claim.PolicyPlan,
                claim.Status,
                claim.Note
            ],
            new SearchResultDto
            {
                Id = claim.Id.ToString(),
                Group = "claims",
                Title = claim.Number,
                Subtitle = $"{claim.CustomerName} · {claim.InvoiceNumber}",
                Meta = claim.Status,
                Tone = PlatformMapper.ClaimTone(claim.Status),
                Url = "/billing/claims",
                QueryParams = new Dictionary<string, string> { ["claim"] = claim.Id.ToString() }
            })).ToList();
    }

    private async Task<List<Candidate>> AccountCandidatesAsync(
        string primary,
        CancellationToken cancellationToken)
    {
        var accounts = await search.AccountsAsync(primary, cancellationToken);

        return accounts.Select(account =>
        {
            var state = PlatformMapper.CreditState(account.Balance, account.CreditLimit);
            return new Candidate(
                [account.Name, account.Code, account.Phone, account.Contact, account.Type],
                new SearchResultDto
                {
                    Id = account.Id.ToString(),
                    Group = "accounts",
                    Title = account.Name,
                    Subtitle = $"{account.Code} · {account.Type} · {account.Phone}",
                    Meta = PlatformMapper.Money(account.Balance),
                    Tone = state switch
                    {
                        "over" => "danger",
                        "near" => "warning",
                        _ => "neutral"
                    },
                    Url = "/billing/accounts",
                    QueryParams = new Dictionary<string, string> { ["account"] = account.Id.ToString() }
                });
        }).ToList();
    }

    private async Task<List<Candidate>> TransferCandidatesAsync(
        string primary,
        Guid? scope,
        CancellationToken cancellationToken)
    {
        var transfers = await search.TransfersAsync(primary, scope, cancellationToken);

        return transfers.Select(transfer => new Candidate(
            [
                transfer.Number,
                transfer.FromBranchName,
                transfer.ToBranchName,
                transfer.Carrier,
                transfer.Status,
                transfer.Note,
                string.Join(' ', transfer.MedicineLabels)
            ],
            new SearchResultDto
            {
                Id = transfer.Id.ToString(),
                Group = "transfers",
                Title = transfer.Number,
                Subtitle = $"{transfer.FromBranchName} → {transfer.ToBranchName} · {transfer.LineCount} " +
                           $"{(transfer.LineCount == 1 ? "line" : "lines")}",
                Meta = transfer.Status,
                Tone = PlatformMapper.TransferTone(transfer.Status),
                Url = "/branches/transfers",
                QueryParams = new Dictionary<string, string> { ["transfer"] = transfer.Id.ToString() }
            })).ToList();
    }

    private async Task<List<Candidate>> RequisitionCandidatesAsync(
        string primary,
        Guid? scope,
        CancellationToken cancellationToken)
    {
        var requisitions = await search.RequisitionsAsync(primary, scope, cancellationToken);

        return requisitions.Select(requisition => new Candidate(
            [
                requisition.Number,
                requisition.BranchName,
                requisition.RequestedByName,
                requisition.Status,
                requisition.Urgency,
                requisition.Note,
                string.Join(' ', requisition.MedicineLabels)
            ],
            new SearchResultDto
            {
                Id = requisition.Id.ToString(),
                Group = "requisitions",
                Title = requisition.Number,
                Subtitle = $"{requisition.BranchName} · {requisition.RequestedByName}",
                Meta = requisition.Urgency == RequisitionUrgencies.Urgent
                    ? $"Urgent · {requisition.Status}"
                    : requisition.Status,
                Tone = PlatformMapper.RequisitionTone(requisition.Status),
                Url = "/branches/requisitions",
                QueryParams = new Dictionary<string, string> { ["requisition"] = requisition.Id.ToString() }
            })).ToList();
    }

    private static void Add(
        ICollection<SearchGroupDto> groups,
        string key,
        string label,
        IReadOnlyList<SearchResultDto> results)
    {
        if (results.Count > 0)
        {
            groups.Add(new SearchGroupDto { Key = key, Label = label, Results = results });
        }
    }

    private static List<SearchResultDto> Rank(
        IReadOnlyList<Candidate> candidates,
        IReadOnlyList<string> tokens)
    {
        var scored = new List<(int Score, int Index, SearchResultDto Result)>();
        for (var index = 0; index < candidates.Count; index++)
        {
            var candidate = candidates[index];
            var score = ScoreKeys(candidate.Keys, tokens);
            if (score > 0)
            {
                scored.Add((score, index, candidate.Result));
            }
        }

        return scored
            .OrderByDescending(entry => entry.Score)
            .ThenBy(entry => entry.Index)
            .ThenBy(entry => entry.Result.Title, StringComparer.OrdinalIgnoreCase)
            .Take(MaxPerGroup)
            .Select(entry => entry.Result)
            .ToList();
    }

    private static int ScoreKeys(IReadOnlyList<string> keys, IReadOnlyList<string> tokens)
    {
        var total = 0;

        foreach (var token in tokens)
        {
            var best = 0;
            foreach (var key in keys)
            {
                var field = key.Trim().ToLowerInvariant();
                if (field.Length == 0)
                {
                    continue;
                }

                if (field == token)
                {
                    best = Math.Max(best, 120);
                    continue;
                }

                if (field.StartsWith(token, StringComparison.Ordinal))
                {
                    best = Math.Max(best, 60);
                    continue;
                }

                var position = field.IndexOf(token, StringComparison.Ordinal);
                if (position < 0)
                {
                    continue;
                }

                var boundary = position == 0 || "/-., ".Contains(field[position - 1]);
                best = Math.Max(best, boundary ? 45 : 20);
            }

            if (best == 0)
            {
                return 0;
            }

            total += best;
        }

        return total;
    }

    private bool Can(string permission) =>
        currentUser.IsInRole(SystemRoles.SuperAdmin) || currentUser.HasPermission(permission);

    private bool CanAny(params string[] permissions) =>
        currentUser.IsInRole(SystemRoles.SuperAdmin) ||
        permissions.Any(currentUser.HasPermission);

    private static string Label(string brand, string strength) =>
        string.Join(' ', new[] { brand, strength }.Where(value => !string.IsNullOrWhiteSpace(value)));

    private sealed record Candidate(IReadOnlyList<string> Keys, SearchResultDto Result);
}
