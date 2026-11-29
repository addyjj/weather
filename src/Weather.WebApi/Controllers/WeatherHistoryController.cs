using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Mvc;
using Weather.UseCases.WeatherHistory.GetDailyWeatherHistory;

namespace Weather.WebApi.Controllers;

[ApiController]
[Route("weather-history")]
public sealed class WeatherHistoryController(GetDailyWeatherHistoryHandler history) : ControllerBase
{
    [HttpGet("daily")]
    public async Task<ActionResult<DailyWeatherHistoryResult>> GetDailyAsync(
        [FromQuery, Range(1, 30)] int days = 7, [FromQuery] DateOnly? end = null,
        CancellationToken cancellationToken = default)
    {
        if (end < DateOnly.MinValue.AddDays(days) || end > DateOnly.MaxValue.AddDays(-2))
            return BadRequest("The end date is outside the supported range.");

        try { return Ok(await history.HandleAsync(new(days, end), cancellationToken)); }
        catch (DailyWeatherHistoryUnavailableException)
        { return Problem(statusCode: StatusCodes.Status503ServiceUnavailable, title: "Weather history unavailable"); }
    }
}
