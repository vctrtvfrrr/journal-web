import { useLayoutEffect, useRef, type PointerEvent, type RefObject } from "react";
import type { WeatherDay, WeatherHour } from "../../api/generated";
import { LoadError } from "../../components/load-error";
import { cn } from "../../lib/utils";
import { conditionOf, degrees, isCurrent, rainOf, useWeatherToday } from "./today";
import { cityLabel, hourLabels, statusLabel } from "./weather-day";

export function TodayWeather() {
  const today = useWeatherToday();
  if (today.isError) return <LoadError error={today.error} onRetry={() => void today.refetch()} />;
  if (!today.data) return <p className="text-muted-foreground">Loading…</p>;
  const day = today.data;
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
      <CurrentHour day={day} />
      <HourStrip day={day} />
      <p className="text-xs text-muted-foreground">Past rain · mm / Chance of rain · %</p>
    </div>
  );
}

function CurrentHour({ day }: { day: WeatherDay }) {
  const labels = hourLabels(day);
  const index = day.hours.findIndex((hour) => isCurrent(hour, day));
  const hour = day.hours[index];
  if (!hour) return null;
  const condition = conditionOf(hour.values?.weather_code ?? null);
  const apparent = hour.values?.apparent_temperature_c ?? null;
  return (
    <div>
      <p className="text-xs text-muted-foreground">
        {cityLabel(hour)} · {labels[index]!.label}
      </p>
      {hour.status === "pending" && <p>Updating…</p>}
      {hour.values && (
        <>
          <p className="flex flex-wrap items-baseline gap-x-[1ch]">
            <strong className="text-xl font-medium">{degrees(hour.values.temperature_c)}C</strong>
            {condition && (
              <>
                <span aria-hidden>{condition.icon}</span>
                <span>{condition.name}</span>
              </>
            )}
          </p>
          {apparent !== null && (
            <p className="text-xs text-muted-foreground">Feels like {degrees(apparent)}C</p>
          )}
        </>
      )}
    </div>
  );
}

function HourStrip({ day }: { day: WeatherDay }) {
  const strip = useRef<HTMLOListElement>(null);
  const positioned = useRef(false);
  const drag = useDragToScroll(strip);
  const labels = hourLabels(day);

  useLayoutEffect(() => {
    const current = strip.current?.querySelector<HTMLElement>('[aria-current="time"]');
    if (positioned.current || !strip.current || !current) return;
    strip.current.scrollLeft = current.offsetLeft;
    positioned.current = true;
  }, [day]);

  return (
    <ol
      ref={strip}
      aria-label="Weather by hour"
      tabIndex={0}
      className="relative grid auto-cols-[max(9ch,calc((100%-25px)/6))] grid-flow-col [contain:inline-size] gap-[5px] overflow-x-auto border-t border-border pt-1 text-xs tabular-nums [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      {...drag}
    >
      {day.hours.map((hour, index) => (
        <StripHour key={hour.start} day={day} hour={hour} label={labels[index]!.label} />
      ))}
    </ol>
  );
}

function StripHour({ day, hour, label }: { day: WeatherDay; hour: WeatherHour; label: string }) {
  const current = isCurrent(hour, day);
  const condition = conditionOf(hour.values?.weather_code ?? null);
  const rain = rainOf(hour, day);
  const description = hour.values
    ? [
        statusLabel(hour),
        condition?.name,
        hour.values.temperature_c !== null &&
          `${Math.round(hour.values.temperature_c)} degrees Celsius`,
        rain?.spoken,
      ]
    : [statusLabel(hour) ?? cityLabel(hour)];
  return (
    <li
      aria-label={[label, hour.city?.name, ...description].filter(Boolean).join(", ")}
      aria-current={current ? "time" : undefined}
      className={cn(
        "grid content-start justify-items-center gap-px py-1",
        current && "bg-surface-2 text-accent-ink",
      )}
    >
      <span>{current ? "Now" : label}</span>
      {hour.values ? (
        <>
          <span aria-hidden>{condition?.icon ?? "·"}</span>
          <span>{degrees(hour.values.temperature_c)}</span>
          <span className="text-blue-ink">{rain?.text ?? "–"}</span>
        </>
      ) : (
        <span className="text-muted-foreground">{statusLabel(hour) ?? cityLabel(hour)}</span>
      )}
    </li>
  );
}

function useDragToScroll(strip: RefObject<HTMLOListElement | null>) {
  const start = useRef<{ x: number; scrollLeft: number } | undefined>(undefined);
  return {
    onPointerDown(event: PointerEvent<HTMLOListElement>) {
      if (event.pointerType !== "mouse" || event.button !== 0 || !strip.current) return;
      start.current = { x: event.clientX, scrollLeft: strip.current.scrollLeft };
      strip.current.setPointerCapture(event.pointerId);
    },
    onPointerMove(event: PointerEvent<HTMLOListElement>) {
      if (start.current && strip.current)
        strip.current.scrollLeft = start.current.scrollLeft + start.current.x - event.clientX;
    },
    onLostPointerCapture() {
      start.current = undefined;
    },
  };
}
