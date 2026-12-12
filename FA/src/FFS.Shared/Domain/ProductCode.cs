namespace FFS.Shared.Domain;

/// <summary>Reads what a barcode scanner types.</summary>
public static class ProductCode
{
    private const int GtinLength = 14;

    /// <summary>
    /// The spellings one scanned product can be stored under. The same GTIN is printed with 8, 12, 13 or 14
    /// digits depending on the symbol, and a 2D code on a medicine pack adds its batch and expiry after it.
    /// </summary>
    public static IReadOnlyList<string> Spellings(string scanned)
    {
        var code = scanned.Trim();

        // Scanners may announce the symbology first: "]d2" for DataMatrix, "]C1" for GS1-128, "]Q3" for QR.
        var element = code.StartsWith(']') && code.Length > 3 ? code[3..] : code;
        element = element.TrimStart('\u001d').Replace("(01)", "01", StringComparison.Ordinal);

        var digits = element.Length >= GtinLength + 2 && element.StartsWith("01", StringComparison.Ordinal)
            ? element.Substring(2, GtinLength)
            : element;

        if (digits.Length is < 8 or > GtinLength || !digits.All(char.IsAsciiDigit))
        {
            return [code];
        }

        var significant = digits.TrimStart('0');
        return new[] { code, digits }
            .Concat(new[] { 8, 12, 13, GtinLength }
                .Where(length => length >= significant.Length)
                .Select(length => significant.PadLeft(length, '0')))
            .Distinct(StringComparer.Ordinal)
            .ToList();
    }
}
