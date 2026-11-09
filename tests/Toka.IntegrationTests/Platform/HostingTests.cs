using Toka.IntegrationTests.Infrastructure;

namespace Toka.IntegrationTests.Platform;

public sealed class HostingTests(TokaApiFactory api) : IClassFixture<TokaApiFactory>
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Responses_carry_the_security_headers()
    {
        var response = await api.CreateClient().GetAsync("/api/restaurant", Ct);

        response.Headers.GetValues("X-Content-Type-Options").ShouldBe(["nosniff"]);
        response.Headers.GetValues("Referrer-Policy").ShouldBe(["strict-origin-when-cross-origin"]);
        response.Headers.GetValues("X-Frame-Options").ShouldBe(["DENY"]);
    }

    [Fact]
    public async Task Json_is_compressed_for_clients_that_accept_it()
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/restaurant");
        request.Headers.AcceptEncoding.ParseAdd("br");

        var response = await api.CreateClient().SendAsync(request, Ct);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        response.Content.Headers.ContentEncoding.ShouldBe(["br"]);
    }

    [Fact]
    public async Task An_unknown_api_path_is_a_problem_not_the_web_app()
    {
        var response = await api.CreateClient().GetAsync("/api/not-a-route", Ct);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        response.Content.Headers.ContentType!.MediaType.ShouldBe("application/problem+json");
    }

    [Fact]
    public async Task The_restaurant_facts_say_whether_demo_logins_exist()
    {
        var restaurant = await api.CreateClient().GetFromJsonAsync<System.Text.Json.JsonElement>("/api/restaurant", Ct);

        restaurant.GetProperty("demo").GetBoolean().ShouldBeTrue();
    }

    [Fact]
    public async Task The_api_describes_itself_with_openapi()
    {
        var response = await api.CreateClient().GetAsync("/openapi/v1.json", Ct);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await response.Content.ReadAsStringAsync(Ct)).ShouldContain("/api/catering/enquiries");
    }
}
