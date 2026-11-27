using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Routing;

namespace FFS.Api.Extensions;

public sealed partial class KebabCaseParameterTransformer : IOutboundParameterTransformer
{
    public string? TransformOutbound(object? value) =>
        value is null ? null : Hyphenated().Replace(value.ToString()!, "$1-$2").ToLowerInvariant();

    [GeneratedRegex("([a-z0-9])([A-Z])")]
    private static partial Regex Hyphenated();
}
