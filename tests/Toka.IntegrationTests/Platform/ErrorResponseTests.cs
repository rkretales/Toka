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
}
