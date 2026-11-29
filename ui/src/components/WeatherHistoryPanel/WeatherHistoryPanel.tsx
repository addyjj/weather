import { useId, useState } from "react";
import { useWeatherHistory } from "../../hooks/useWeatherHistory";
import { Panel } from "../Panel";
import { HistoryChart } from "./HistoryChart";
import { formatHistoryPeriod, parseDay } from "./historyDates";
import { historyMetrics } from "./historyMetrics";

const ranges = [7, 14, 30] as const;
const control =
  "rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900 disabled:opacity-50";

export function WeatherHistoryPanel() {
  const headingId = useId();
  const [days, setDays] = useState<number>(7);
  const [end, setEnd] = useState("");
  const [metricIndex, setMetricIndex] = useState(0);
  const history = useWeatherHistory(days, end);
  const data = history.data;
  const metric = historyMetrics[metricIndex];
  const lastDate = data?.lastAvailableDate;
  const firstDate = data?.firstAvailableDate;
  const activeEnd = end || data?.endDate || "";
  const period =
    data && !history.isPlaceholderData
      ? formatHistoryPeriod(data.startDate, data.endDate)
      : null;

  function browse(direction: number) {
    if (!firstDate || !lastDate || !activeEnd) return;
    const target = parseDay(activeEnd)
      .plus({ days: direction * days })
      .toISODate()!;
    if (target >= lastDate) setEnd("");
    else setEnd(target);
  }

  return (
    <section
      className="mt-6 border-t border-slate-200 pt-5 dark:border-slate-800"
      aria-labelledby={headingId}
    >
      <h2 id={headingId} className="text-2xl font-bold tracking-tight">
        Weather history
      </h2>
      {period && (
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          {period} · {data?.timeZone}
        </p>
      )}
      <div className="my-4 flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Date range"
          className={`${control} flex gap-1 p-1`}
        >
          {ranges.map((range) => (
            <button
              key={range}
              type="button"
              aria-pressed={days === range}
              onClick={() => setDays(range)}
              className="rounded-md px-2.5 py-1.5 aria-pressed:bg-primary/15 aria-pressed:font-semibold aria-pressed:text-blue-700 dark:aria-pressed:text-blue-300"
            >
              {range} days
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <label className="flex flex-wrap items-center gap-2 text-sm">
            Ending
            <input
              type="date"
              className={`${control} scheme-light dark:scheme-dark`}
              min={firstDate ?? undefined}
              max={lastDate ?? undefined}
              value={activeEnd}
              disabled={!firstDate || !lastDate}
              onChange={(event) => {
                if (
                  !event.currentTarget.value ||
                  event.currentTarget.value === lastDate
                )
                  setEnd("");
                else if (event.currentTarget.validity.valid)
                  setEnd(event.currentTarget.value);
              }}
            />
          </label>
          <button
            type="button"
            aria-label="Earlier range"
            disabled={
              !firstDate ||
              !data ||
              history.isPlaceholderData ||
              data.startDate <= firstDate
            }
            onClick={() => browse(-1)}
            className={control}
          >
            ‹
          </button>
          <button
            type="button"
            aria-label="Later range"
            disabled={!lastDate || activeEnd >= lastDate}
            onClick={() => browse(1)}
            className={control}
          >
            ›
          </button>
        </div>
      </div>
      <Panel className="!p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">
            {metric.title}{" "}
            {metric.unit && (
              <span className="text-sm font-normal text-slate-500 dark:text-slate-400">
                {metric.unit}
              </span>
            )}
          </h3>
          <label className="flex flex-wrap items-center gap-2 text-sm">
            Reading
            <select
              className={control}
              value={metricIndex}
              onChange={(event) =>
                setMetricIndex(Number(event.currentTarget.value))
              }
            >
              {historyMetrics.map((option, index) => (
                <option key={option.field} value={index}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        {history.isPending || history.isPlaceholderData ? (
          <p role="status" className="mt-4 text-sm">
            Loading weather history…
          </p>
        ) : history.isError ? (
          <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
            <p role="alert">Weather history is unavailable.</p>
            <button
              type="button"
              onClick={() => void history.refetch()}
              disabled={history.isFetching}
              className={control}
            >
              Retry
            </button>
          </div>
        ) : data?.readings.length ? (
          <HistoryChart history={data} metric={metric} />
        ) : (
          <p role="status" className="mt-4 text-sm">
            No weather readings for this date range.
          </p>
        )}
      </Panel>
    </section>
  );
}
