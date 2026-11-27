namespace FFS.Infrastructure.Models.Dispensing;

public sealed class Doctor : AuditableEntity
{
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Specialty { get; set; } = string.Empty;
    public string Licence { get; set; } = string.Empty;
    public string Clinic { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public bool IsArchived { get; set; }
}
