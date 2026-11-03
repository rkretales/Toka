using System.Security.Cryptography;

namespace Toka.Api.Common;

/// <summary>
/// Short references guests can read out on the phone, such as TK-7KQ2MN: six characters from an
/// alphabet without look-alikes (no 0/O, 1/I), about a billion values per prefix.
/// </summary>
public static class References
{
    private const string Alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

    public static string New(string prefix) =>
        prefix + "-" + string.Create(6, 0, (chars, _) =>
        {
            for (var i = 0; i < chars.Length; i++)
            {
                chars[i] = Alphabet[RandomNumberGenerator.GetInt32(Alphabet.Length)];
            }
        });
}
