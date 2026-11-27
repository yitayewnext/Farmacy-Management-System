namespace FFS.Infrastructure.Models.Core;

public sealed class DocumentSequence
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string Name { get; set; } = string.Empty;
    public string Prefix { get; set; } = string.Empty;
    public int NextNumber { get; set; } = 1;
    public int Padding { get; set; } = 4;
}
