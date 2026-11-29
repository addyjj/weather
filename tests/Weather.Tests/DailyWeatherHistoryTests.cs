using System.Net;
using System.Net.Http.Json;
using Weather.UseCases.WeatherHistory.GetDailyWeatherHistory;
using Xunit;

namespace Weather.Tests;

public sealed class DailyWeatherHistoryTests(HistoryDatabase database) : IClassFixture<HistoryDatabase>
{
    [Fact]
    public async Task RestEndpointAggregatesStationDaysAndLeavesMissingDaysEmpty()
    {
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(45));
        await using var server = await HttpMcpServer.StartRestAsync(new Dictionary<string, string?>
        {
            ["ConnectionStrings__sql"] = database.ConnectionString,
            ["WeatherHistory__TimeZone"] = "America/Chicago",
            ["Ambient__ApiKey"] = "", ["Ambient__ApplicationKey"] = "",
            ["Https__RedirectEnabled"] = "false"
        }, timeout.Token);
        using var http = new HttpClient { BaseAddress = server.Endpoint };

        var result = await http.GetFromJsonAsync<DailyWeatherHistoryResult>(
            "/weather-history/daily?days=3&end=2026-01-02", timeout.Token);
        Assert.NotNull(result);
        Assert.Equal(new DateOnly(2025, 12, 31), result.StartDate);
        Assert.Equal(new DateOnly(2026, 1, 2), result.EndDate);
        Assert.Equal("America/Chicago", result.TimeZone);
        Assert.Equal(result.StartDate, result.FirstAvailableDate);
        Assert.Equal(new DateOnly(2026, 12, 31), result.LastAvailableDate);
        Assert.Collection(result.Readings,
            first =>
            {
                Assert.Equal(result.StartDate, first.Date);
                Assert.Equal(-4, first.TemperatureLow);
                Assert.Equal(50, first.TemperatureHigh);
                Assert.Equal(0.3, first.Rainfall, 5);
                Assert.Equal(1.5, first.AverageWindSpeed);
                Assert.Equal(5, first.PeakWindGust);
                Assert.Equal(41.5, first.AverageHumidity);
            },
            second =>
            {
                Assert.Equal(new DateOnly(2026, 1, 1), second.Date);
                Assert.Equal(68, second.TemperatureHigh);
            });

        var latest = await http.GetFromJsonAsync<DailyWeatherHistoryResult>("/weather-history/daily", timeout.Token);
        Assert.NotNull(latest);
        Assert.Equal(result.LastAvailableDate, latest.EndDate);
        Assert.Equal(latest.EndDate.AddDays(-6), latest.StartDate);

        using var invalid = await http.GetAsync("/weather-history/daily?days=31", timeout.Token);
        Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);
    }
}
