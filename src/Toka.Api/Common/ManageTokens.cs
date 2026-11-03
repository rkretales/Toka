using System.Security.Cryptography;
using System.Text;

namespace Toka.Api.Common;

/// <summary>
/// Manage Link tokens (ADR 0006): 256 random bits sent to the guest; only the SHA-256 hash is
/// stored, so a database leak does not leak working links.
/// </summary>
public static class ManageTokens
{
    public static (string Token, string Hash) Issue()
    {
        var token = Base64UrlEncode(RandomNumberGenerator.GetBytes(32));
        return (token, Hash(token));
    }

    public static string Hash(string token) => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(token)));

    private static string Base64UrlEncode(byte[] bytes) =>
        Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');
}
