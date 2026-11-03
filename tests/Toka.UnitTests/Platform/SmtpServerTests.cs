using Toka.Api.Platform.Email;

namespace Toka.UnitTests.Platform;

public sealed class SmtpServerTests
{
    [Fact]
    public void Reads_the_mailpit_connection_aspire_gives()
    {
        var server = SmtpServer.Parse("Endpoint=smtp://localhost:1025");

        server!.Endpoint.Port.ShouldBe(1025);
        server.Username.ShouldBeNull();
    }

    [Fact]
    public void Reads_a_provider_with_credentials()
    {
        var server = SmtpServer.Parse("Endpoint=smtps://smtp.example.com:465;Username=toka;Password=s3cret=");

        server!.Endpoint.Scheme.ShouldBe("smtps");
        server.Username.ShouldBe("toka");
        server.Password.ShouldBe("s3cret=");
    }

    [Fact]
    public void Nothing_configured_is_no_server()
    {
        SmtpServer.Parse(null).ShouldBeNull();
        SmtpServer.Parse("Host=nowhere").ShouldBeNull();
    }
}
