using FFS.Implementation.Interfaces.Core;
using FFS.Infrastructure.Models.Core;
using FFS.Shared.Constants;
using FFS.Shared.Domain;
using FFS.Shared.Exceptions;

namespace FFS.Implementation.Services.Common;

public interface IDocumentNumberGenerator
{
    Task<string> NextAsync(string sequenceName, CancellationToken cancellationToken = default);
}

public sealed class DocumentNumberGenerator(IDocumentSequenceRepository sequences, ISettingsRepository settings)
    : IDocumentNumberGenerator
{
    public async Task<string> NextAsync(string sequenceName, CancellationToken cancellationToken = default)
    {
        var defaults = DocumentDefaults.Find(sequenceName);
        var sequence = await sequences.FindByNameAsync(sequenceName, cancellationToken);
        var organization = sequenceName is DocumentDefaults.Invoice or DocumentDefaults.Receipt
            ? await settings.FindAsync(cancellationToken: cancellationToken)
            : null;
        var (prefix, start) = sequenceName switch
        {
            DocumentDefaults.Invoice when organization is not null => (organization.InvoicePrefix, organization.InvoiceNext),
            DocumentDefaults.Receipt when organization is not null => (organization.ReceiptPrefix, organization.ReceiptNext),
            _ => (defaults.Prefix, defaults.Start)
        };

        if (sequence is null)
        {
            sequence = new DocumentSequence
            {
                Name = sequenceName,
                Prefix = prefix,
                NextNumber = start,
                Padding = defaults.Padding
            };
            sequences.Add(sequence);
        }

        var next = Math.Max(sequence.NextNumber, start);
        if (next == int.MaxValue)
        {
            throw new BusinessRuleAppException($"The {sequenceName.ToLowerInvariant()} number sequence is exhausted.");
        }

        sequence.NextNumber = next + 1;
        return MoneyMath.DocumentNumber(DocumentDefaults.ResolvePrefix(prefix), next, sequence.Padding);
    }
}
