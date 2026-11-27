using FFS.Infrastructure.Models.Auth;

namespace FFS.Infrastructure.Models.Core;

public sealed class Branch : AuditableEntity
{
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Kind { get; set; } = "branch";
    public string State { get; set; } = "active";
    public string City { get; set; } = string.Empty;
    public string ManagerName { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public string Address { get; set; } = string.Empty;
    public string Hours { get; set; } = string.Empty;
    public string LicenceNo { get; set; } = string.Empty;
    public DateOnly? LicenceExpiry { get; set; }
    public DateOnly? OpenedOn { get; set; }
    public bool IsArchived { get; set; }

    public ICollection<AppUser> Staff { get; set; } = [];
    public ICollection<StaffShift> Shifts { get; set; } = [];
}
