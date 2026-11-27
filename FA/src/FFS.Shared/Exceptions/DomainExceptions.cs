namespace FFS.Shared.Exceptions;

/// <summary>
/// Raised when an aggregate rejects a state transition or a rule would be violated.
/// </summary>
public sealed class DomainRuleException(string message)
    : BusinessRuleAppException(message);

/// <summary>
/// Raised when an aggregate rejects a caller-supplied value.
/// </summary>
public sealed class DomainValidationException(string field, string message)
    : ValidationAppException(field, message);

/// <summary>
/// Raised when an aggregate transition collides with the current persisted state.
/// </summary>
public sealed class DomainConflictException(string message)
    : ConflictAppException(message);
