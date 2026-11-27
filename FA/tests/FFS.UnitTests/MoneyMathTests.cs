using FFS.Shared.Constants;
using FFS.Shared.Domain;
using FluentAssertions;

namespace FFS.UnitTests;

public sealed class MoneyMathTests
{
    [Theory]
    [InlineData(10.005, 10.01)]
    [InlineData(10.004, 10)]
    [InlineData(2.345, 2.35)]
    public void Round_uses_two_decimals_and_away_from_zero(decimal value, decimal expected) =>
        MoneyMath.Round(value).Should().Be(expected);

    [Fact]
    public void Round_five_cents_snaps_to_nearest_five_cents() =>
        MoneyMath.Round(12.13m, RoundingModes.FiveCents).Should().Be(12.15m);

    [Fact]
    public void Round_ten_cents_snaps_to_nearest_ten_cents() =>
        MoneyMath.Round(12.16m, RoundingModes.TenCents).Should().Be(12.20m);

    [Fact]
    public void Round_whole_currency_drops_change() =>
        MoneyMath.Round(12.51m, RoundingModes.One).Should().Be(13m);

    [Fact]
    public void TaxOn_rounds_half_away_from_zero() =>
        MoneyMath.TaxOn(100m, 15m).Should().Be(15m);

    [Fact]
    public void WithTax_adds_tax_to_amount() =>
        MoneyMath.WithTax(19.99m, 15m).Should().Be(22.99m);

    [Fact]
    public void PercentOf_applies_share() =>
        MoneyMath.PercentOf(250m, 20m).Should().Be(50m);

    [Fact]
    public void DocumentNumber_prefixes_and_pads() =>
        MoneyMath.DocumentNumber("INV-{year}-", 7, 4).Should().Be("INV-{year}-0007");

    [Fact]
    public void DocumentNumber_adds_missing_separator() =>
        MoneyMath.DocumentNumber("PO", 12, 3).Should().Be("PO-012");
}
