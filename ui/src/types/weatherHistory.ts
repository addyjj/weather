export interface DailyWeatherReading {
  date: string;
  temperatureLow: number;
  temperatureHigh: number;
  rainfall: number;
  averageWindSpeed: number;
  peakWindGust: number;
  averageHumidity: number;
  averageDewPoint: number;
  averagePressure: number;
  peakUvIndex: number;
  peakSolarRadiation: number;
}

export interface DailyWeatherHistory {
  startDate: string;
  endDate: string;
  timeZone: string;
  firstAvailableDate: string | null;
  lastAvailableDate: string | null;
  readings: DailyWeatherReading[];
}
