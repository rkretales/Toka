using Toka.IntegrationTests.Infrastructure;

namespace Toka.IntegrationTests.Platform;

public sealed class ErrorResponseTests(TokaApiFactory api) : IClassFixture<TokaApiFactory>
{
    [Fact]
    public async Task Health_endpoint_reports_healthy_when_the_database_is_reachable()
    {
        var response = await api.CreateClient().GetAsync("/health", TestContext.Current.CancellationToken);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Unknown_api_route_returns_problem_details()
    {
        var response = await api.CreateClient().GetAsync("/api/no-such-thing", TestContext.Current.CancellationToken);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        response.Content.Headers.ContentType?.MediaType.ShouldBe("application/problem+json");
        var problem = await response.Content.ReadFromJsonAsync<ProblemBody>(TestContext.Current.CancellationToken);
        problem.ShouldNotBeNull();
        problem.Status.ShouldBe(404);
        problem.Title.ShouldNotBeNullOrWhiteSpace();
        problem.Code.ShouldBe("http.not_found");
    }

    [Fact]
    public async Task A_body_that_cannot_be_read_is_a_client_error_not_a_server_error()
    {
        // An empty date cannot become a DateOnly: the framework refuses to bind the body.
        var response = await api.CreateApiClient().PostAsJsonAsync("/api/catering/enquiries", new { eventDate = "", startTime = "12:00", guests = 20 }, TestContext.Current.CancellationToken);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        var problem = await response.Content.ReadFromJsonAsync<ProblemBody>(TestContext.Current.CancellationToken);
        problem.ShouldNotBeNull();
        problem.Code.ShouldBe("request.unreadable");
    }
}
