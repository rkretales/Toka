using System.Security.Claims;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.SignalR;
using Toka.Api.Platform;

namespace Toka.UnitTests.Platform;

public sealed class HubSessionsTests
{
    [Fact]
    public void Ending_a_users_sessions_closes_each_of_their_connections_and_no_one_elses()
    {
        var sessions = new HubSessions();
        var rui = Guid.NewGuid();
        var lena = Guid.NewGuid();
        var floor = new FakeConnection("a");
        var kitchen = new FakeConnection("b");
        var other = new FakeConnection("c");
        sessions.Add(rui, floor);
        sessions.Add(rui, kitchen);
        sessions.Add(lena, other);

        sessions.EndFor(rui).ShouldBe(2);

        floor.Aborted.ShouldBeTrue();
        kitchen.Aborted.ShouldBeTrue();
        other.Aborted.ShouldBeFalse();
        sessions.EndFor(rui).ShouldBe(0);
    }

    [Fact]
    public void A_closed_connection_is_forgotten()
    {
        var sessions = new HubSessions();
        var rui = Guid.NewGuid();
        var connection = new FakeConnection("a");
        sessions.Add(rui, connection);

        sessions.Remove(rui, "a");

        sessions.EndFor(rui).ShouldBe(0);
        connection.Aborted.ShouldBeFalse();
    }

    private sealed class FakeConnection(string id) : HubCallerContext
    {
        public bool Aborted { get; private set; }

        public override string ConnectionId => id;

        public override string? UserIdentifier => null;

        public override ClaimsPrincipal? User => null;

        public override IDictionary<object, object?> Items { get; } = new Dictionary<object, object?>();

        public override IFeatureCollection Features { get; } = new FeatureCollection();

        public override CancellationToken ConnectionAborted => CancellationToken.None;

        public override void Abort() => Aborted = true;
    }
}
