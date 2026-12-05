using System.Text.Json;
using FFS.Implementation.DTOs.Dispensing;

namespace FFS.Implementation.Services.Dispensing;

public sealed record DrugInteractionPair(string FirstSku, string SecondSku, string Severity, string Detail);
public sealed record DrugInteractionDataset(string Source, string Version, IReadOnlyList<DrugInteractionPair> Pairs);

public sealed class DrugInteractionCatalog
{
    private readonly Dictionary<(string, string), DrugInteractionPair> _pairs = [];
    private readonly string? _source;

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
        foreach (var pair in dataset.Pairs)
        {
            if (string.IsNullOrWhiteSpace(pair.FirstSku) || string.IsNullOrWhiteSpace(pair.SecondSku) ||
                string.Equals(pair.FirstSku.Trim(), pair.SecondSku.Trim(), StringComparison.OrdinalIgnoreCase) ||
                pair.Severity is not ("warning" or "danger") || string.IsNullOrWhiteSpace(pair.Detail) ||
                !_pairs.TryAdd(Key(pair.FirstSku, pair.SecondSku), pair))
            {
                throw new InvalidOperationException("The drug interaction dataset contains an invalid or duplicate pair.");
            }
        }
    }

    public IEnumerable<InteractionWarningDto> Check(IEnumerable<string> prescribedSkus)
    {
        var skus = prescribedSkus.Where(sku => !string.IsNullOrWhiteSpace(sku))
            .Select(Normalize).Distinct().ToArray();
        if (skus.Length < 2) yield break;

        if (_source is null)
        {
            yield return new InteractionWarningDto
            {
                Level = "warning", Title = "Interaction dataset unavailable",
                Detail = "Use the pharmacy’s approved drug interaction reference before dispensing."
            };
            yield break;
        }

        for (var first = 0; first < skus.Length; first++)
        {
            for (var second = first + 1; second < skus.Length; second++)
            {
                if (!_pairs.TryGetValue(Key(skus[first], skus[second]), out var pair)) continue;
                yield return new InteractionWarningDto
                {
                    Level = pair.Severity, Title = $"Interaction: {skus[first]} and {skus[second]}",
                    Detail = $"{pair.Detail} Source: {_source}."
                };
            }
        }
    }

    private static (string, string) Key(string left, string right)
    {
        var first = Normalize(left);
        var second = Normalize(right);
        return string.CompareOrdinal(first, second) <= 0 ? (first, second) : (second, first);
    }

    private static string Normalize(string value) => value.Trim().ToUpperInvariant();
}
