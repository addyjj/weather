import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Meta, StoryObj } from "@storybook/react-vite";
import type { DailyWeatherHistory } from "../../types/weatherHistory";
import { WeatherHistoryPanel } from "./WeatherHistoryPanel";

const history: DailyWeatherHistory = {
  startDate: "2026-11-09",
  endDate: "2026-11-15",
  timeZone: "America/Chicago",
  firstAvailableDate: "2026-10-09",
  lastAvailableDate: "2026-11-15",
  readings: [60, 56, 63, 54, 51, 58, 62].map((temperatureHigh, index) => ({
    date: `2026-11-${String(9 + index).padStart(2, "0")}`,
    temperatureLow: temperatureHigh - 11,
    temperatureHigh,
    rainfall: index === 3 ? 0.42 : 0,
    averageWindSpeed: 4 + index,
    peakWindGust: 12 + index,
    averageHumidity: 65 + index,
    averageDewPoint: 44,
    averagePressure: 30.01 + index / 100,
    peakUvIndex: 3,
    peakSolarRadiation: 380,
  })),
};

const meta = { component: WeatherHistoryPanel } satisfies Meta<
  typeof WeatherHistoryPanel
>;
export default meta;
type Story = StoryObj<typeof meta>;

export const DailyReadings: Story = {
  decorators: [
    (Story) => {
      const client = new QueryClient({
        defaultOptions: { queries: { refetchOnWindowFocus: false } },
      });
      for (const days of [7, 14, 30]) {
        client.setQueryData(["weatherHistory", days, ""], {
          ...history,
          startDate:
            days === 7
              ? "2026-11-09"
              : days === 14
                ? "2026-11-02"
                : "2026-10-17",
        });
      }
      return (
        <QueryClientProvider client={client}>
          <Story />
        </QueryClientProvider>
      );
    },
  ],
};
