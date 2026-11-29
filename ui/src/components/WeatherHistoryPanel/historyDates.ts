import { DateTime } from "luxon";

// Date-only API values are already station dates. Use UTC to preserve them in every browser time zone.
export const parseDay = (date: string) =>
  DateTime.fromISO(date, { zone: "utc" });

const rangeFormat = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

export const formatHistoryPeriod = (start: string, end: string) =>
  rangeFormat.formatRange(parseDay(start).toJSDate(), parseDay(end).toJSDate());
