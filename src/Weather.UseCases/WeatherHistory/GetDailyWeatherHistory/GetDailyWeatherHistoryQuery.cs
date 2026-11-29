namespace Weather.UseCases.WeatherHistory.GetDailyWeatherHistory;

public sealed record GetDailyWeatherHistoryQuery(int Days, DateOnly? EndDate);
