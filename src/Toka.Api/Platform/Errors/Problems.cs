using Toka.Api.Platform.Security;

namespace Toka.Api.Platform.Errors;

/// <summary>
/// Builds RFC 9457 problem responses with a stable machine-readable <c>code</c> extension, so
/// clients branch on <c>code</c> rather than on human-readable titles.
/// </summary>
public static class Problems
{
    public static IResult Problem(int status, string code, string title, string? detail = null, IDictionary<string, object?>? extensions = null)
    {
        var all = new Dictionary<string, object?>(extensions ?? new Dictionary<string, object?>()) { ["code"] = code };
        return TypedResults.Problem(statusCode: status, title: title, detail: detail, extensions: all);
    }

    public static IResult Validation(IDictionary<string, string[]> errors) =>
        TypedResults.ValidationProblem(errors, title: "The request is not valid.", extensions: new Dictionary<string, object?> { ["code"] = "validation.failed" });

    public static IResult Validation(string field, string message) =>
        Validation(new Dictionary<string, string[]> { [field] = [message] });

    public static IResult NotFound(string code, string title) => Problem(StatusCodes.Status404NotFound, code, title);

    public static IResult Conflict(string code, string title, string? detail = null, IDictionary<string, object?>? extensions = null) =>
        Problem(StatusCodes.Status409Conflict, code, title, detail, extensions);

    internal static IResult CsrfHeaderMissing() =>
        Problem(StatusCodes.Status400BadRequest, "csrf.header_missing", "Missing request header.",
            $"State-changing requests must send the {CsrfHeader.Name} header.");
}
