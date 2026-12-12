using System.Security.Cryptography;
using System.Text;
using FFS.Implementation.Interfaces;
using FFS.Implementation.Interfaces.Auth;
using FFS.Implementation.Interfaces.Core;
using FFS.Implementation.Services.Common;
using FFS.Implementation.DTOs.Auth;
using FFS.Infrastructure.Models.Core;
using FFS.Infrastructure.Models.Auth;
using FFS.Infrastructure.Models.Platform;
using FFS.Shared.Api;
using FFS.Shared.Authentication;
using FFS.Shared.Constants;
using FFS.Shared.Exceptions;
using FFS.Shared.Security;
using FFS.Shared.Time;
using Microsoft.Extensions.Options;

namespace FFS.Implementation.Services.Auth;

public sealed class AuthService(
    IUserAccountRepository users,
    IRolePermissionRepository roleOverrides,
    IBranchRepository branches,
    ISettingsRepository settingsStore,
    IRegistrationRequestRepository registrations,
    IUnitOfWork unitOfWork,
    IJwtTokenService jwt,
    IPasswordHasher passwordHasher,
    ITwoFactorService twoFactor,
    IDocumentNumberGenerator numbers,
    IAuditWriter audit,
    IClock clock,
    IOptions<JwtOptions> jwtOptions) : IAuthService
{
    private readonly JwtOptions _jwtOptions = jwtOptions.Value;

    public async Task<LoginResponse> LoginAsync(
        LoginRequest request,
        string? ipAddress,
        string? userAgent,
        CancellationToken cancellationToken)
    {
        var email = NormalizeEmail(request.Email);
        var user = await users.FindByEmailAsync(
            email, withBranch: true, tracking: true, cancellationToken);

        if (user is null)
        {
            users.AddLoginEvent(FailedLogin(null, email, "Unknown email", ipAddress, userAgent));
            await unitOfWork.SaveChangesAsync(cancellationToken);
            throw new UnauthorizedAppException("Email or password is incorrect.");
        }

        var now = clock.UtcNow;

        if (user.LockoutEnd is { } lockoutEnd && lockoutEnd > now)
        {
            users.AddLoginEvent(FailedLogin(user.Id, email, "Account locked", ipAddress, userAgent));
            await unitOfWork.SaveChangesAsync(cancellationToken);
            throw new UnauthorizedAppException(
                "Too many attempts. Try again in a few minutes or contact an administrator.");
        }

        if (user.IsArchived || !string.Equals(user.Status, StaffStatuses.Active, StringComparison.OrdinalIgnoreCase))
        {
            users.AddLoginEvent(FailedLogin(user.Id, email, "Account inactive", ipAddress, userAgent));
            await unitOfWork.SaveChangesAsync(cancellationToken);
            throw new UnauthorizedAppException(
                "This account is not active. Ask an administrator to activate it.");
        }

        if (!passwordHasher.Verify(request.Password, user.PasswordHash))
        {
            user.FailedLoginCount++;
            if (user.FailedLoginCount >= AppDefaults.MaxFailedLogins)
            {
                user.FailedLoginCount = 0;
                user.LockoutEnd = now.AddMinutes(AppDefaults.LockoutMinutes);
            }

            users.AddLoginEvent(FailedLogin(user.Id, email, "Bad password", ipAddress, userAgent));
            await unitOfWork.SaveChangesAsync(cancellationToken);
            throw new UnauthorizedAppException("Email or password is incorrect.");
        }

        user.FailedLoginCount = 0;
        user.LockoutEnd = null;

        if (user.TwoFactorEnabled)
        {
            if (string.IsNullOrWhiteSpace(request.Code))
            {
                return new LoginResponse
                {
                    RequiresTwoFactor = true,
                    ChallengeToken = jwt.CreateChallengeToken(user.Id, TimeSpan.FromMinutes(5))
                };
            }

            if (!await VerifySecondFactorAsync(user, request.Code, cancellationToken))
            {
                users.AddLoginEvent(FailedLogin(user.Id, email, "Bad 2FA code", ipAddress, userAgent));
                await unitOfWork.SaveChangesAsync(cancellationToken);
                throw new UnauthorizedAppException("That verification code is not valid.");
            }
        }

        users.AddLoginEvent(new LoginEvent
        {
            UserId = user.Id,
            Email = email,
            Succeeded = true,
            OccurredAt = now,
            IpAddress = ipAddress,
            UserAgent = userAgent
        });

        return new LoginResponse
        {
            Session = await IssueSessionAsync(
                user, request.RememberMe, ipAddress, userAgent, null, cancellationToken)
        };
    }

    public async Task<AuthSessionDto> VerifyTwoFactorAsync(
        TwoFactorLoginRequest request,
        string? ipAddress,
        string? userAgent,
        CancellationToken cancellationToken)
    {
        var userId = jwt.ValidateChallengeToken(request.ChallengeToken)
            ?? throw new UnauthorizedAppException(
                "Your verification session expired. Sign in again.");

        var user = await users.FindByIdAsync(
            userId, withBranch: true, tracking: true, cancellationToken)
            ?? throw new UnauthorizedAppException(
                "Your verification session expired. Sign in again.");

        if (!user.TwoFactorEnabled ||
            user.IsArchived ||
            !string.Equals(user.Status, StaffStatuses.Active, StringComparison.OrdinalIgnoreCase))
        {
            throw new UnauthorizedAppException(
                "This account cannot sign in. Ask an administrator for help.");
        }

        if (!await VerifySecondFactorAsync(user, request.Code, cancellationToken))
        {
            users.AddLoginEvent(FailedLogin(user.Id, user.Email, "Bad 2FA code", ipAddress, userAgent));
            await unitOfWork.SaveChangesAsync(cancellationToken);
            throw new UnauthorizedAppException("That verification code is not valid.");
        }

        users.AddLoginEvent(new LoginEvent
        {
            UserId = user.Id,
            Email = user.Email,
            Succeeded = true,
            OccurredAt = clock.UtcNow,
            IpAddress = ipAddress,
            UserAgent = userAgent
        });

        return await IssueSessionAsync(user, false, ipAddress, userAgent, null, cancellationToken);
    }

    public async Task<AuthSessionDto> RefreshAsync(
        string refreshToken,
        string? ipAddress,
        string? userAgent,
        CancellationToken cancellationToken)
    {
        var hash = HashToken(refreshToken);
        var stored = await users.FindRefreshTokenAsync(
            hash, withUserAndBranch: true, tracking: true, cancellationToken);

        var now = clock.UtcNow;
        if (stored is null ||
            stored.RevokedAt is not null ||
            stored.ExpiresAt <= now ||
            stored.User.IsArchived ||
            !string.Equals(stored.User.Status, StaffStatuses.Active, StringComparison.OrdinalIgnoreCase))
        {
            throw new UnauthorizedAppException("Your session expired. Sign in again.");
        }

        stored.RevokedAt = now;
        var remember = stored.ExpiresAt > now.AddDays(_jwtOptions.RefreshTokenDays + 1);
        return await IssueSessionAsync(
            stored.User, remember, ipAddress, userAgent, stored, cancellationToken);
    }

    public async Task LogoutAsync(string refreshToken, CancellationToken cancellationToken)
    {
        var hash = HashToken(refreshToken);
        var stored = await users.FindRefreshTokenAsync(hash, tracking: true, cancellationToken: cancellationToken);

        if (stored is not null && stored.RevokedAt is null)
        {
            stored.RevokedAt = clock.UtcNow;
            await unitOfWork.SaveChangesAsync(cancellationToken);
        }
    }

    public async Task<UserProfileDto> GetProfileAsync(Guid userId, CancellationToken cancellationToken)
    {
        var user = await users.FindByIdAsync(userId, withBranch: true, cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("Your account was not found.");

        var permissions = await ResolvePermissionsAsync(user.RoleCode, cancellationToken);
        return ToProfile(user, permissions);
    }

    public async Task<BootstrapStatusDto> GetBootstrapStatusAsync(CancellationToken cancellationToken)
    {
        var count = await users.CountAsync(cancellationToken);
        return new BootstrapStatusDto { IsInitialized = count > 0, UserCount = count };
    }

    public async Task<AuthSessionDto> BootstrapAsync(
        BootstrapRequest request,
        string? ipAddress,
        string? userAgent,
        CancellationToken cancellationToken)
    {
        await using var transaction = await unitOfWork.BeginTransactionAsync(cancellationToken);

        if (await users.AnyAsync(cancellationToken))
        {
            throw new ConflictAppException("This workspace is already initialised.");
        }

        if (!PasswordPolicy.IsAcceptable(request.AdminPassword))
        {
            throw new ValidationAppException(
                [new ApiError("adminPassword", "Use at least 8 characters.")],
                "Admin password must be at least 8 characters.");
        }

        var adminEmail = NormalizeEmail(request.AdminEmail);
        var branchCode = request.BranchCode.Trim().ToUpperInvariant();
        var branch = new Branch
        {
            Code = branchCode,
            Name = request.BranchName.Trim(),
            Kind = BranchKinds.Warehouse,
            State = BranchStates.Active,
            City = request.City.Trim(),
            Address = request.Address.Trim(),
            Phone = request.Phone.Trim(),
            Hours = "Mon–Sat 08:30–20:00",
            OpenedOn = clock.Today
        };

        var settings = new OrganizationSettings
        {
            LegalName = request.PharmacyLegalName.Trim(),
            TradingName = string.IsNullOrWhiteSpace(request.PharmacyTradingName)
                ? request.PharmacyLegalName.Trim()
                : request.PharmacyTradingName.Trim(),
            Tin = request.Tin.Trim(),
            LicenseNumber = request.LicenseNumber.Trim(),
            Phone = request.Phone.Trim(),
            Email = NormalizeEmail(request.Email),
            Address = request.Address.Trim(),
            VatRate = AppDefaults.VatRate,
            Currency = AppDefaults.Currency,
            Rounding = AppDefaults.Rounding,
            InvoicePrefix = DocumentDefaults.FindTemplate(DocumentDefaults.Invoice).Prefix,
            InvoiceNext = 1,
            ReceiptPrefix = DocumentDefaults.FindTemplate(DocumentDefaults.Receipt).Prefix,
            ReceiptNext = 1,
            ReceiptFooter = AppDefaults.ReceiptFooter
        };

        var admin = new AppUser
        {
            Code = await numbers.NextAsync(DocumentDefaults.Staff, cancellationToken),
            Name = request.AdminName.Trim(),
            Email = adminEmail,
            RoleCode = SystemRoles.SuperAdmin,
            BranchId = branch.Id,
            Status = StaffStatuses.Active,
            StartedAt = clock.Today,
            PasswordHash = passwordHasher.Hash(request.AdminPassword),
            PasswordChangedAt = clock.Today
        };

        branches.Add(branch);
        settingsStore.Add(settings);
        users.Add(admin);
        audit.Write(
            "Workspace initialised",
            "Workspace",
            branch.Id.ToString(),
            $"Created the first branch '{branch.Name}' and the first Super Admin.",
            AuditCategories.Settings,
            AuditSeverities.Critical,
            actorUserId: admin.Id,
            actorName: admin.Name,
            actorRole: SystemRoles.SuperAdmin);

        var session = await IssueSessionAsync(
            admin, false, ipAddress, userAgent, null, cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return session;
    }

    public async Task<PagedResult<LoginEventDto>> LoginHistoryAsync(
        Guid userId,
        PageRequest page,
        CancellationToken cancellationToken)
    {
        var user = await users.FindByIdAsync(userId, cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("The staff account was not found.");

        var (items, total) = await users.ListLoginEventsAsync(
            userId,
            user.Email,
            (page.NormalizedPage - 1) * page.NormalizedPageSize,
            page.NormalizedPageSize,
            cancellationToken);

        return PagedResult<LoginEventDto>.From(
            items.Select(x => new LoginEventDto
            {
                Id = x.Id,
                OccurredAt = x.OccurredAt,
                Succeeded = x.Succeeded,
                FailureReason = x.FailureReason,
                IpAddress = x.IpAddress,
                UserAgent = x.UserAgent
            }).ToList(),
            page.NormalizedPage,
            page.NormalizedPageSize,
            total);
    }

    public async Task ChangePasswordAsync(
        Guid userId,
        ChangePasswordRequest request,
        CancellationToken cancellationToken)
    {
        var user = await users.FindByIdAsync(userId, tracking: true, cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("Your account was not found.");

        if (!passwordHasher.Verify(request.CurrentPassword, user.PasswordHash))
        {
            throw new BusinessRuleAppException("The current password is incorrect.");
        }

        if (!PasswordPolicy.IsAcceptable(request.NewPassword))
        {
            throw new ValidationAppException(
                [new ApiError("newPassword", "Use at least 8 characters.")],
                "Password must be at least 8 characters.");
        }

        user.PasswordHash = passwordHasher.Hash(request.NewPassword);
        user.PasswordChangedAt = clock.Today;
        user.SecurityStamp = Guid.NewGuid().ToString("N");

        var tokens = await users.ListActiveRefreshTokensAsync(userId, cancellationToken);
        foreach (var token in tokens)
        {
            token.RevokedAt = clock.UtcNow;
        }

        audit.Write("Password changed", "User", userId.ToString(), "Account password was changed.",
            AuditCategories.Access, AuditSeverities.Warning);

        await unitOfWork.SaveChangesAsync(cancellationToken);
    }

    public async Task<TwoFactorSetupDto> StartTwoFactorSetupAsync(
        Guid userId,
        CancellationToken cancellationToken)
    {
        var user = await users.FindByIdAsync(userId, tracking: true, cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("Your account was not found.");

        if (user.TwoFactorEnabled)
        {
            throw new ConflictAppException("Two-factor authentication is already enabled.");
        }

        var secret = twoFactor.GenerateSecret();
        user.TwoFactorSecret = secret;
        await unitOfWork.SaveChangesAsync(cancellationToken);

        return new TwoFactorSetupDto
        {
            Secret = secret,
            OtpAuthUri = twoFactor.BuildOtpAuthUri(secret, user.Email)
        };
    }

    public async Task<TwoFactorEnabledDto> EnableTwoFactorAsync(
        Guid userId,
        EnableTwoFactorRequest request,
        CancellationToken cancellationToken)
    {
        var user = await users.FindByIdAsync(userId, tracking: true, cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("Your account was not found.");

        if (user.TwoFactorEnabled)
        {
            throw new ConflictAppException("Two-factor authentication is already enabled.");
        }

        if (string.IsNullOrWhiteSpace(user.TwoFactorSecret) ||
            !twoFactor.VerifyCode(user.TwoFactorSecret, request.Code))
        {
            throw new BusinessRuleAppException(
                "That code is not valid. Check your authenticator app and try again.");
        }

        user.TwoFactorEnabled = true;

        var existing = await users.ListRecoveryCodesAsync(userId, unusedOnly: true, cancellationToken);
        users.RemoveRecoveryCodes(existing);

        var codes = twoFactor.GenerateRecoveryCodes(AppDefaults.TwoFactorRecoveryCodeCount);
        foreach (var code in codes)
        {
            users.AddRecoveryCode(new TwoFactorRecoveryCode
            {
                UserId = userId,
                CodeHash = twoFactor.HashRecoveryCode(code)
            });
        }

        audit.Write("Two-factor enabled", "User", userId.ToString(),
            "Authenticator-based sign-in was enabled.", AuditCategories.Access, AuditSeverities.Warning);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return new TwoFactorEnabledDto { RecoveryCodes = codes };
    }

    public async Task DisableTwoFactorAsync(
        Guid userId,
        DisableTwoFactorRequest request,
        CancellationToken cancellationToken)
    {
        var user = await users.FindByIdAsync(userId, tracking: true, cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("Your account was not found.");

        if (!user.TwoFactorEnabled)
        {
            throw new BusinessRuleAppException("Two-factor authentication is not enabled.");
        }

        if (!passwordHasher.Verify(request.Password, user.PasswordHash))
        {
            throw new BusinessRuleAppException("The password is incorrect.");
        }

        if (!await VerifySecondFactorAsync(user, request.Code, cancellationToken))
        {
            throw new BusinessRuleAppException("That verification code is not valid.");
        }

        user.TwoFactorEnabled = false;
        user.TwoFactorSecret = null;
        var unusedCodes = await users.ListRecoveryCodesAsync(userId, unusedOnly: true, cancellationToken);
        users.RemoveRecoveryCodes(unusedCodes);

        audit.Write("Two-factor disabled", "User", userId.ToString(),
            "Authenticator-based sign-in was disabled.", AuditCategories.Access, AuditSeverities.Critical);

        await unitOfWork.SaveChangesAsync(cancellationToken);
    }

    public async Task<RegistrationSubmittedDto> SubmitRegistrationAsync(
        PublicRegistrationRequest request,
        CancellationToken cancellationToken)
    {
        if (!PasswordPolicy.IsAcceptable(request.Password))
        {
            throw new ValidationAppException(
                [new ApiError("password", "Use at least 8 characters.")],
                "Password must be at least 8 characters.");
        }

        var email = NormalizeEmail(request.Email);
        var exists = await users.EmailExistsAsync(email, cancellationToken: cancellationToken) ||
                     await registrations.HasPendingForEmailAsync(email, cancellationToken);

        if (exists)
        {
            throw new ConflictAppException(
                "An account or pending request already uses this email.");
        }

        var registration = new RegistrationRequest
        {
            FullName = request.FullName.Trim(),
            Email = email,
            Phone = request.Phone.Trim(),
            PasswordHash = passwordHasher.Hash(request.Password),
            Status = "Pending"
        };

        registrations.Add(registration);
        audit.Write("Registration requested", "RegistrationRequest", registration.Id.ToString(),
            $"{registration.FullName} requested an account.", AuditCategories.Access,
            AuditSeverities.Info, actorName: registration.FullName, actorRole: "Applicant");

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return new RegistrationSubmittedDto { Id = registration.Id, Status = registration.Status };
    }

    public async Task<PagedResult<RegistrationRequestDto>> ListRegistrationsAsync(
        PageRequest page,
        string? status,
        CancellationToken cancellationToken)
    {
        var (items, total) = await registrations.ListAsync(
            status,
            (page.NormalizedPage - 1) * page.NormalizedPageSize,
            page.NormalizedPageSize,
            cancellationToken);

        return PagedResult<RegistrationRequestDto>.From(
            items.Select(MapRegistration).ToList(),
            page.NormalizedPage,
            page.NormalizedPageSize,
            total);
    }

    public async Task<RegistrationRequestDto> DecideRegistrationAsync(
        Guid requestId,
        RegistrationDecisionRequest request,
        Guid actorUserId,
        CancellationToken cancellationToken)
    {
        var registration = await registrations.FindAsync(
            requestId, tracking: true, cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("That registration request was not found.");

        if (!string.Equals(registration.Status, "Pending", StringComparison.OrdinalIgnoreCase))
        {
            throw new ConflictAppException("This registration request was already decided.");
        }

        registration.DecidedByUserId = actorUserId;
        registration.DecidedAt = clock.UtcNow;

        if (!request.Approve)
        {
            registration.Status = "Rejected";
            registration.Reason = request.Reason?.Trim() ?? string.Empty;
            registration.PasswordHash = string.Empty;
            audit.Write("Registration rejected", "RegistrationRequest", registration.Id.ToString(),
                registration.Reason, AuditCategories.Staff, AuditSeverities.Warning);
            await unitOfWork.SaveChangesAsync(cancellationToken);
            return MapRegistration(registration);
        }

        if (!SystemRoles.IsValid(request.RoleCode))
        {
            throw new ValidationAppException(
                [new ApiError("roleCode", "Choose one of the available roles.")],
                "Choose a valid staff role.");
        }

        var roleCode = SystemRoles.Normalize(request.RoleCode!);
        Guid? branchId = request.BranchId;
        if (branchId is null && roleCode != SystemRoles.SuperAdmin)
        {
            throw new ValidationAppException(
                [new ApiError("branchId", "A branch is required for this role.")],
                "Choose a branch for this staff member.");
        }

        if (branchId is { } id && !await branches.ExistsAsync(id, cancellationToken))
        {
            throw new ValidationAppException(
                [new ApiError("branchId", "Choose an existing branch.")],
                "The selected branch was not found.");
        }

        if (string.IsNullOrWhiteSpace(registration.PasswordHash))
        {
            throw new ConflictAppException(
                "This request has no saved password. Reject it and ask the applicant to sign up again.");
        }

        var user = new AppUser
        {
            Code = await numbers.NextAsync(DocumentDefaults.Staff, cancellationToken),
            Name = registration.FullName,
            Email = registration.Email,
            Phone = registration.Phone,
            RoleCode = roleCode,
            BranchId = branchId,
            Status = StaffStatuses.Active,
            StartedAt = clock.Today,
            PasswordHash = registration.PasswordHash,
            PasswordChangedAt = clock.Today
        };

        users.Add(user);
        registration.Status = "Approved";
        registration.CreatedUserId = user.Id;
        registration.Reason = request.Reason?.Trim() ?? string.Empty;
        registration.PasswordHash = string.Empty;

        audit.Write("Registration approved", "User", user.Id.ToString(),
            $"{user.Name} was added as {roleCode}.", AuditCategories.Staff, AuditSeverities.Info);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return MapRegistration(registration);
    }

    private async Task<AuthSessionDto> IssueSessionAsync(
        AppUser user,
        bool remember,
        string? ipAddress,
        string? userAgent,
        RefreshToken? rotateFrom,
        CancellationToken cancellationToken)
    {
        var permissions = await ResolvePermissionsAsync(user.RoleCode, cancellationToken);
        var access = jwt.CreateAccessToken(new UserTokenClaims(
            user.Id, user.Email, user.Name, user.RoleCode, user.BranchId, permissions));
        var refreshToken = jwt.CreateRefreshToken();
        var hash = HashToken(refreshToken);

        if (rotateFrom is not null)
        {
            rotateFrom.ReplacedByTokenHash = hash;
        }

        users.AddRefreshToken(new RefreshToken
        {
            UserId = user.Id,
            TokenHash = hash,
            CreatedAt = clock.UtcNow,
            ExpiresAt = clock.UtcNow.AddDays(
                remember ? _jwtOptions.RememberRefreshTokenDays : _jwtOptions.RefreshTokenDays),
            CreatedByIp = ipAddress,
            UserAgent = userAgent
        });

        user.LastActiveAt = clock.UtcNow;
        await unitOfWork.SaveChangesAsync(cancellationToken);

        return new AuthSessionDto
        {
            AccessToken = access.Token,
            RefreshToken = refreshToken,
            AccessTokenExpiresAt = access.ExpiresAt,
            User = ToProfile(user, permissions)
        };
    }

    private async Task<IReadOnlyCollection<string>> ResolvePermissionsAsync(
        string roleCode,
        CancellationToken cancellationToken)
    {
        var granted = new HashSet<string>(
            RolePermissionMatrix.For(roleCode), StringComparer.OrdinalIgnoreCase);

        var overrides = await roleOverrides.ListAsync([roleCode], cancellationToken: cancellationToken);

        foreach (var item in overrides)
        {
            if (item.Granted)
            {
                granted.Add(item.PermissionCode);
            }
            else
            {
                granted.Remove(item.PermissionCode);
            }
        }

        return granted.OrderBy(x => x, StringComparer.Ordinal).ToArray();
    }

    private async Task<bool> VerifySecondFactorAsync(
        AppUser user,
        string code,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(code))
        {
            return false;
        }

        if (!string.IsNullOrWhiteSpace(user.TwoFactorSecret) &&
            twoFactor.VerifyCode(user.TwoFactorSecret, code))
        {
            return true;
        }

        var recoveryCodes = await users.ListRecoveryCodesAsync(user.Id, unusedOnly: true, cancellationToken);

        foreach (var stored in recoveryCodes)
        {
            if (twoFactor.VerifyRecoveryCode(code, stored.CodeHash))
            {
                stored.UsedAt = clock.UtcNow;
                return true;
            }
        }

        return false;
    }

    private LoginEvent FailedLogin(
        Guid? userId,
        string email,
        string reason,
        string? ipAddress,
        string? userAgent) => new()
        {
            UserId = userId,
            Email = email,
            Succeeded = false,
            FailureReason = reason,
            OccurredAt = clock.UtcNow,
            IpAddress = ipAddress,
            UserAgent = userAgent
        };

    private static UserProfileDto ToProfile(AppUser user, IReadOnlyCollection<string> permissions)
    {
        var role = SystemRoles.Find(user.RoleCode);
        return new UserProfileDto
        {
            Id = user.Id,
            Code = user.Code,
            Name = user.Name,
            Email = user.Email,
            Phone = user.Phone,
            RoleCode = role?.Code ?? user.RoleCode,
            RoleName = role?.Name ?? user.RoleCode,
            BranchId = user.BranchId,
            BranchName = user.Branch?.Name,
            Status = user.Status,
            Initials = ServiceHelpers.Initials(user.Name),
            TwoFactorEnabled = user.TwoFactorEnabled,
            LastActiveAt = user.LastActiveAt,
            StartedAt = user.StartedAt,
            Permissions = permissions
        };
    }

    private static RegistrationRequestDto MapRegistration(RegistrationRequest item) => new()
    {
        Id = item.Id,
        FullName = item.FullName,
        Email = item.Email,
        Phone = item.Phone,
        Status = item.Status,
        CreatedAt = item.CreatedAt,
        DecidedAt = item.DecidedAt,
        Reason = item.Reason,
        CreatedUserId = item.CreatedUserId
    };

    private static string NormalizeEmail(string email) =>
        email.Trim().ToLowerInvariant();

    private static string HashToken(string token) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
}
