import { useEffect, useRef, useState } from "react";
import type { WeatherDay, WeatherHour } from "../../api/generated";
import { METRICS, metricValue, type MetricId } from "./weather-day";

const HEIGHT = 222;
const TOP = 42;
const BOTTOM = 192;
const LEFT = 38;
const RIGHT_GAP = 15;
const DEFAULT_WIDTH = 640;

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(DEFAULT_WIDTH);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver !== "function") return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry && entry.contentRect.width > 0) setWidth(entry.contentRect.width);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

function niceStep(range: number) {
  const magnitude = 10 ** Math.floor(Math.log10(range));
  const fraction = range / magnitude;
  return (fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10) * magnitude;
}

function scaleFor(values: number[], metric: MetricId) {
  const { floor, ceiling } = METRICS[metric];
  const low = floor ?? Math.min(...values, 0);
  const high = ceiling ?? Math.max(...values, low + 1);
  const step = niceStep((high - low) / 4);
  const min = Math.floor(low / step) * step;
  const max = Math.ceil(high / step) * step;
  const ticks = Array.from(
    { length: Math.round((max - min) / step) + 1 },
    (_, i) => min + i * step,
  );
  return { min, max, ticks };
}

const cityKey = (hour: WeatherHour) => hour.city?.id ?? null;

function stayRuns(hours: WeatherHour[]) {
  const runs: { start: number; name: string }[] = [];
  hours.forEach((hour, index) => {
    if (index === 0 || cityKey(hour) !== cityKey(hours[index - 1]!))
      runs.push({ start: index, name: hour.city?.name ?? "No city" });
  });
  return runs;
}

type Series = { kind: "observed" | "forecast"; indexes: number[] };

function seriesOf(hours: WeatherHour[], metric: MetricId) {
  const series: Series[] = [];
  for (let index = 1; index < hours.length; index++) {
    const previous = hours[index - 1]!;
    const hour = hours[index]!;
    const joined =
      metricValue(previous, metric) !== null &&
      metricValue(hour, metric) !== null &&
      cityKey(previous) === cityKey(hour);
    if (!joined) continue;
    const kind =
      previous.status === "forecast" || hour.status === "forecast" ? "forecast" : "observed";
    const last = series.at(-1);
    if (last?.kind === kind && last.indexes.at(-1) === index - 1) last.indexes.push(index);
    else series.push({ kind, indexes: [index - 1, index] });
  }
  return series;
}

export function WeatherChart({
  day,
  metric,
  clocks,
  selected,
}: {
  day: WeatherDay;
  metric: MetricId;
  clocks: string[];
  selected: number;
}) {
  const [ref, width] = useWidth();
  const { hours } = day;
  const right = width - RIGHT_GAP;
  const x = (index: number) => LEFT + (index / Math.max(hours.length - 1, 1)) * (right - LEFT);
  const values = hours.map((hour) => metricValue(hour, metric));
  const scale = scaleFor(
    values.filter((value) => value !== null),
    metric,
  );
  const y = (value: number) =>
    BOTTOM - ((value - scale.min) / (scale.max - scale.min)) * (BOTTOM - TOP);
  const tickStep = width < 460 ? 6 : width < 640 ? 4 : 3;
  const runs = stayRuns(hours);
  const selectedValue = values[selected] ?? null;
  const { name, unit, color } = METRICS[metric];

  return (
    <div ref={ref} className="h-[222px]" style={{ "--metric": color } as React.CSSProperties}>
      <svg
        role="img"
        aria-label={`Hourly ${name}`}
        viewBox={`0 0 ${width} ${HEIGHT}`}
        className="block size-full text-[11px]"
      >
        <title>{`Hourly ${name}`}</title>
        {scale.ticks.map((tick) => (
          <g key={tick}>
            <line x1={LEFT} x2={right} y1={y(tick)} y2={y(tick)} stroke="var(--border)" />
            <text x={LEFT - 7} y={y(tick) + 4} textAnchor="end" fill="var(--muted-foreground)">
              {tick}
            </text>
          </g>
        ))}
        <text x={LEFT - 7} y={30} textAnchor="end" fill="var(--muted-foreground)">
          {unit}
        </text>
        {clocks.map((clock, index) =>
          index % tickStep === 0 && index < clocks.length - 1 ? (
            <text
              key={index}
              x={x(index)}
              y={213}
              textAnchor="middle"
              fill="var(--muted-foreground)"
            >
              {clock}
            </text>
          ) : null,
        )}
        {runs.map((run) => (
          <text
            key={run.start}
            data-stay
            x={x(run.start) + (run.start === 0 ? 0 : 4)}
            y={17}
            fill={run.name === "No city" ? "var(--muted-foreground)" : "var(--foreground)"}
          >
            {run.name}
          </text>
        ))}
        {runs.slice(1).map((run) => (
          <line
            key={run.start}
            data-boundary
            x1={x(run.start)}
            x2={x(run.start)}
            y1={TOP - 9}
            y2={BOTTOM}
            stroke="var(--accent-ink)"
            strokeWidth={1.5}
            strokeDasharray="5 4"
          />
        ))}
        {seriesOf(hours, metric).map((series) => (
          <polyline
            key={series.indexes[0]}
            data-series={series.kind}
            points={series.indexes.map((index) => `${x(index)},${y(values[index]!)}`).join(" ")}
            fill="none"
            stroke="var(--metric)"
            strokeWidth={2.25}
            strokeDasharray={series.kind === "forecast" ? "4 3" : undefined}
          />
        ))}
        {values.map((value, index) =>
          value === null ? null : (
            <circle
              key={index}
              data-point
              cx={x(index)}
              cy={y(value)}
              r={1.7}
              fill="var(--metric)"
            />
          ),
        )}
        {selectedValue !== null && (
          <>
            <line
              x1={x(selected)}
              x2={x(selected)}
              y1={y(selectedValue)}
              y2={BOTTOM}
              stroke="var(--border-strong)"
            />
            <circle
              cx={x(selected)}
              cy={y(selectedValue)}
              r={4}
              fill="var(--background)"
              stroke="var(--metric)"
              strokeWidth={2}
            />
          </>
        )}
      </svg>
    </div>
  );
}
