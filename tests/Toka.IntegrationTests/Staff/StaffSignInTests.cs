using Toka.IntegrationTests.Infrastructure;

namespace Toka.IntegrationTests.Staff;

public sealed class StaffSignInTests(TokaApiFactory api) : IClassFixture<TokaApiFactory>
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Staff_endpoints_reject_anonymous_callers_with_401_problem()
    {
        var response = await api.CreateApiClient().GetAsync("/api/staff/me", Ct);

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        response.Content.Headers.ContentType?.MediaType.ShouldBe("application/problem+json");
    }

    [Theory]
    [InlineData("manager", "Manager")]
    [InlineData("host", "Host")]
    [InlineData("kitchen", "Kitchen")]
    public async Task Demo_login_signs_in_as_the_demo_user_for_that_role(string slug, string expectedRole)
    {
        var client = api.CreateApiClient();

        var login = await client.PostAsync($"/api/staff/demo-login/{slug}", null, Ct);
        login.StatusCode.ShouldBe(HttpStatusCode.NoContent);

        var me = await client.GetFromJsonAsync<Me>("/api/staff/me", Ct);
        me.ShouldNotBeNull();
        me.Role.ShouldBe(expectedRole);
        me.Name.ShouldNotBeNullOrWhiteSpace();
    }

    [Fact]
    public async Task Password_login_with_correct_credentials_signs_in()
    {
        var client = api.CreateApiClient();

        var login = await client.PostAsJsonAsync("/api/staff/login",
            new { email = TokaApiFactory.ManagerEmail, password = TokaApiFactory.StaffPassword }, Ct);

        login.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await client.GetFromJsonAsync<Me>("/api/staff/me", Ct))!.Role.ShouldBe("Manager");
    }

    [Fact]
    public async Task Password_login_with_wrong_password_is_rejected_without_saying_which_part_was_wrong()
    {
        var response = await api.CreateApiClient().PostAsJsonAsync("/api/staff/login",
            new { email = TokaApiFactory.ManagerEmail, password = "not-the-password" }, Ct);

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        var problem = await response.Content.ReadFromJsonAsync<ProblemBody>(Ct);
        problem!.Code.ShouldBe("auth.invalid_credentials");
    }

    [Fact]
    public async Task Logout_ends_the_session()
    {
        var client = await api.CreateStaffClientAsync(StaffRole.Host);

        (await client.PostAsync("/api/staff/logout", null, Ct)).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        (await client.GetAsync("/api/staff/me", Ct)).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Host_cannot_list_staff_users()
    {
        var client = await api.CreateStaffClientAsync(StaffRole.Host);

        var response = await client.GetAsync("/api/staff/users", Ct);

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        response.Content.Headers.ContentType?.MediaType.ShouldBe("application/problem+json");
    }

    [Fact]
    public async Task Manager_can_list_staff_users()
    {
        var client = await api.CreateStaffClientAsync(StaffRole.Manager);

        var users = await client.GetFromJsonAsync<List<Me>>("/api/staff/users", Ct);

        users.ShouldNotBeNull();
        users.Select(u => u.Role).Order().ShouldBe(["Host", "Kitchen", "Manager"]);
    }

    [Fact]
    public async Task State_changing_requests_without_the_csrf_header_are_rejected()
    {
        var client = api.CreateClient();

        var response = await client.PostAsync("/api/staff/demo-login/manager", null, Ct);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadFromJsonAsync<ProblemBody>(Ct))!.Code.ShouldBe("csrf.header_missing");
    }

    [Fact]
    public async Task Demo_login_does_not_exist_when_demo_mode_is_off()
    {
        using var noDemo = api.WithSettings(("Demo:Enabled", "false"));

        var response = await noDemo.CreateApiClient().PostAsync("/api/staff/demo-login/manager", null, Ct);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    private sealed record Me(string Name, string Email, string Role);
}
