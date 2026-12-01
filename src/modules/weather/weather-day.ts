import type { WeatherDay, WeatherHour, WeatherValues } from "../../api/generated";

export type MetricId = "temperature" | "rain" | "wind" | "humidity";

type Metric = {
  label: string;
  name: string;
  unit: string;
  color: string;
  value: (values: WeatherValues) => number | null;
  floor?: number;
  ceiling?: number;
};

export const METRICS: Record<MetricId, Metric> = {
  temperature: {
    label: "Temperature",
    name: "temperature",
    unit: "°C",
    color: "var(--red-ink)",
    value: (values) => values.temperature_c,
  },
  rain: {
    label: "Rain",
    name: "rain",
    unit: "mm",
    color: "var(--blue-ink)",
    value: (values) => values.precipitation_mm,
    floor: 0,
  },
  wind: {
    label: "Wind",
    name: "wind speed",
    unit: "km/h",
    color: "var(--green-ink)",
    value: (values) => values.wind_speed_kmh,
    floor: 0,
  },
  humidity: {
    label: "Humidity",
    name: "humidity",
    unit: "%",
    color: "var(--cyan-ink)",
    value: (values) => values.relative_humidity_pct,
    floor: 0,
    ceiling: 100,
  },
};

export const METRIC_IDS = Object.keys(METRICS) as MetricId[];

export function metricValue(hour: WeatherHour, metric: MetricId) {
  return hour.values ? METRICS[metric].value(hour.values) : null;
}

const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });

export function formatReading(hour: WeatherHour, metric: MetricId) {
  const value = metricValue(hour, metric);
  if (value === null) return "—";
  const { unit } = METRICS[metric];
  const reading = `${number.format(value)}${unit === "%" ? "" : " "}${unit}`;
  const chance = hour.values?.precipitation_probability_pct;
  return metric === "rain" && chance != null ? `${reading} · ${number.format(chance)}%` : reading;
}

const STATUS_LABELS = { observed: "Observed", forecast: "Forecast", pending: "Updating…" };

export function statusLabel(hour: WeatherHour) {
  return hour.status ? STATUS_LABELS[hour.status] : null;
}

export function cityLabel(hour: WeatherHour) {
  return hour.city?.name ?? "No city";
}

function clock(instant: string, timeZone: string) {
  return new Intl.DateTimeFormat("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone,
  }).format(new Date(instant));
}

function offset(instant: string, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "shortOffset" });
  return parts.formatToParts(new Date(instant)).find((part) => part.type === "timeZoneName")!.value;
}

// An hour is labeled with its offset when its clock alone could be misread: its city is in
// another offset than the Weather Day, or a clock that falls back shows the same time twice.
export function hourLabels(day: WeatherDay) {
  const zoneOf = (hour: WeatherHour) => hour.city?.time_zone ?? day.time_zone;
  const clocks = day.hours.map((hour) => clock(hour.start, zoneOf(hour)));
  return day.hours.map((hour, index) => {
    const zone = offset(hour.start, zoneOf(hour));
    const ambiguous =
      zone !== offset(hour.start, day.time_zone) ||
      clocks.indexOf(clocks[index]!) !== clocks.lastIndexOf(clocks[index]!);
    return {
      clock: clocks[index]!,
      label: ambiguous ? `${clocks[index]} ${zone}` : clocks[index]!,
    };
  });
}

export function defaultHourIndex(day: WeatherDay) {
  const current = day.hours.findIndex(
    (hour) => day.current_hour !== null && Date.parse(hour.start) === Date.parse(day.current_hour),
  );
  return current === -1 ? Math.floor(day.hours.length / 2) : current;
}

export function shiftDate(date: string, days: number) {
  const [year, month, dayOfMonth] = date.split("-").map(Number);
  return new Date(Date.UTC(year!, month! - 1, dayOfMonth! + days)).toISOString().slice(0, 10);
}

export function dayTitle(day: WeatherDay) {
  const label = new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${day.date}T00:00:00Z`));
  return day.current_hour ? `Today, ${label}` : label;
}
