import type { DailyWeatherReading } from "../../types/weatherHistory";

type DailyValue = Exclude<keyof DailyWeatherReading, "date">;

export interface HistoryMetric {
  label: string;
  title: string;
  unit: string;
  digits: number;
  field: DailyValue;
  lowerField?: DailyValue;
  zeroBaseline?: boolean;
  showBars?: boolean;
}

export const historyMetrics: HistoryMetric[] = [
  {
    label: "Temperature",
    title: "Daily low and high",
    unit: "°F",
    digits: 1,
    field: "temperatureHigh",
    lowerField: "temperatureLow",
    showBars: true,
  },
  {
    label: "Rainfall",
    title: "Daily rainfall",
    unit: "in",
    digits: 2,
    field: "rainfall",
    zeroBaseline: true,
    showBars: true,
  },
  {
    label: "Wind speed",
    title: "Daily average wind speed",
    unit: "mph",
    digits: 1,
    field: "averageWindSpeed",
    zeroBaseline: true,
  },
  {
    label: "Wind gust",
    title: "Daily peak wind gust",
    unit: "mph",
    digits: 1,
    field: "peakWindGust",
    zeroBaseline: true,
  },
  {
    label: "Humidity",
    title: "Daily average humidity",
    unit: "%",
    digits: 1,
    field: "averageHumidity",
  },
  {
    label: "Dew point",
    title: "Daily average dew point",
    unit: "°F",
    digits: 1,
    field: "averageDewPoint",
  },
  {
    label: "Barometric pressure",
    title: "Daily average barometric pressure",
    unit: "inHg",
    digits: 2,
    field: "averagePressure",
  },
  {
    label: "UV index",
    title: "Daily peak UV index",
    unit: "",
    digits: 0,
    field: "peakUvIndex",
    zeroBaseline: true,
  },
  {
    label: "Solar radiation",
    title: "Daily peak solar radiation",
    unit: "W/m²",
    digits: 0,
    field: "peakSolarRadiation",
    zeroBaseline: true,
  },
];

export const formatReading = (value: number, metric: HistoryMetric) => {
  const number = Number(value.toFixed(metric.digits)).toLocaleString();
  const separator =
    metric.unit && metric.unit !== "°F" && metric.unit !== "%" ? " " : "";
  return `${number}${separator}${metric.unit}`;
};

export function historyScale(
  readings: DailyWeatherReading[],
  metric: HistoryMetric,
) {
  const measurement = readings.map((reading) => reading[metric.field]);
  const high = Math.max(...measurement, ...(metric.zeroBaseline ? [0] : []));
  const lowerField = metric.lowerField ?? metric.field;
  const low = Math.min(
    ...readings.map((reading) => reading[lowerField]),
    ...(metric.zeroBaseline ? [0] : []),
  );
  const precision = 10 ** -metric.digits;
  const step = Math.max(precision, (high - low) / 3);
  const magnitude = 10 ** Math.floor(Math.log10(step));
  const increment =
    [1, 2, 2.5, 5, 10]
      .map((multiple) => multiple * magnitude)
      .find(
        (candidate) =>
          candidate >= step &&
          (metric.digits !== 0 || Number.isInteger(candidate)),
      ) ?? 10 * magnitude;
  const bottom = Math.floor(low / increment) * increment;
  const ticks = [4, 3, 2, 1, 0].map((offset) =>
    Number((bottom + offset * increment).toFixed(metric.digits + 2)),
  );
  return {
    ticks,
    position: (value: number) =>
      (100 * (ticks[0] - value)) / (ticks[0] - ticks[4]),
  };
}
