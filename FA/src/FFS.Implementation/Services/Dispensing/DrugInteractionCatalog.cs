using System.Text;
using System.Text.Json;
using FFS.Implementation.DTOs.Dispensing;

namespace FFS.Implementation.Services.Dispensing;

/// <summary>
/// One interaction. Either side is an ingredient name, a group written as <c>@name</c>, or, in files mapped
/// to a pharmacy's own catalogue, a SKU.
/// </summary>
public sealed record DrugInteractionPair(
    string Severity,
    string Detail,
    string? First = null,
    string? Second = null,
    string? FirstSku = null,
    string? SecondSku = null);

/// <param name="Notice">Shown with every check. Use it while the list is incomplete or not approved.</param>
public sealed record DrugInteractionDataset(
    string Source,
    string Version,
    IReadOnlyList<DrugInteractionPair> Pairs,
    IReadOnlyDictionary<string, IReadOnlyList<string>>? Groups = null,
    string? Notice = null);

public sealed record PrescribedDrug(string Sku, string Generic);

public sealed class DrugInteractionCatalog
{
    private readonly List<Rule> _rules = [];
    private readonly string? _source;
    private readonly string? _notice;

    public DrugInteractionCatalog(string? path)
    {
        if (string.IsNullOrWhiteSpace(path)) return;

        var dataset = JsonSerializer.Deserialize<DrugInteractionDataset>(File.ReadAllText(path), JsonSerializerOptions.Web);
        if (dataset is null || string.IsNullOrWhiteSpace(dataset.Source) || string.IsNullOrWhiteSpace(dataset.Version) ||
            dataset.Pairs is null || dataset.Pairs.Count == 0)
        {
            throw new InvalidOperationException("The drug interaction dataset needs a source, version, and pairs.");
        }

        _source = $"{dataset.Source} ({dataset.Version})";
        _notice = dataset.Notice?.Trim();

        var seen = new HashSet<(string, string)>();
        foreach (var pair in dataset.Pairs)
        {
            var bySku = pair.FirstSku is not null || pair.SecondSku is not null;
            var first = (bySku ? pair.FirstSku : pair.First)?.Trim().ToUpperInvariant() ?? string.Empty;
            var second = (bySku ? pair.SecondSku : pair.Second)?.Trim().ToUpperInvariant() ?? string.Empty;
            var withinGroup = first == second && first.StartsWith('@');

            if (first.Length == 0 || second.Length == 0 || (first == second && !withinGroup) ||
                (bySku && (pair.First is not null || pair.Second is not null)) ||
                pair.Severity is not ("warning" or "danger") || string.IsNullOrWhiteSpace(pair.Detail) ||
                !seen.Add(string.CompareOrdinal(first, second) <= 0 ? (first, second) : (second, first)))
            {
                throw new InvalidOperationException(
                    $"The drug interaction dataset contains an invalid or duplicate pair: {first} and {second}.");
            }

            _rules.Add(bySku
                ? new Rule(true, [first], [second], pair.Severity, pair.Detail)
                : new Rule(false, Terms(first, dataset.Groups), Terms(second, dataset.Groups), pair.Severity, pair.Detail));
        }
    }

    public IEnumerable<InteractionWarningDto> Check(IEnumerable<PrescribedDrug> prescribed)
    {
        var drugs = prescribed
            .Select(x => new Drug(x.Sku.Trim().ToUpperInvariant(), x.Generic.Trim(), Words(x.Generic)))
            .DistinctBy(x => (x.Sku, x.Words)).ToArray();
        if (drugs.Length < 2) yield break;

        if (_source is null)
        {
            yield return new InteractionWarningDto
            {
                Level = "warning", Title = "Interaction dataset unavailable",
                Detail = "Use the pharmacy’s approved drug interaction reference before dispensing."
            };
            yield break;
        }

        for (var first = 0; first < drugs.Length; first++)
        {
            for (var second = first + 1; second < drugs.Length; second++)
            {
                var found = _rules.Where(rule => rule.Matches(drugs[first], drugs[second])).ToList();
                if (found.Count == 0) continue;
                yield return new InteractionWarningDto
                {
                    Level = found.Any(rule => rule.Severity == "danger") ? "danger" : "warning",
                    Title = $"Interaction: {Label(drugs[first])} and {Label(drugs[second])}",
                    Detail = string.Join(' ', found.OrderBy(rule => rule.Severity == "danger" ? 0 : 1)
                        .Select(rule => rule.Detail.Trim()).Distinct()) + $" Source: {_source}."
                };
            }
        }

        if (!string.IsNullOrEmpty(_notice))
        {
            yield return new InteractionWarningDto
            {
                Level = "warning", Title = "Limited interaction check", Detail = _notice
            };
        }
    }

    private static string Label(Drug drug) =>
        drug.Generic.Length == 0 ? drug.Sku : drug.Sku.Length == 0 ? drug.Generic : $"{drug.Generic} ({drug.Sku})";

    private static string[] Terms(string side, IReadOnlyDictionary<string, IReadOnlyList<string>>? groups)
    {
        if (!side.StartsWith('@')) return [Words(side)];

        var members = groups?.FirstOrDefault(x => string.Equals(x.Key, side[1..], StringComparison.OrdinalIgnoreCase)).Value;
        if (members is null || members.Count == 0 || members.Any(string.IsNullOrWhiteSpace))
        {
            throw new InvalidOperationException($"The drug interaction dataset uses an unknown or empty group: {side}.");
        }

        return members.Select(Words).ToArray();
    }

    /// <summary>" WARFARIN SODIUM ": padded, so a term only matches whole words ("iron" is not in "spironolactone").</summary>
    private static string Words(string value)
    {
        var words = new StringBuilder(" ");
        foreach (var character in value)
        {
            if (char.IsLetterOrDigit(character)) words.Append(char.ToUpperInvariant(character));
            else if (words[^1] != ' ') words.Append(' ');
        }

        if (words[^1] != ' ') words.Append(' ');
        return words.ToString();
    }

    private sealed record Drug(string Sku, string Generic, string Words);

    private sealed record Rule(bool BySku, string[] First, string[] Second, string Severity, string Detail)
    {
        public bool Matches(Drug left, Drug right) =>
            OneWay(left, right) || OneWay(right, left);

        private bool OneWay(Drug left, Drug right)
        {
            if (BySku) return left.Sku == First[0] && right.Sku == Second[0];

            // The same ingredient twice is duplicate therapy, not an interaction between two members of a group.
            var hits = First.Where(term => left.Words.Contains(term, StringComparison.Ordinal)).ToList();
            return hits.Count > 0 && Second.Any(term =>
                right.Words.Contains(term, StringComparison.Ordinal) && hits.Any(hit => hit != term));
        }
    }
}
