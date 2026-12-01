import type { WeatherDay } from "../api/generated";
import {
  eventDisplayTitle,
  useAgendaClock,
  useCalendarConnection,
  useOccurrences,
} from "../lib/agenda";
import { addDays, browserTimeZone, todayIn, wallClock } from "../lib/agenda-dates";
import { conditionOf, currentHourOf, useWeatherToday } from "../modules/weather/today";

export function DaySummary({ onOpen }: { onOpen: () => void }) {
  const day = useWeatherToday().data;
  const weather = day && weatherNow(day);
  const event = useNextEvent();
  const text = [weather?.text, event?.text].filter(Boolean).join(" · ");
  const label = [weather?.label, event?.label].filter(Boolean).join(", ");
  return (
    <button
      type="button"
      aria-label={label ? `Today at a glance: ${label}` : "Today at a glance"}
      className="mb-2 flex w-full min-w-0 items-center gap-[1ch] border-b border-border pb-1 text-left text-xs"
      onClick={onOpen}
    >
      {weather?.icon && <span aria-hidden>{weather.icon}</span>}
      <span className="truncate">{text}</span>
    </button>
  );
}

function useNextEvent() {
  const timeZone = browserTimeZone();
  const now = useAgendaClock();
  const today = todayIn(timeZone, now);
  const tomorrow = addDays(today, 1);
  const connection = useCalendarConnection();
  const { result } = useOccurrences(connection.data, today, addDays(today, 2), timeZone);

  // The API orders timed Occurrences by their start within each visible day.
  for (const occurrence of result?.occurrences ?? []) {
    const { period } = occurrence;
    if (period.all_day || Date.parse(period.start) <= now.getTime()) continue;
    const { date, time } = wallClock(period.start, timeZone);
    const title = eventDisplayTitle(occurrence.title);
    if (date === today) return { text: `${time} ${title}`, label: `${title} at ${time}` };
    if (date === tomorrow) {
      return { text: `Tomorrow ${time} ${title}`, label: `${title} tomorrow at ${time}` };
    }
  }
}

function weatherNow(day: WeatherDay) {
  const hour = currentHourOf(day);
  if (!hour) return undefined;
  if (!hour.city) return { text: "No city", label: "no city" };
  if (!hour.values) return { text: "Updating…", label: "weather updating" };
  const { temperature_c, weather_code, precipitation_probability_pct } = hour.values;
  const condition = conditionOf(weather_code);
  const temperature = temperature_c === null ? undefined : Math.round(temperature_c);
  return {
    icon: condition?.icon,
    text: [
      temperature !== undefined && `${temperature}°C`,
      condition?.name,
      precipitation_probability_pct !== null && `${precipitation_probability_pct}% rain`,
    ]
      .filter(Boolean)
      .join(" · "),
    label: [
      temperature !== undefined && `${temperature} degrees Celsius`,
      condition?.name.toLowerCase(),
      precipitation_probability_pct !== null &&
        `${precipitation_probability_pct} percent chance of rain`,
    ]
      .filter(Boolean)
      .join(", "),
  };
}
