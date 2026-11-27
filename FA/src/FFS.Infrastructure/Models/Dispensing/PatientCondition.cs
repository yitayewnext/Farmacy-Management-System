namespace FFS.Infrastructure.Models.Dispensing;

public sealed class PatientCondition : EntityBase
{
    public Guid PatientId { get; set; }
    public Patient Patient { get; set; } = null!;
    public string Name { get; set; } = string.Empty;
}
