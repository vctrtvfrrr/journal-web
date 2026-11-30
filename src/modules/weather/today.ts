import { useQuery } from "@tanstack/react-query";
import type { WeatherDay, WeatherHour } from "../../api/generated";
import { getWeatherDayOptions } from "../../api/generated/@tanstack/react-query.gen";

const REFRESH_INTERVAL = 10 * 60_000;

export function useWeatherToday() {
  return useQuery({
    ...getWeatherDayOptions({ path: { date: "today" } }),
    refetchInterval: REFRESH_INTERVAL,
    meta: { handledByRoute: true },
  });
}

// The API may serialize the same instant with or without milliseconds.
export function isCurrent(hour: WeatherHour, day: WeatherDay) {
  return day.current_hour !== null && Date.parse(hour.start) === Date.parse(day.current_hour);
}

export function currentHourOf(day: WeatherDay) {
  return day.hours.find((hour) => isCurrent(hour, day));
}

function isPast(hour: WeatherHour, day: WeatherDay) {
  return day.current_hour !== null && Date.parse(hour.start) < Date.parse(day.current_hour);
}

export function degrees(celsius: number | null) {
  return celsius === null ? "–" : `${Math.round(celsius)}°`;
}

type Condition = { icon: string; name: string };

// WMO weather interpretation codes, as Open-Meteo documents them.
const CONDITIONS: [codes: number[], condition: Condition][] = [
  [[0, 1], { icon: "☀", name: "Clear" }],
  [[2], { icon: "⛅", name: "Partly cloudy" }],
  [[3], { icon: "☁", name: "Cloudy" }],
  [[45, 48], { icon: "≡", name: "Fog" }],
  [[51, 53, 55, 56, 57], { icon: "☂", name: "Drizzle" }],
  [[61, 63, 65, 66, 67, 80, 81, 82], { icon: "☂", name: "Rain" }],
  [[71, 73, 75, 77, 85, 86], { icon: "❄", name: "Snow" }],
  [[95, 96, 99], { icon: "⚡", name: "Thunderstorm" }],
];

export function conditionOf(code: number | null): Condition | undefined {
  return CONDITIONS.find(([codes]) => code !== null && codes.includes(code))?.[1];
}

export function rainOf(hour: WeatherHour, day: WeatherDay) {
  const values = hour.values;
  if (!values) return undefined;
  if (isPast(hour, day)) {
    const mm = values.precipitation_mm;
    return mm === null ? undefined : { text: `${mm} mm`, spoken: `${mm} mm of rain` };
  }
  const chance = values.precipitation_probability_pct;
  return chance === null ? undefined : { text: `${chance}%`, spoken: `${chance}% chance of rain` };
}
