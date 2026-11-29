using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Weather.UseCases.WeatherHistory.GetDailyWeatherHistory;
using Weather.UseCases.WeatherHistory.QueryWeatherHistory;

namespace Weather.Infrastructure.WeatherHistory;

public sealed class SqlDailyWeatherHistory(IDbContextFactory<WeatherHistoryContext> contexts) : IDailyWeatherHistory
{
    public async Task<(DateTimeOffset? First, DateTimeOffset? Last)> GetBoundsAsync(CancellationToken cancellationToken)
    {
        try
        {
            await using var db = await contexts.CreateDbContextAsync(cancellationToken);
            var first = await db.Readings.OrderBy(x => x.DateUtc).Select(x => (long?)x.DateUtc).FirstOrDefaultAsync(cancellationToken);
            if (first is null) return (null, null);
            var last = await db.Readings.OrderByDescending(x => x.DateUtc).Select(x => x.DateUtc).FirstAsync(cancellationToken);
            return (DateTimeOffset.FromUnixTimeMilliseconds(first.Value), DateTimeOffset.FromUnixTimeMilliseconds(last));
        }
        catch (Exception ex) when (ex is SqlException or InvalidOperationException or ArgumentException)
        { throw new DailyWeatherHistoryUnavailableException(); }
    }

    public async Task<IReadOnlyList<DailyWeatherReading>> GetReadingsAsync(
        DateOnly start, DateOnly end, TimeZoneInfo timeZone, CancellationToken cancellationToken)
    {
        try
        {
            await using var db = await contexts.CreateDbContextAsync(cancellationToken);
            var sqlZone = WeatherTimeZone.ToSqlServerId(timeZone.Id);
            var startLocal = start.ToDateTime(TimeOnly.MinValue);
            var endExclusive = end.AddDays(1).ToDateTime(TimeOnly.MinValue);
            // Bound the scan by the timestamp index, then compare exact local dates in SQL.
            var firstTimestamp = new DateTimeOffset(startLocal, TimeSpan.Zero).AddDays(-1).ToUnixTimeMilliseconds();
            var lastTimestamp = new DateTimeOffset(endExclusive, TimeSpan.Zero).AddDays(1).ToUnixTimeMilliseconds();
            var rows = await db.Readings.AsNoTracking()
                .Where(x => x.DateUtc >= firstTimestamp && x.DateUtc < lastTimestamp)
                .Select(x => new
                {
                    Day = EF.Functions.AtTimeZone(EF.Functions.AtTimeZone(x.Date, "UTC"), sqlZone).Date,
                    x.TempOut, x.DailyRain, x.WindSpeed, x.WindGust, x.HumidityOut,
                    x.DewPoint, x.BaromRel, x.Uv, x.SolarRadiation
                })
                .Where(x => x.Day >= startLocal && x.Day < endExclusive)
                .GroupBy(x => x.Day)
                .OrderBy(day => day.Key)
                .Select(day => new DailyWeatherReading(
                    DateOnly.FromDateTime(day.Key), day.Min(x => x.TempOut), day.Max(x => x.TempOut),
                    day.Max(x => x.DailyRain), day.Average(x => x.WindSpeed), day.Max(x => x.WindGust),
                    day.Average(x => x.HumidityOut), day.Average(x => x.DewPoint), day.Average(x => x.BaromRel),
                    day.Max(x => x.Uv), day.Max(x => x.SolarRadiation)))
                .ToListAsync(cancellationToken);
            return rows;
        }
        catch (Exception ex) when (ex is SqlException or InvalidOperationException or ArgumentException or WeatherHistoryQueryException)
        { throw new DailyWeatherHistoryUnavailableException(); }
    }
}
