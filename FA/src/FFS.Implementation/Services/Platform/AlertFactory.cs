using FFS.Implementation.DTOs.Platform;
using FFS.Implementation.Interfaces.Platform;
using FFS.Shared.Constants;

namespace FFS.Implementation.Services.Platform;

/// <summary>Words the alerts that both the live inbox and the nightly scan produce.</summary>
public static class AlertFactory
{
    public const int ExpiryHorizonDays = 90;
    public const int LicenceHorizonDays = 60;

    public static NotificationDto LowStock(LowStockSignal signal)
    {
        var suggested = Math.Max(signal.ReorderMax - signal.Units, 0);
        var supplier = signal.SupplierName ?? "No preferred supplier";

        return new NotificationDto
        {
            Id = $"{NotificationKinds.LowStock}:{signal.MedicineId}",
            Kind = NotificationKinds.LowStock,
            Title = Label(signal.Brand, signal.Strength),
            Detail = signal.Units <= 0
                ? $"{signal.Generic} is out of stock — par level {signal.ReorderMin}."
                : $"{signal.Generic} is below par — {signal.Units} on hand, par {signal.ReorderMin}.",
            Meta = $"Reorder {suggested} units · {supplier}",
            Severity = signal.Units <= 0 ? "danger" : "warning",
            Route = "/inventory/reorder"
        };
    }

    public static NotificationDto Expiry(ExpirySignal signal, DateOnly today)
    {
        var days = signal.Expiry.DayNumber - today.DayNumber;

        return new NotificationDto
        {
            Id = $"{NotificationKinds.Expiry}:{signal.BatchId}",
            Kind = NotificationKinds.Expiry,
            Title = $"{Label(signal.Brand, signal.Strength)} · {signal.BatchNo}",
            Detail = $"{When(signal.Expiry, today)} — {signal.QuantityOnHand} units in {signal.Location}.",
            Meta = signal.Quarantined
                ? "Quarantined batch"
                : $"{signal.Category} · {signal.QuantityOnHand} units",
            Severity = days <= 30 ? "danger" : "warning",
            Route = "/inventory/batches"
        };
    }

    /// <summary>The id changes at 30 days, 7 days and on expiry, so a read reminder comes back each time.</summary>
    public static NotificationDto Licence(LicenceSignal signal, DateOnly today, bool own = false)
    {
        var days = signal.Expires.DayNumber - today.DayNumber;
        var stage = days < 0 ? "expired" : days <= 7 ? "7" : days <= 30 ? "30" : "60";

        return new NotificationDto
        {
            Id = $"{NotificationKinds.Licence}:{signal.Subject}:{signal.Id}:{signal.Expires:yyyyMMdd}:{stage}",
            Kind = NotificationKinds.Licence,
            Title = own ? "Your professional licence" : $"Licence: {signal.Name}",
            Detail = $"{When(signal.Expires, today)}.",
            Meta = string.IsNullOrWhiteSpace(signal.Number) ? "No licence number on file" : signal.Number,
            Severity = days <= 30 ? "danger" : "warning",
            Route = own ? "/setting" : signal.Subject switch
            {
                LicenceSubjects.Staff => "/staff/credentials",
                LicenceSubjects.Branch => "/branches/locations",
                _ => "/setting"
            }
        };
    }

    private static string When(DateOnly date, DateOnly today)
    {
        var days = date.DayNumber - today.DayNumber;
        return days switch
        {
            < 0 => $"Expired {-days} {(days == -1 ? "day" : "days")} ago",
            0 => "Expires today",
            _ => $"Expires in {days} {(days == 1 ? "day" : "days")} ({PlatformMapper.Date(date)})"
        };
    }

    private static string Label(string brand, string strength) =>
        string.Join(' ', new[] { brand, strength }.Where(value => !string.IsNullOrWhiteSpace(value)));
}
