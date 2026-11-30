import type { WeatherDay } from "../api/generated";
import { DemoBadge } from "../modules/demo-badge";
import { nextEvent } from "../modules/demo/today";
import { conditionOf, currentHourOf, useWeatherToday } from "../modules/weather/today";

export function DaySummary({ onOpen }: { onOpen: () => void }) {
  const day = useWeatherToday().data;
  const weather = day && weatherNow(day);
  const text = [weather?.text, nextEvent.text].filter(Boolean).join(" · ");
  const label = [weather?.label, nextEvent.label].filter(Boolean).join(", ");
  return (
    <button
      type="button"
      aria-label={`Today at a glance: ${label}`}
      className="mb-2 flex w-full min-w-0 items-center gap-[1ch] border-b border-border pb-1 text-left text-xs"
      onClick={onOpen}
    >
      {weather?.icon && <span aria-hidden>{weather.icon}</span>}
      <span className="truncate">{text}</span>
      <span className="ml-auto">
        <DemoBadge />
      </span>
    </button>
  );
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
