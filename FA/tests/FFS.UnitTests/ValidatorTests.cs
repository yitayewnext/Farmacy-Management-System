using FFS.Implementation.DTOs.Auth;
using FFS.Implementation.DTOs.Core;
using FFS.Implementation.Validators.Auth;
using FFS.Implementation.Validators.Core;
using FFS.Shared.Constants;
using FluentAssertions;
using FluentValidation;

namespace FFS.UnitTests;

public sealed class ValidatorTests
{
    private static string[] InvalidProperties<T>(IValidator<T> validator, T model) =>
        validator.Validate(model).Errors
            .Select(error => error.PropertyName)
            .Distinct()
            .ToArray();

    [Fact]
    public void Login_requires_a_valid_email()
    {
        var failures = InvalidProperties(new LoginRequestValidator(), new LoginRequest
        {
            Email = "not-an-email",
            Password = "secret"
        });

        failures.Should().Contain("Email");
    }

    [Fact]
    public void Login_accepts_valid_credentials()
    {
        var failures = InvalidProperties(new LoginRequestValidator(), new LoginRequest
        {
            Email = "admin@addispharma.test",
            Password = "Admin@12345"
        });

        failures.Should().BeEmpty();
    }

    [Fact]
    public void Create_staff_rejects_unknown_role()
    {
        var failures = InvalidProperties(new CreateStaffRequestValidator(), new CreateStaffRequest
        {
            Name = "Dawit Bekele",
            Email = "dawit@addispharma.test",
            RoleCode = "Wizard"
        });

        failures.Should().Contain("RoleCode");
    }

    [Fact]
    public void Create_staff_rejects_short_temporary_password()
    {
        var failures = InvalidProperties(new CreateStaffRequestValidator(), new CreateStaffRequest
        {
            Name = "Dawit Bekele",
            Email = "dawit@addispharma.test",
            RoleCode = SystemRoles.DispensingPharmacist,
            TemporaryPassword = "short"
        });

        failures.Should().Contain("TemporaryPassword");
    }

    [Fact]
    public void Create_staff_allows_missing_temporary_password()
    {
        var failures = InvalidProperties(new CreateStaffRequestValidator(), new CreateStaffRequest
        {
            Name = "Dawit Bekele",
            Email = "dawit@addispharma.test",
            RoleCode = SystemRoles.DispensingPharmacist
        });

        failures.Should().BeEmpty();
    }

    [Fact]
    public void Branch_rejects_unknown_kind_and_state()
    {
        var failures = InvalidProperties(new BranchRequestValidator(), new BranchRequest
        {
            Name = "Bole Main",
            Code = "BOL-01",
            Kind = "kiosk",
            State = "sleeping"
        });

        failures.Should().Contain("Kind").And.Contain("State");
    }

    [Fact]
    public void Branch_accepts_warehouse_opening_soon()
    {
        var failures = InvalidProperties(new BranchRequestValidator(), new BranchRequest
        {
            Name = "Kality Warehouse",
            Code = "KAL-WH",
            Kind = "warehouse",
            State = "opening-soon"
        });

        failures.Should().BeEmpty();
    }

    [Theory]
    [InlineData(-1, 0)]
    [InlineData(101, 0)]
    public void Finance_rejects_out_of_range_vat_and_next_numbers(decimal vat, int next)
    {
        var failures = InvalidProperties(new UpdateFinanceRequestValidator(), new UpdateFinanceRequest
        {
            VatRate = vat,
            Currency = "ETB",
            Rounding = RoundingModes.FiveCents,
            InvoicePrefix = "INV",
            InvoiceNext = next,
            ReceiptPrefix = "RCT",
            ReceiptNext = next
        });

        failures.Should().Contain("VatRate").And.Contain("InvoiceNext").And.Contain("ReceiptNext");
    }

    [Fact]
    public void Finance_rejects_unknown_rounding_mode()
    {
        var failures = InvalidProperties(new UpdateFinanceRequestValidator(), new UpdateFinanceRequest
        {
            VatRate = 15,
            Currency = "ETB",
            Rounding = "guess",
            InvoicePrefix = "INV",
            InvoiceNext = 1,
            ReceiptPrefix = "RCT",
            ReceiptNext = 1
        });

        failures.Should().Contain("Rounding");
    }

    [Theory]
    [InlineData(4)]
    [InlineData(481)]
    public void Preferences_rejects_out_of_range_timeout(int minutes)
    {
        var failures = InvalidProperties(new UpdatePreferencesRequestValidator(), new UpdatePreferencesRequest
        {
            SessionTimeoutMinutes = minutes
        });

        failures.Should().Contain("SessionTimeoutMinutes");
    }

    [Fact]
    public void Preferences_accepts_supported_timeout()
    {
        var failures = InvalidProperties(new UpdatePreferencesRequestValidator(), new UpdatePreferencesRequest
        {
            SessionTimeoutMinutes = 30
        });

        failures.Should().BeEmpty();
    }
}
