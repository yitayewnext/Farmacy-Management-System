using FFS.Shared.Domain;
using FluentAssertions;

namespace FFS.UnitTests;

public sealed class ProductCodeTests
{
    [Theory]
    [InlineData("0036000291452", "036000291452")]
    [InlineData("036000291452", "0036000291452")]
    [InlineData("05901234123457", "5901234123457")]
    [InlineData("]d201059012341234571728013110LOT7", "5901234123457")]
    [InlineData("]C10105901234123457", "5901234123457")]
    [InlineData("(01)05901234123457(17)280131(10)LOT7", "5901234123457")]
    [InlineData("\u001d010590123412345717280131", "5901234123457")]
    public void The_same_product_is_recognised_however_it_is_printed(string scanned, string stored) =>
        ProductCode.Spellings(scanned).Should().Contain(stored);

    [Theory]
    [InlineData("PAR/500-T")]
    [InlineData("01-PARACETAMOL-500")]
    [InlineData("1234")]
    public void Other_codes_are_only_trimmed(string code) =>
        ProductCode.Spellings($" {code} ").Should().Equal(code);
}
