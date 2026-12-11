using System.Globalization;
using System.Text;

namespace FFS.Implementation.Services.Common;

/// <summary>
/// Builds RFC 4180 CSV. Text is quoted and guarded against spreadsheet formula injection;
/// numbers and dates are written in the invariant culture so they stay numeric in Excel.
/// </summary>
public sealed class CsvTable
{
    private readonly StringBuilder builder = new();

    public int Rows { get; private set; }

    public CsvTable(params string[] columns)
    {
        Append(columns);
    }

    public CsvTable Add(params object?[] values)
    {
        Append(values);
        Rows++;
        return this;
    }

    public override string ToString() => builder.ToString();

    private void Append(IReadOnlyList<object?> values)
    {
        for (var index = 0; index < values.Count; index++)
        {
            if (index > 0)
            {
                builder.Append(',');
            }

            builder.Append(Cell(values[index]));
        }

        builder.Append("\r\n");
    }

    private static string Cell(object? value) => value switch
    {
        null => string.Empty,
        decimal number => number.ToString(CultureInfo.InvariantCulture),
        int number => number.ToString(CultureInfo.InvariantCulture),
        double number => number.ToString(CultureInfo.InvariantCulture),
        DateOnly date => date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
        DateTimeOffset at => at.UtcDateTime.ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture),
        bool flag => flag ? "Yes" : "No",
        _ => Quote(Convert.ToString(value, CultureInfo.InvariantCulture) ?? string.Empty)
    };

    private static string Quote(string text)
    {
        if (text.Length > 0 && text[0] is '=' or '+' or '-' or '@' or '\t' or '\r')
        {
            text = $"'{text}";
        }

        return $"\"{text.Replace("\"", "\"\"")}\"";
    }
}
