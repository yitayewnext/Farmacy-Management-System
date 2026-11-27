namespace FFS.Infrastructure.Models;

public abstract class EntityBase
{
    public Guid Id { get; set; } = Guid.NewGuid();
}

public interface IAuditable
{
    DateTimeOffset CreatedAt { get; set; }
    Guid? CreatedByUserId { get; set; }
    DateTimeOffset? UpdatedAt { get; set; }
    Guid? UpdatedByUserId { get; set; }
}

public interface IVersioned
{
    long Version { get; set; }
}

public abstract class AuditableEntity : EntityBase, IAuditable, IVersioned
{
    public DateTimeOffset CreatedAt { get; set; }
    public Guid? CreatedByUserId { get; set; }
    public DateTimeOffset? UpdatedAt { get; set; }
    public Guid? UpdatedByUserId { get; set; }
    public long Version { get; set; }
}
