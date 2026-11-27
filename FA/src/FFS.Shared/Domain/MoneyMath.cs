using System.Globalization;
using FFS.Shared.Constants;

namespace FFS.Shared.Domain;

public static class MoneyMath
{
    public const int Scale = 2;

    public static decimal Round(decimal value, string? roundingMode = RoundingModes.None)
    {
        var rounded = roundingMode switch
        {
            RoundingModes.FiveCents => Math.Round(value / 0.05m, 0, MidpointRounding.AwayFromZero) * 0.05m,
            RoundingModes.TenCents => Math.Round(value / 0.10m, 0, MidpointRounding.AwayFromZero) * 0.10m,
            RoundingModes.FiftyCents => Math.Round(value / 0.50m, 0, MidpointRounding.AwayFromZero) * 0.50m,
            RoundingModes.One => Math.Round(value, 0, MidpointRounding.AwayFromZero),
            _ => value
        };

        return Math.Round(rounded, Scale, MidpointRounding.AwayFromZero);
    }

    public static decimal TaxOn(decimal amount, decimal vatRate) =>
        Math.Round(amount * vatRate / 100m, Scale, MidpointRounding.AwayFromZero);

    public static decimal WithTax(decimal amount, decimal vatRate) =>
        Math.Round(amount + TaxOn(amount, vatRate), Scale, MidpointRounding.AwayFromZero);

    public static decimal PercentOf(decimal amount, decimal percent) =>
        Math.Round(amount * percent / 100m, Scale, MidpointRounding.AwayFromZero);

    public static string DocumentNumber(string prefix, int next, int padding)
    {
        var normalizedPrefix = prefix.EndsWith('-') || prefix.EndsWith('/')
            ? prefix
            : $"{prefix}-";
        return string.Concat(normalizedPrefix, Math.Max(next, 1).ToString($"D{padding}", CultureInfo.InvariantCulture));
    }

    public static decimal Sum(IEnumerable<decimal> values) => values.Aggregate(0m, (total, value) => total + value);

    public static bool IsWithin(decimal value, decimal tolerance) => Math.Abs(value) <= tolerance;
}
