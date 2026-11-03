namespace Toka.IntegrationTests.Infrastructure;

/// <summary>The RFC 9457 fields tests assert on, plus Tōka's <c>code</c> extension.</summary>
public sealed record ProblemBody(
    string? Type,
    string? Title,
    int? Status,
    string? Detail,
    string? Code,
    Dictionary<string, string[]>? Errors);
