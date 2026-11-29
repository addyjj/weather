namespace Weather.UseCases.WeatherHistory.GetDailyWeatherHistory;

public sealed record DailyWeatherHistoryResult(
    DateOnly StartDate, DateOnly EndDate, string TimeZone,
    DateOnly? FirstAvailableDate, DateOnly? LastAvailableDate,
    IReadOnlyList<DailyWeatherReading> Readings);

public sealed record DailyWeatherReading(
    DateOnly Date, double TemperatureLow, double TemperatureHigh, double Rainfall,
    double AverageWindSpeed, double PeakWindGust, double AverageHumidity,
    double AverageDewPoint, double AveragePressure, int PeakUvIndex, double PeakSolarRadiation);
