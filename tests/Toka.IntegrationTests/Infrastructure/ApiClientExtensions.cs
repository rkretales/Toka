using Microsoft.AspNetCore.Mvc.Testing;
using Toka.Api.Platform.Security;

namespace Toka.IntegrationTests.Infrastructure;

public static class ApiClientExtensions
{
    /// <summary>A client that behaves like the Tōka web app: it keeps cookies and sends the CSRF header.</summary>
    public static HttpClient CreateApiClient(this WebApplicationFactory<Program> factory)
    {
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add(CsrfHeader.Name, CsrfHeader.Value);
        return client;
    }

    /// <summary>A client signed in as the demo User for <paramref name="role"/>.</summary>
    public static async Task<HttpClient> CreateStaffClientAsync(this WebApplicationFactory<Program> factory, StaffRole role)
    {
        var client = factory.CreateApiClient();
        var response = await client.PostAsync($"/api/staff/demo-login/{role.ToString().ToLowerInvariant()}", null);
        response.EnsureSuccessStatusCode();
        return client;
    }

    /// <summary>A copy of the API with extra configuration, sharing the same database.</summary>
    public static WebApplicationFactory<Program> WithSettings(this WebApplicationFactory<Program> factory, params (string Key, string Value)[] settings) =>
        factory.WithWebHostBuilder(builder =>
        {
            foreach (var (key, value) in settings)
            {
                builder.UseSetting(key, value);
            }
        });
}
