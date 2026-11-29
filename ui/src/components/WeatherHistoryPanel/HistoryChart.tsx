import type { DailyWeatherHistory } from "../../types/weatherHistory";
import { parseDay } from "./historyDates";
import {
  formatReading,
  historyScale,
  type HistoryMetric,
} from "./historyMetrics";

export function HistoryChart({
  history,
  metric,
}: {
  history: DailyWeatherHistory;
  metric: HistoryMetric;
}) {
  const { ticks, position } = historyScale(history.readings, metric);
  const start = parseDay(history.startDate);
  const dayCount = parseDay(history.endDate).diff(start, "days").days + 1;
  const readings = new Map(
    history.readings.map((reading) => [reading.date, reading]),
  );

  return (
    <div role="group" aria-label={`${metric.title} by date`} className="h-full">
      <div className="relative h-full font-mono text-[11px] text-slate-500 sm:text-xs dark:text-slate-400">
        <div
          className="absolute inset-x-0 top-0 bottom-6 flex flex-col justify-between"
          aria-hidden="true"
        >
          {ticks.map((tick) => (
            <div key={tick} className="flex h-0 items-center gap-1 sm:gap-2">
              <span className="w-11 shrink-0 sm:w-13">
                {Number(tick.toFixed(metric.digits + 1)).toLocaleString()}
              </span>
              <span className="grow border-t border-slate-200 dark:border-slate-700" />
            </div>
          ))}
        </div>
        <div className="absolute inset-y-0 right-0 left-12 grid grid-flow-col auto-cols-fr sm:left-15">
          {Array.from({ length: dayCount }, (_, index) => {
            const day = start.plus({ days: index });
            const reading = readings.get(day.toISODate()!);
            let label = "No readings";
            let top = 0;
            let height = 0;
            if (reading) {
              const value = reading[metric.field];
              top = position(value);
              label = formatReading(value, metric);
              if (metric.lowerField) {
                const low = reading[metric.lowerField];
                label = `Low ${formatReading(low, metric)}, high ${label}`;
                height = position(low) - top;
              } else if (metric.showBars) {
                height = position(0) - top;
              }
            }
            const dateLabel = `${day.toLocaleString({ month: "short", day: "numeric" })}, ${label}`;
            const last = index === dayCount - 1;
            const labelVisibility =
              dayCount > 14 && index % 5 !== 0 && !last
                ? "hidden"
                : dayCount > 7 && dayCount <= 14 && index % 2 === 1 && !last
                  ? "hidden sm:block"
                  : "";
            return (
              <div
                key={index}
                className="relative min-w-0 text-center"
                role="img"
                aria-label={dateLabel}
                title={dateLabel}
              >
                <div
                  className="absolute inset-x-0 top-0 bottom-6"
                  aria-hidden="true"
                >
                  {reading ? (
                    <span
                      className={`absolute inset-x-0 mx-auto rounded-full bg-primary ${height > 0 ? "w-1/2 max-w-6" : "size-1.5 max-w-full -translate-y-1/2 sm:size-2"}`}
                      style={{
                        top: `${top}%`,
                        height: height > 0 ? `${height}%` : undefined,
                      }}
                    />
                  ) : (
                    <span className="absolute inset-x-0 top-1/2">–</span>
                  )}
                </div>
                <span
                  className={`absolute inset-x-0 bottom-0 ${labelVisibility}`}
                  aria-hidden="true"
                >
                  {day.day}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
