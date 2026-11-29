import { useId, type ReactNode } from "react";
import { OutdoorTempPanel, Panel, WindSpeedPanel } from "../../components";
import type { LatestData } from "../../types/device";

type HomeProps = {
  data?: LatestData | null;
  isLoading: boolean;
  error: Error | null;
  history?: ReactNode;
};

export function Home({ data, isLoading, error, history }: HomeProps) {
  const currentHeading = useId();
  return (
    <main className="p-4">
      <section aria-labelledby={currentHeading}>
        <h2
          id={currentHeading}
          className="mb-4 text-2xl font-bold tracking-tight"
        >
          Current conditions
        </h2>
        {isLoading && <p role="status">Loading weather data...</p>}
        {error && <p role="alert">Error loading data: {error.message}</p>}
        {!data && !isLoading && !error && (
          <p role="status">No weather stations found.</p>
        )}
        {data && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <OutdoorTempPanel
                temperature={data.tempOut}
                feelsLike={data.feelsLike}
              />
              <WindSpeedPanel
                gust={data.windGust}
                speed={data.windSpeed}
                directionDegrees={data.windDir}
              />
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <Panel className="!p-3" title="Precipitation (24h)">
                {data.dailyRain} inches
              </Panel>
              <Panel className="!p-3" title="Dew Point">
                {data.dewPoint}°
              </Panel>
              <Panel className="!p-3" title="Humidity">
                {data.humidityOut}%
              </Panel>
              <Panel className="!p-3" title="Barometer">
                {data.baromRel} inHg
              </Panel>
              <Panel className="!p-3" title="UV Index">
                {data.uvIndex}
              </Panel>
              <Panel className="!p-3" title="Solar Radiation">
                {data.solarRadiation} W/m²
              </Panel>
            </div>
          </>
        )}
      </section>
      {history}
    </main>
  );
}
