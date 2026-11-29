import type { DailyWeatherHistory } from "../types/weatherHistory";
import { API_BASE_URL } from "./apiConfig";

export async function fetchWeatherHistory(
  days: number,
  endDate: string,
  signal: AbortSignal,
): Promise<DailyWeatherHistory> {
  const query = new URLSearchParams({ days: String(days) });
  if (endDate) query.set("end", endDate);
  const response = await fetch(
    `${API_BASE_URL}/weather-history/daily?${query}`,
    {
      signal,
    },
  );
  if (!response.ok) throw new Error("Weather history is unavailable.");
  return response.json();
}
