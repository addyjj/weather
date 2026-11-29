import { useId, useState } from "react";
import { useWeatherHistory } from "../../hooks/useWeatherHistory";
import { Panel } from "../Panel";
import { HistoryChart } from "./HistoryChart";
import { formatHistoryPeriod, parseDay } from "./historyDates";
import { historyMetrics } from "./historyMetrics";

const ranges = [7, 14, 30] as const;
const control =
  "min-h-11 rounded-lg border border-slate-200 bg-white px-2 py-1.5 dark:border-slate-700 dark:bg-slate-900 disabled:opacity-50";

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
  const period = data
    ? `${formatHistoryPeriod(data.startDate, data.endDate)} · ${data.timeZone}`
    : "";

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
      <div className="flex items-baseline justify-between gap-2">
        <h2 id={headingId} className="text-2xl font-bold tracking-tight">
          Weather history
        </h2>
        {history.isPlaceholderData && (
          <span
            role="status"
            className="shrink-0 text-sm text-slate-500 dark:text-slate-400"
          >
            Updating…
          </span>
        )}
      </div>
      <p
        title={period || undefined}
        className="mt-1 h-5 truncate text-sm text-slate-500 dark:text-slate-400"
      >
        {period}
      </p>
      <div className="my-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
        <div
          role="group"
          aria-label="Date range"
          className="grid grid-cols-3 gap-1 rounded-lg border border-slate-200 bg-white p-1 text-sm dark:border-slate-700 dark:bg-slate-900"
        >
          {ranges.map((range) => (
            <button
              key={range}
              type="button"
              aria-pressed={days === range}
              onClick={() => setDays(range)}
              className="min-h-11 rounded-md px-1.5 py-1.5 whitespace-nowrap sm:px-2.5 aria-pressed:bg-primary/15 aria-pressed:font-semibold aria-pressed:text-blue-700 dark:aria-pressed:text-blue-300"
            >
              {range} days
            </button>
          ))}
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-1.5">
          <label className="flex min-w-0 items-center gap-2 text-sm">
            Ending
            <input
              type="date"
              className={`${control} w-full min-w-0 scheme-light text-base sm:w-40 sm:text-sm dark:scheme-dark`}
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
            className={`${control} w-11 text-lg leading-none`}
          >
            ‹
          </button>
          <button
            type="button"
            aria-label="Later range"
            disabled={!lastDate || activeEnd >= lastDate}
            onClick={() => browse(1)}
            className={`${control} w-11 text-lg leading-none`}
          >
            ›
          </button>
        </div>
      </div>
      <Panel className="!p-3 sm:!p-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <h3 className="font-semibold">
            {metric.title}{" "}
            {metric.unit && (
              <span className="text-sm font-normal text-slate-500 dark:text-slate-400">
                {metric.unit}
              </span>
            )}
          </h3>
          <label className="flex min-w-0 items-center gap-2 text-sm">
            Reading
            <select
              className={`${control} w-full min-w-0 text-base sm:w-44 sm:text-sm`}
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
        <div className="mt-5 h-56" aria-busy={history.isPlaceholderData}>
          {data?.readings.length && !history.isError ? (
            <div
              className={`h-full ${history.isPlaceholderData ? "opacity-60" : ""}`}
            >
              <HistoryChart history={data} metric={metric} />
            </div>
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-sm">
              {history.isPending ? (
                <p role="status">Loading weather history…</p>
              ) : history.isError ? (
                <>
                  <p role="alert">Weather history is unavailable.</p>
                  <button
                    type="button"
                    onClick={() => void history.refetch()}
                    disabled={history.isFetching}
                    className={control}
                  >
                    Retry
                  </button>
                </>
              ) : (
                <p role="status">No weather readings for this date range.</p>
              )}
            </div>
          )}
        </div>
      </Panel>
    </section>
  );
}
