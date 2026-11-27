using FFS.Implementation.Services.Common;
using FFS.Shared.Authentication;
using FFS.Shared.Constants;
using FFS.Shared.Exceptions;
using FluentAssertions;

namespace FFS.UnitTests;

public sealed class AccessControlTests
{
    private sealed class FakeUser : ICurrentUserService
    {
        public bool IsAuthenticated { get; init; } = true;
        public Guid? UserId { get; init; } = Guid.NewGuid();
        public string? Email { get; init; } = "user@addispharma.test";
        public string? Name { get; init; } = "Test User";
        public string? Role { get; init; } = SystemRoles.ChiefPharmacist;
        public Guid? BranchId { get; init; }
        public IReadOnlyCollection<string> Permissions { get; init; } = [];

        public bool HasPermission(string permission) =>
            Permissions.Contains(permission, StringComparer.OrdinalIgnoreCase);

        public bool IsInRole(string role) =>
            string.Equals(Role, role, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void Every_default_role_is_a_known_role()
    {
        var roles = new[]
        {
            SystemRoles.SuperAdmin,
            SystemRoles.ChiefPharmacist,
            SystemRoles.DispensingPharmacist,
            SystemRoles.StoreManager
        };

        roles.Should().OnlyContain(code => SystemRoles.IsValid(code));
    }

    [Fact]
    public void Matrix_only_grants_known_permission_codes()
    {
        var roles = new[]
        {
            SystemRoles.SuperAdmin,
            SystemRoles.ChiefPharmacist,
            SystemRoles.DispensingPharmacist,
            SystemRoles.StoreManager
        };

        foreach (var role in roles)
        {
            RolePermissionMatrix.For(role).Should().OnlyContain(code => SystemPermissions.IsValid(code));
        }
    }

    [Fact]
    public void Super_admin_receives_every_permission() =>
        RolePermissionMatrix.For(SystemRoles.SuperAdmin)
            .Should().BeEquivalentTo(SystemPermissions.AllCodes);

    [Fact]
    public void Dispensing_pharmacist_cannot_manage_staff() =>
        RolePermissionMatrix.IsGrantedByDefault(
            SystemRoles.DispensingPharmacist, SystemPermissions.ManageStaff).Should().BeFalse();

    [Fact]
    public void Unknown_role_has_no_default_permissions() =>
        RolePermissionMatrix.For("Wizard").Should().BeEmpty();

    [Fact]
    public void ResolveBranch_uses_requested_branch_for_super_admin()
    {
        var branchId = Guid.NewGuid();
        var user = new FakeUser { Role = SystemRoles.SuperAdmin };

        ServiceHelpers.ResolveBranch(user, branchId).Should().Be(branchId);
    }

    [Fact]
    public void ResolveBranch_blocks_other_branches_for_staff()
    {
        var user = new FakeUser
        {
            Role = SystemRoles.ChiefPharmacist,
            BranchId = Guid.NewGuid()
        };

        FluentActions.Invoking(() => ServiceHelpers.ResolveBranch(user, Guid.NewGuid()))
            .Should().Throw<ForbiddenAppException>();
    }

    [Fact]
    public void ResolveBranch_falls_back_to_the_assigned_branch()
    {
        var branchId = Guid.NewGuid();
        var user = new FakeUser { Role = SystemRoles.ChiefPharmacist, BranchId = branchId };

        ServiceHelpers.ResolveBranch(user, null).Should().Be(branchId);
    }

    [Fact]
    public void ResolveBranch_requires_a_branch_for_writes()
    {
        var user = new FakeUser { Role = SystemRoles.ChiefPharmacist };

        FluentActions.Invoking(() => ServiceHelpers.ResolveBranch(user, null))
            .Should().Throw<ForbiddenAppException>();
    }

    [Fact]
    public void BranchFilter_allows_super_admin_to_see_all_branches() =>
        ServiceHelpers.BranchFilter(new FakeUser { Role = SystemRoles.SuperAdmin }, null).Should().BeNull();

    [Fact]
    public void BranchFilter_pins_staff_to_their_branch()
    {
        var branchId = Guid.NewGuid();
        var user = new FakeUser { Role = SystemRoles.ChiefPharmacist, BranchId = branchId };

        ServiceHelpers.BranchFilter(user, null).Should().Be(branchId);
        ServiceHelpers.BranchFilter(user, branchId).Should().Be(branchId);
    }

    [Fact]
    public void BranchFilter_rejects_other_branches_for_staff()
    {
        var user = new FakeUser { Role = SystemRoles.ChiefPharmacist, BranchId = Guid.NewGuid() };

        FluentActions.Invoking(() => ServiceHelpers.BranchFilter(user, Guid.NewGuid()))
            .Should().Throw<ForbiddenAppException>();
    }

    [Fact]
    public void BranchFilter_requires_a_branch_for_staff()
    {
        var user = new FakeUser { Role = SystemRoles.ChiefPharmacist };

        FluentActions.Invoking(() => ServiceHelpers.BranchFilter(user, null))
            .Should().Throw<ForbiddenAppException>();
    }
}
