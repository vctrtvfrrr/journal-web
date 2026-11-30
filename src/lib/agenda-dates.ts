import type { CalendarPeriod } from "../api/generated";

export type CivilDate = string;
export type MonthKey = string;

const DAY = 86_400_000;
const wallClockFormats = new Map<string, Intl.DateTimeFormat>();

export function browserTimeZone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

function wallClockParts(instant: Date, timeZone: string) {
  let format = wallClockFormats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    wallClockFormats.set(timeZone, format);
  }
  const { year, month, day, hour, minute, second } = Object.fromEntries(
    format.formatToParts(instant).map(({ type, value }) => [type, value]),
  );
  return { date: `${year.padStart(4, "0")}-${month}-${day}`, time: `${hour}:${minute}`, second };
}

export function wallClock(instant: string, timeZone: string) {
  const { date, time } = wallClockParts(new Date(instant), timeZone);
  return { date, time };
}

export function todayIn(timeZone: string, now = new Date()): CivilDate {
  return wallClockParts(now, timeZone).date;
}

function utcDate(date: CivilDate) {
  return new Date(`${date}T00:00:00Z`);
}

export function addDays(date: CivilDate, days: number): CivilDate {
  return new Date(utcDate(date).getTime() + DAY * days).toISOString().slice(0, 10);
}

export function civilDays(from: CivilDate, to: CivilDate): CivilDate[] {
  const length = (utcDate(to).getTime() - utcDate(from).getTime()) / DAY;
  return Array.from({ length }, (_, index) => addDays(from, index));
}

export function monthOf(date: CivilDate): MonthKey {
  return date.slice(0, 7);
}

export function isAgendaMonth(value: unknown): value is MonthKey {
  // Use positive calendar years and keep the six-week range within the API's four-digit dates.
  return (
    typeof value === "string" &&
    /^\d{4}-(0[1-9]|1[0-2])$/.test(value) &&
    value >= "0001-01" &&
    value < "9999-12"
  );
}

export function shiftMonth(month: MonthKey, delta: number): MonthKey {
  const first = utcDate(`${month}-01`);
  first.setUTCMonth(first.getUTCMonth() + delta);
  return monthOf(first.toISOString());
}

export function monthGrid(month: MonthKey): CivilDate[] {
  const first = `${month}-01`;
  const sunday = addDays(first, -utcDate(first).getUTCDay());
  return civilDays(sunday, addDays(sunday, 42));
}

export function occurrenceDays(
  period: CalendarPeriod,
  timeZone: string,
  range?: { from: CivilDate; to: CivilDate },
): CivilDate[] {
  const from = period.all_day ? period.start : wallClock(period.start, timeZone).date;
  // The last millisecond before the end is on the final day the Event occupies.
  const to = period.all_day
    ? period.end
    : addDays(todayIn(timeZone, new Date(Date.parse(period.end) - 1)), 1);
  return civilDays(
    range && range.from > from ? range.from : from,
    range && range.to < to ? range.to : to,
  );
}

export function zonedInstant(
  date: CivilDate,
  time: string,
  timeZone: string,
): { instant: string } | { problem: "gap" | "ambiguous" } {
  const wallTime = Date.parse(`${date}T${time}:00Z`);
  if (!Number.isFinite(wallTime)) return { problem: "gap" };
  const matches = new Set<number>();
  // Sample offsets on both sides of a nearby transition, then verify each possible instant.
  for (const probe of [wallTime - DAY, wallTime, wallTime + DAY]) {
    const local = wallClockParts(new Date(probe), timeZone);
    const offset = Date.parse(`${local.date}T${local.time}:${local.second}Z`) - probe;
    const candidate = wallTime - offset;
    const mapped = wallClockParts(new Date(candidate), timeZone);
    if (mapped.date === date && mapped.time === time && mapped.second === "00")
      matches.add(candidate);
  }
  if (matches.size === 0) return { problem: "gap" };
  if (matches.size > 1) return { problem: "ambiguous" };
  const [instant] = matches;
  return { instant: new Date(instant!).toISOString() };
}

export function nextFullHour(now: Date, timeZone: string) {
  const { time } = wallClockParts(now, timeZone);
  const hour = Number(time.slice(0, 2)) + 1;
  if (hour < 24) return `${String(hour).padStart(2, "0")}:00`;
}

export function formatTimeRange(period: CalendarPeriod, timeZone: string) {
  if (period.all_day) return "All day";
  return `${wallClock(period.start, timeZone).time}–${wallClock(period.end, timeZone).time}`;
}
