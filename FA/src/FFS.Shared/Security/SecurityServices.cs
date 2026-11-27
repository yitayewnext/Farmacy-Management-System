using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using OtpNet;

namespace FFS.Shared.Security;

public interface IPasswordHasher
{
    string Hash(string password);
    bool Verify(string password, string storedHash);
}

public sealed class Pbkdf2PasswordHasher : IPasswordHasher
{
    private const int Iterations = 210_000;
    private const int SaltSize = 16;
    private const int KeySize = 32;
    private const string Version = "v1";

    public string Hash(string password)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(password);

        var salt = RandomNumberGenerator.GetBytes(SaltSize);
        var key = Rfc2898DeriveBytes.Pbkdf2(
            password, salt, Iterations, HashAlgorithmName.SHA256, KeySize);

        return string.Join(
            '.',
            Version,
            Iterations.ToString(CultureInfo.InvariantCulture),
            Convert.ToBase64String(salt),
            Convert.ToBase64String(key));
    }

    public bool Verify(string password, string storedHash)
    {
        if (string.IsNullOrWhiteSpace(password) || string.IsNullOrWhiteSpace(storedHash))
        {
            return false;
        }

        var parts = storedHash.Split('.', 4);
        if (parts.Length != 4 || parts[0] != Version || !int.TryParse(parts[1], out var iterations))
        {
            return false;
        }

        try
        {
            var salt = Convert.FromBase64String(parts[2]);
            var expected = Convert.FromBase64String(parts[3]);
            var actual = Rfc2898DeriveBytes.Pbkdf2(
                password, salt, iterations, HashAlgorithmName.SHA256, expected.Length);

            return CryptographicOperations.FixedTimeEquals(actual, expected);
        }
        catch (FormatException)
        {
            return false;
        }
    }
}

public static class PasswordPolicy
{
    public const int MinimumLength = 8;

    public static bool IsAcceptable(string? password) => password is { Length: >= MinimumLength };
}

public interface ITwoFactorService
{
    string GenerateSecret();
    string BuildOtpAuthUri(string secret, string email, string issuer = "FFS");
    bool VerifyCode(string secret, string code);
    IReadOnlyList<string> GenerateRecoveryCodes(int count = 8);
    string HashRecoveryCode(string code);
    bool VerifyRecoveryCode(string code, string storedHash);
}

public sealed class TwoFactorService : ITwoFactorService
{
    private const int CodeStepSeconds = 30;
    private const string RecoveryAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private const int RecoveryCodeLength = 10;

    public string GenerateSecret() =>
        Base32Encoding.ToString(KeyGeneration.GenerateRandomKey(20));

    public string BuildOtpAuthUri(string secret, string email, string issuer = "Addis Pharma")
    {
        var label = Uri.EscapeDataString($"{issuer}:{email}");
        var issuerParam = Uri.EscapeDataString(issuer);
        return $"otpauth://totp/{label}?secret={secret}&issuer={issuerParam}&algorithm=SHA1&digits=6&period={CodeStepSeconds}";
    }

    public bool VerifyCode(string secret, string code)
    {
        if (string.IsNullOrWhiteSpace(secret) || string.IsNullOrWhiteSpace(code))
        {
            return false;
        }

        var normalized = code.Replace(" ", string.Empty, StringComparison.Ordinal);
        var totp = new Totp(Base32Encoding.ToBytes(secret), step: CodeStepSeconds);
        return totp.VerifyTotp(normalized, out _, new VerificationWindow(1, 1));
    }

    public IReadOnlyList<string> GenerateRecoveryCodes(int count = 8)
    {
        var codes = new List<string>(count);
        for (var i = 0; i < count; i++)
        {
            var buffer = new char[RecoveryCodeLength];
            for (var position = 0; position < buffer.Length; position++)
            {
                buffer[position] = RecoveryAlphabet[RandomNumberGenerator.GetInt32(RecoveryAlphabet.Length)];
            }

            codes.Add(new string(buffer));
        }

        return codes;
    }

    public string HashRecoveryCode(string code)
    {
        var normalized = Normalize(code);
        var salt = RandomNumberGenerator.GetBytes(16);
        var hash = Rfc2898DeriveBytes.Pbkdf2(
            normalized, salt, 120_000, HashAlgorithmName.SHA256, 32);

        return $"v1.{Convert.ToBase64String(salt)}.{Convert.ToBase64String(hash)}";
    }

    public bool VerifyRecoveryCode(string code, string storedHash)
    {
        var parts = storedHash.Split('.', 3);
        if (parts.Length != 3 || parts[0] != "v1")
        {
            return false;
        }

        try
        {
            var salt = Convert.FromBase64String(parts[1]);
            var expected = Convert.FromBase64String(parts[2]);
            var actual = Rfc2898DeriveBytes.Pbkdf2(
                Normalize(code), salt, 120_000, HashAlgorithmName.SHA256, expected.Length);

            return CryptographicOperations.FixedTimeEquals(actual, expected);
        }
        catch (FormatException)
        {
            return false;
        }
    }

    private static string Normalize(string code) =>
        Encoding.UTF8.GetString(
            Encoding.UTF8.GetBytes(code.Replace(" ", string.Empty, StringComparison.Ordinal).ToUpperInvariant()));
}
