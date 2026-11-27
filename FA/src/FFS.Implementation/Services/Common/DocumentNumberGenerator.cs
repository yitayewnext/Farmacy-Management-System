using FFS.Implementation.Interfaces.Core;
using FFS.Infrastructure.Models.Core;
using FFS.Shared.Constants;
using FFS.Shared.Domain;

namespace FFS.Implementation.Services.Common;

public interface IDocumentNumberGenerator
{
    Task<string> NextAsync(string sequenceName, CancellationToken cancellationToken = default);
}

public sealed class DocumentNumberGenerator(IDocumentSequenceRepository sequences)
    : IDocumentNumberGenerator
{
    public async Task<string> NextAsync(string sequenceName, CancellationToken cancellationToken = default)
    {
        var defaults = DocumentDefaults.Find(sequenceName);
        var sequence = await sequences.FindByNameAsync(sequenceName, cancellationToken);

        if (sequence is null)
        {
            sequence = new DocumentSequence
            {
                Name = sequenceName,
                Prefix = defaults.Prefix,
                NextNumber = defaults.Start,
                Padding = defaults.Padding
            };
            sequences.Add(sequence);
        }

        var number = MoneyMath.DocumentNumber(defaults.Prefix, sequence.NextNumber, sequence.Padding);
        sequence.NextNumber++;
        return number;
    }
}
