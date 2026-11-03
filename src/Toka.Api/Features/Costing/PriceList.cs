using System.Globalization;

namespace Toka.Api.Features.Costing;

/// <summary>
/// A supplier price list as CSV: <c>name,price_per_unit,effective_from</c> with a header row.
/// Parsing is separate from applying, so the format is unit-testable.
/// </summary>
public static class PriceList
{
    public sealed record Entry(int Line, string Name, decimal PricePerUnit, DateOnly EffectiveFrom);

    public sealed record InvalidLine(int Line, string Message);

    public sealed record Parsed(IReadOnlyList<Entry> Entries, IReadOnlyList<InvalidLine> Invalid);

    /// <summary>The same ceiling the price endpoints enforce.</summary>
    public const decimal MaxPrice = 100_000m;

    public static Parsed Parse(string csv)
    {
        var entries = new List<Entry>();
        var invalid = new List<InvalidLine>();
        var lines = csv.Replace("\r\n", "\n", StringComparison.Ordinal).Split('\n');

        // Line 1 is the header.
        for (var index = 1; index < lines.Length; index++)
        {
            var lineNumber = index + 1;
            if (string.IsNullOrWhiteSpace(lines[index]))
            {
                continue;
            }

            var fields = SplitFields(lines[index]);
            if (fields.Count != 3)
            {
                invalid.Add(new(lineNumber, "Expected three columns: name, price_per_unit, effective_from."));
            }
            else if (!decimal.TryParse(fields[1], NumberStyles.Number, CultureInfo.InvariantCulture, out var price) || price < 0 || price > MaxPrice)
            {
                invalid.Add(new(lineNumber, $"'{fields[1]}' is not a price."));
            }
            else if (!DateOnly.TryParseExact(fields[2], "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var from))
            {
                invalid.Add(new(lineNumber, $"'{fields[2]}' is not a date in the form 2026-11-01."));
            }
            else
            {
                entries.Add(new(lineNumber, fields[0], price, from));
            }
        }

        return new Parsed(entries, invalid);
    }

    /// <summary>Splits one CSV line; fields may be quoted so names can contain commas.</summary>
    private static List<string> SplitFields(string line)
    {
        var fields = new List<string>();
        var current = new System.Text.StringBuilder();
        var quoted = false;
        for (var i = 0; i < line.Length; i++)
        {
            var c = line[i];
            if (c == '"' && quoted && i + 1 < line.Length && line[i + 1] == '"')
            {
                current.Append('"');
                i++;
            }
            else if (c == '"')
            {
                quoted = !quoted;
            }
            else if (c == ',' && !quoted)
            {
                fields.Add(current.ToString().Trim());
                current.Clear();
            }
            else
            {
                current.Append(c);
            }
        }

        fields.Add(current.ToString().Trim());
        return fields;
    }
}
