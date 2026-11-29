namespace Weather.UseCases.WeatherHistory.GetDailyWeatherHistory;

public sealed record DailyWeatherHistorySettings(string TimeZone);

public sealed class DailyWeatherHistoryUnavailableException : Exception;

public sealed class GetDailyWeatherHistoryHandler(
    IDailyWeatherHistory history, DailyWeatherHistorySettings settings, TimeProvider clock)
{
    public async Task<DailyWeatherHistoryResult> HandleAsync(
        GetDailyWeatherHistoryQuery query, CancellationToken cancellationToken)
    {
        TimeZoneInfo zone;
        try { zone = TimeZoneInfo.FindSystemTimeZoneById(settings.TimeZone); }
        catch (Exception ex) when (ex is TimeZoneNotFoundException or InvalidTimeZoneException)
        { throw new DailyWeatherHistoryUnavailableException(); }

        DateOnly InStationTime(DateTimeOffset instant) =>
            DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(instant, zone).DateTime);

        var (first, last) = await history.GetBoundsAsync(cancellationToken);
        DateOnly? firstDate = first is { } firstReading ? InStationTime(firstReading) : null;
        DateOnly? lastDate = last is { } lastReading ? InStationTime(lastReading) : null;
        var end = query.EndDate ?? lastDate ?? InStationTime(clock.GetUtcNow());
        var start = end.AddDays(1 - query.Days);
        var readings = lastDate is null || end < firstDate || start > lastDate
            ? []
            : await history.GetReadingsAsync(start, end, zone, cancellationToken);
        return new(start, end, settings.TimeZone, firstDate, lastDate, readings);
    }
}
