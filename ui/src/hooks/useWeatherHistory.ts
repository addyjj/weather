import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { fetchWeatherHistory } from "../services/weatherHistoryApi";

export function useWeatherHistory(days: number, endDate: string) {
  return useQuery({
    queryKey: ["weatherHistory", days, endDate],
    queryFn: ({ signal }) => fetchWeatherHistory(days, endDate, signal),
    placeholderData: keepPreviousData,
    retry: 1,
    staleTime: 60_000,
  });
}
