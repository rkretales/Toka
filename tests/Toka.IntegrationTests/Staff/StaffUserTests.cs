using System.Text.RegularExpressions;
using Toka.IntegrationTests.Infrastructure;

namespace Toka.IntegrationTests.Staff;

public sealed partial class StaffUserTests(TokaApiFactory api) : IClassFixture<TokaApiFactory>
{
    private const string NewPassword = "Lantern-and-cedar-42";

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task An_invited_user_sets_a_password_from_the_email_and_signs_in_with_their_role()
    {
        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);

        var invite = await manager.PostAsJsonAsync("/api/staff/users", new { name = "Mika Laine", email = "mika@toka.test", role = "Host" }, Ct);

        invite.StatusCode.ShouldBe(HttpStatusCode.Created);
        var link = SetPasswordLink().Match(api.Emails.SentTo("mika@toka.test").ShouldHaveSingleItem().Body);
        link.Success.ShouldBeTrue();
        var set = await api.CreateApiClient().PostAsJsonAsync("/api/staff/set-password", new { email = Uri.UnescapeDataString(link.Groups["email"].Value), token = link.Groups["token"].Value, password = NewPassword }, Ct);
        set.StatusCode.ShouldBe(HttpStatusCode.NoContent);

        var mika = await SignInAsync("mika@toka.test", NewPassword);
        (await mika.GetFromJsonAsync<MeBody>("/api/staff/me", Ct))!.Role.ShouldBe("Host");
        var users = await manager.GetFromJsonAsync<List<UserRow>>("/api/staff/users", Ct);
        var row = users!.Single(u => u.Email == "mika@toka.test");
        (row.Name, row.Role, row.Disabled, row.Invited).ShouldBe(("Mika Laine", "Host", false, false));
    }

    [Fact]
    public async Task A_link_can_set_a_password_only_once()
    {
        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);
        await manager.PostAsJsonAsync("/api/staff/users", new { name = "Once Only", email = "once@toka.test", role = "Kitchen" }, Ct);
        var link = SetPasswordLink().Match(api.Emails.SentTo("once@toka.test")[^1].Body);
        var body = new { email = "once@toka.test", token = link.Groups["token"].Value, password = NewPassword };
        (await api.CreateApiClient().PostAsJsonAsync("/api/staff/set-password", body, Ct)).EnsureSuccessStatusCode();

        var again = await api.CreateApiClient().PostAsJsonAsync("/api/staff/set-password", body with { password = "Another-long-pass-7" }, Ct);

        again.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await again.Content.ReadFromJsonAsync<ProblemBody>(Ct))!.Code.ShouldBe("auth.invalid_token");
    }

    [Fact]
    public async Task A_manager_changes_a_role_and_disables_and_restores_an_account()
    {
        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);
        var id = await InviteAndActivateAsync(manager, "Rui Costa", "rui@toka.test", "Host");
        var rui = await SignInAsync("rui@toka.test", NewPassword);

        (await manager.PutAsJsonAsync($"/api/staff/users/{id}/role", new { role = "Kitchen" }, Ct)).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await manager.PostAsync($"/api/staff/users/{id}/disable", null, Ct)).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        var refused = await api.CreateApiClient().PostAsJsonAsync("/api/staff/login", new { email = "rui@toka.test", password = NewPassword }, Ct);
        refused.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await refused.Content.ReadFromJsonAsync<ProblemBody>(Ct))!.Code.ShouldBe("auth.disabled");
        api.Clock.Advance(TimeSpan.FromMinutes(2)); // past the session check interval
        (await rui.GetAsync("/api/staff/me", Ct)).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);

        (await manager.PostAsync($"/api/staff/users/{id}/enable", null, Ct)).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        var back = await SignInAsync("rui@toka.test", NewPassword);
        (await back.GetFromJsonAsync<MeBody>("/api/staff/me", Ct))!.Role.ShouldBe("Kitchen");
    }

    [Fact]
    public async Task A_lost_or_spoilt_invitation_can_be_sent_again()
    {
        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);
        var invite = await manager.PostAsJsonAsync("/api/staff/users", new { name = "Ola Berg", email = "ola@toka.test", role = "Host" }, Ct);
        var id = (await invite.Content.ReadFromJsonAsync<IdBody>(Ct))!.Id;
        (await manager.PutAsJsonAsync($"/api/staff/users/{id}/role", new { role = "Kitchen" }, Ct)).EnsureSuccessStatusCode(); // spoils the first link
        var first = SetPasswordLink().Match(api.Emails.SentTo("ola@toka.test")[0].Body).Groups["token"].Value;

        (await manager.PostAsync($"/api/staff/users/{id}/invitation", null, Ct)).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        var second = SetPasswordLink().Match(api.Emails.SentTo("ola@toka.test")[^1].Body).Groups["token"].Value;
        (await api.CreateApiClient().PostAsJsonAsync("/api/staff/set-password", new { email = "ola@toka.test", token = first, password = NewPassword }, Ct)).StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await api.CreateApiClient().PostAsJsonAsync("/api/staff/set-password", new { email = "ola@toka.test", token = second, password = NewPassword }, Ct)).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await manager.PostAsync($"/api/staff/users/{id}/invitation", null, Ct)).StatusCode.ShouldBe(HttpStatusCode.Conflict); // active now
    }

    [Fact]
    public async Task The_demo_keeps_its_own_accounts_and_invites_only_example_addresses()
    {
        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);
        var lena = (await manager.GetFromJsonAsync<List<UserRow>>("/api/staff/users", Ct))!.Single(u => u.Email == "lena.fischer@toka.test");

        var change = await manager.PostAsync($"/api/staff/users/{lena.Id}/disable", null, Ct);
        var stranger = await manager.PostAsJsonAsync("/api/staff/users", new { name = "Stranger", email = "someone@gmail.com", role = "Host" }, Ct);

        change.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await change.Content.ReadFromJsonAsync<ProblemBody>(Ct))!.Code.ShouldBe("staff.demo_user");
        stranger.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        // A subdomain of an example domain is still an example address.
        (await manager.PostAsJsonAsync("/api/staff/users", new { name = "Sub Domain", email = "sub.domain@test.example.com", role = "Host" }, Ct)).StatusCode.ShouldBe(HttpStatusCode.Created);
    }

    [Fact]
    public async Task A_manager_cannot_lock_themselves_out()
    {
        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);
        var me = (await manager.GetFromJsonAsync<List<UserRow>>("/api/staff/users", Ct))!.Single(u => u.Email == "aiko.mori@toka.test");

        var demote = await manager.PutAsJsonAsync($"/api/staff/users/{me.Id}/role", new { role = "Host" }, Ct);
        var disable = await manager.PostAsync($"/api/staff/users/{me.Id}/disable", null, Ct);

        demote.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await demote.Content.ReadFromJsonAsync<ProblemBody>(Ct))!.Code.ShouldBe("staff.own_account");
        disable.StatusCode.ShouldBe(HttpStatusCode.Conflict);
    }

    [Fact]
    public async Task Only_managers_manage_users_and_an_address_is_used_once()
    {
        var host = await api.CreateStaffClientAsync(StaffRole.Host);
        (await host.PostAsJsonAsync("/api/staff/users", new { name = "Nope", email = "nope@toka.test", role = "Host" }, Ct)).StatusCode.ShouldBe(HttpStatusCode.Forbidden);

        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);
        var duplicate = await manager.PostAsJsonAsync("/api/staff/users", new { name = "Lena Again", email = "lena.fischer@toka.test", role = "Host" }, Ct);
        duplicate.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await duplicate.Content.ReadFromJsonAsync<ProblemBody>(Ct))!.Code.ShouldBe("staff.email_taken");
    }

    private async Task<Guid> InviteAndActivateAsync(HttpClient manager, string name, string email, string role)
    {
        var invite = await manager.PostAsJsonAsync("/api/staff/users", new { name, email, role }, Ct);
        invite.EnsureSuccessStatusCode();
        var link = SetPasswordLink().Match(api.Emails.SentTo(email)[^1].Body);
        (await api.CreateApiClient().PostAsJsonAsync("/api/staff/set-password", new { email, token = link.Groups["token"].Value, password = NewPassword }, Ct)).EnsureSuccessStatusCode();
        return (await invite.Content.ReadFromJsonAsync<IdBody>(Ct))!.Id;
    }

    private async Task<HttpClient> SignInAsync(string email, string password)
    {
        var client = api.CreateApiClient();
        (await client.PostAsJsonAsync("/api/staff/login", new { email, password }, Ct)).EnsureSuccessStatusCode();
        return client;
    }

    [GeneratedRegex(@"/staff/set-password#email=(?<email>[^&\s]+)&token=(?<token>[A-Za-z0-9_-]+)")]
    private static partial Regex SetPasswordLink();

    private sealed record IdBody(Guid Id);

    private sealed record MeBody(string Name, string Email, string Role);

    private sealed record UserRow(Guid Id, string Name, string Email, string Role, bool Disabled, bool Invited);
}
