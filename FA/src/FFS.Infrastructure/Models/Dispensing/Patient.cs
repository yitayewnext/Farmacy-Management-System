namespace FFS.Infrastructure.Models.Dispensing;

public sealed class Patient : AuditableEntity
{
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public int Age { get; set; }
    public string Sex { get; set; } = "Female";
    public string Phone { get; set; } = string.Empty;
    public string Notes { get; set; } = string.Empty;
    public bool IsArchived { get; set; }

    public ICollection<PatientAllergy> Allergies { get; set; } = [];
    public ICollection<PatientCondition> Conditions { get; set; } = [];
}
