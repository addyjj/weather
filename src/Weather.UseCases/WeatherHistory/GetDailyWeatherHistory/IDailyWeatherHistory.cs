namespace Weather.UseCases.WeatherHistory.GetDailyWeatherHistory;

public interface IDailyWeatherHistory
{
    Task<(DateTimeOffset? First, DateTimeOffset? Last)> GetBoundsAsync(CancellationToken cancellationToken);

    Task<IReadOnlyList<DailyWeatherReading>> GetReadingsAsync(
        DateOnly start, DateOnly end, TimeZoneInfo timeZone, CancellationToken cancellationToken);
}
