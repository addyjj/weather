using Xunit;

namespace Weather.Tests;

public sealed class McpHealthEndpointTests
{
    [Fact]
    public async Task LivenessSucceedsWithoutSqlOrAmbientConfiguration()
    {
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(30));
        await using var server = await HttpMcpServer.StartAsync(new Dictionary<string, string?>
        {
            ["ConnectionStrings__sql"] = "invalid-secret-connection",
            ["Ambient__ApiKey"] = "",
            ["Ambient__ApplicationKey"] = "",
            ["Ambient__DeviceMacAddress"] = ""
        }, timeout.Token);
        using var http = new HttpClient();
        var response = await http.GetAsync(new Uri(server.Endpoint, "/health"), timeout.Token);
        response.EnsureSuccessStatusCode();
        Assert.Equal("Healthy", await response.Content.ReadAsStringAsync(timeout.Token));
    }
}
