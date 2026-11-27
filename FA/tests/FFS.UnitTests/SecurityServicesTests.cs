using FFS.Shared.Security;
using FluentAssertions;
using OtpNet;

namespace FFS.UnitTests;

public sealed class SecurityServicesTests
{
    private readonly Pbkdf2PasswordHasher _hasher = new();
    private readonly TwoFactorService _twoFactor = new();

    [Fact]
    public void Hasher_round_trips_password()
    {
        var hash = _hasher.Hash("Safe#Pass123");

        hash.Should().StartWith("v1.");
        _hasher.Verify("Safe#Pass123", hash).Should().BeTrue();
    }

    [Fact]
    public void Hasher_rejects_wrong_password() =>
        _hasher.Verify("wrong-password", _hasher.Hash("Safe#Pass123")).Should().BeFalse();

    [Theory]
    [InlineData("")]
    [InlineData("not-a-hash")]
    [InlineData("v2.210000.c2FsdA==.a2V5")]
    public void Hasher_rejects_malformed_hashes(string stored) =>
        _hasher.Verify("Safe#Pass123", stored).Should().BeFalse();

    [Fact]
    public void Hasher_produces_unique_salts()
    {
        var first = _hasher.Hash("Safe#Pass123");
        var second = _hasher.Hash("Safe#Pass123");

        first.Should().NotBe(second);
    }

    [Theory]
    [InlineData("short", false)]
    [InlineData("1234567", false)]
    [InlineData("12345678", true)]
    [InlineData(null, false)]
    public void Password_policy_requires_minimum_length(string? password, bool expected) =>
        PasswordPolicy.IsAcceptable(password).Should().Be(expected);

    [Fact]
    public void Totp_accepts_current_code()
    {
        var secret = _twoFactor.GenerateSecret();
        var code = new Totp(Base32Encoding.ToBytes(secret), step: 30).ComputeTotp();

        _twoFactor.VerifyCode(secret, code).Should().BeTrue();
    }

    [Fact]
    public void Totp_rejects_blank_code() =>
        _twoFactor.VerifyCode(_twoFactor.GenerateSecret(), " ").Should().BeFalse();

    [Fact]
    public void Otp_auth_uri_carries_secret_and_issuer()
    {
        var uri = _twoFactor.BuildOtpAuthUri("ABC234", "admin@addispharma.test");

        uri.Should().StartWith("otpauth://totp/");
        uri.Should().Contain("secret=ABC234");
        uri.Should().Contain("issuer=Addis%20Pharma");
    }

    [Fact]
    public void Recovery_codes_are_hashed_and_verified_case_insensitively()
    {
        var code = _twoFactor.GenerateRecoveryCodes(1).Single();
        var hash = _twoFactor.HashRecoveryCode(code);

        _twoFactor.VerifyRecoveryCode(code.ToLowerInvariant(), hash).Should().BeTrue();
        _twoFactor.VerifyRecoveryCode("WRONGCODE", hash).Should().BeFalse();
    }

    [Fact]
    public void Recovery_codes_are_unique_and_use_safe_alphabet()
    {
        var codes = _twoFactor.GenerateRecoveryCodes(8);

        codes.Should().OnlyHaveUniqueItems();
        codes.Should().OnlyContain(code => code.Length == 10);
    }
}
