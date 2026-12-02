import type { ReactNode } from "react";
import type {
  Rhythm,
  RhythmReport,
  RhythmReportBucket,
  RhythmReportDay,
  RhythmReportEvaluation,
} from "../../api/generated";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../../components/ui/table";
import { monthOf } from "../../lib/agenda-dates";
import { Section } from "../section";

const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 });
const monthLabel = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "long",
  timeZone: "UTC",
});
const stateLabels = {
  expected: "Expected",
  off_schedule: "Off schedule",
  paused: "Paused",
  out_of_effect: "Out of effect",
} satisfies Record<RhythmReportDay["state"], string>;

export function dateRange(from: string, to: string) {
  return from === to ? from : `${from} – ${to}`;
}

function amount(value: number, unit: Rhythm["counter_unit"]) {
  if (!unit) return number.format(value);
  return `${number.format(value)} ${value === 1 ? unit.singular : unit.plural}`;
}

function verdict(met: boolean) {
  return met ? "Target met" : "Target not met";
}

function dailyValue(day: RhythmReportDay, rhythm: Rhythm, labels: Map<string, string>) {
  const { entry } = day;
  if (!entry) return { lines: ["No entry"], intensity: 0 };
  switch (entry.type) {
    case "check":
      return { lines: ["Practiced"], intensity: 1 };
    case "counter":
      return { lines: [amount(entry.amount, rhythm.counter_unit)], intensity: entry.amount };
    case "scale":
      return { lines: [labels.get(entry.level_id) ?? entry.level_id], intensity: 0 };
    case "tag":
      return {
        lines: entry.marks.map(
          ({ value_id, count }) => `${labels.get(value_id) ?? value_id} × ${number.format(count)}`,
        ),
        intensity: entry.marks.reduce((sum, mark) => sum + mark.count, 0),
      };
  }
}

type DailyReading = RhythmReportDay & ReturnType<typeof dailyValue>;

export function ReportResults({ report }: { report: RhythmReport }) {
  const { rhythm } = report;
  const labels = new Map(rhythm.values.map(({ id, label }) => [id, label]));
  const days = report.days.map((day): DailyReading => ({
    ...day,
    ...dailyValue(day, rhythm, labels),
  }));

  return (
    <>
      <Section title="Period totals">
        <ul aria-label="Calendar periods" className="grid gap-2">
          {report.buckets.map((bucket) => (
            <Bucket
              key={bucket.starts_on}
              bucket={bucket}
              labels={labels}
              unit={rhythm.counter_unit}
            />
          ))}
        </ul>
      </Section>
      <Section title={rhythm.kind === "scale" ? "Scale evolution" : "Daily activity heatmap"}>
        {rhythm.kind === "scale" ? (
          <ScaleEvolution days={days} levels={rhythm.values} />
        ) : (
          <ActivityHeatmap days={days} />
        )}
      </Section>
      <Section title="Daily history">
        <Table aria-label="Daily history" className="table-fixed text-sm">
          <TableHeader>
            <TableRow>
              <TableHead scope="col" className="w-[13ch] sm:w-[23ch]">
                Date
              </TableHead>
              <TableHead scope="col">Entry</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {days.map((day) => (
              <TableRow key={day.date}>
                <TableCell className="py-2 align-top whitespace-normal">
                  <time dateTime={day.date} className="block font-semibold">
                    {day.date}
                  </time>
                  <span className="text-xs text-muted-foreground">{stateLabels[day.state]}</span>
                </TableCell>
                <TableCell className="py-2 align-top whitespace-normal">
                  <div className="grid gap-1 wrap-anywhere">
                    {day.lines.map((line, index) => (
                      <span key={index}>{line}</span>
                    ))}
                    {day.daily_met !== null && (
                      <span className="text-xs">{verdict(day.daily_met)}</span>
                    )}
                    {day.note && (
                      <p className="text-xs whitespace-pre-wrap text-muted-foreground">
                        {day.note.text}
                      </p>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Section>
    </>
  );
}

function Bucket({
  bucket,
  labels,
  unit,
}: {
  bucket: RhythmReportBucket;
  labels: Map<string, string>;
  unit: Rhythm["counter_unit"];
}) {
  const { totals, evaluation, subperiods } = bucket;
  return (
    <li className="grid min-w-0 gap-2 rounded-sm border border-border p-[1ch]">
      <h4 className="text-sm font-semibold">{dateRange(bucket.starts_on, bucket.ends_on)}</h4>
      <dl className="flex min-w-0 flex-wrap gap-x-[3ch] gap-y-2">
        <Metric label="Expected days">{number.format(bucket.expected_days)}</Metric>
        <Metric label="Active days">{number.format(bucket.active_days)}</Metric>
        {totals.kind === "check" && (
          <Metric label="Practiced days">{number.format(totals.practiced_days)}</Metric>
        )}
        {totals.kind === "counter" && (
          <>
            <Metric label="Total">{amount(totals.total, unit)}</Metric>
            <Metric label="Average per active day">
              {totals.average === null ? "—" : amount(totals.average, unit)}
            </Metric>
          </>
        )}
        {totals.kind === "scale" && (
          <Metric label="Days meeting Target">{number.format(totals.met_days)}</Metric>
        )}
        {totals.kind === "tag" && (
          <>
            <Metric label="Total Marks">{number.format(totals.total)}</Metric>
            <Metric label="Days with Marks">{number.format(totals.marked_days)}</Metric>
          </>
        )}
      </dl>
      {totals.kind === "scale" && (
        <Distribution
          name="Level distribution"
          values={totals.levels.map(({ level_id, count }) => ({ id: level_id, count }))}
          labels={labels}
        />
      )}
      {totals.kind === "tag" && (
        <Distribution
          name="Marks by value"
          values={totals.values.map(({ value_id, count }) => ({ id: value_id, count }))}
          labels={labels}
        />
      )}
      {evaluation && (
        <p>
          <Comparison evaluation={evaluation} unit={unit} />
        </p>
      )}
      {evaluation === null && subperiods.length > 0 && (
        <p className="text-xs text-muted-foreground">These Targets have different Directions.</p>
      )}
      {subperiods.length > 0 && (
        <details open={evaluation === null}>
          <summary className="cursor-pointer text-sm font-semibold">Target subperiods</summary>
          <ul className="mt-1 grid gap-2 border-l border-border pl-[1ch]">
            {subperiods.map((part) => (
              <li key={part.starts_on} className="grid gap-1">
                <span className="text-xs text-muted-foreground">
                  {dateRange(part.starts_on, part.ends_on)} · {part.period} · {part.eligible_days}{" "}
                  of {part.nominal_days} days eligible
                </span>
                <Comparison evaluation={part.evaluation} unit={unit} />
              </li>
            ))}
          </ul>
        </details>
      )}
    </li>
  );
}

function Metric({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-semibold wrap-anywhere">{children}</dd>
    </div>
  );
}

function Comparison({
  evaluation,
  unit,
}: {
  evaluation: RhythmReportEvaluation;
  unit: Rhythm["counter_unit"];
}) {
  const { direction, done, threshold, met } = evaluation;
  return (
    <span className="flex min-w-0 flex-wrap gap-x-[1ch] text-sm wrap-anywhere">
      <span>
        {direction === "good" ? "Minimum" : "Maximum"} {amount(threshold, unit)}
      </span>
      <span>· Actual {amount(done, unit)}</span>
      <strong>· {verdict(met)}</strong>
    </span>
  );
}

function Distribution({
  name,
  values,
  labels,
}: {
  name: string;
  values: { id: string; count: number }[];
  labels: Map<string, string>;
}) {
  const max = values.reduce((peak, { count }) => Math.max(peak, count), 1);
  return (
    <div className="grid gap-1">
      <h5 className="text-xs font-semibold text-muted-foreground">{name}</h5>
      <ul aria-label={name} className="grid gap-1">
        {values.map(({ id, count }) => (
          <li key={id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-2 text-sm">
            <span className="wrap-anywhere">{labels.get(id) ?? id}</span>
            <span className="font-semibold">{number.format(count)}</span>
            <span
              aria-hidden="true"
              className="col-span-2 h-1.5 overflow-hidden rounded-sm bg-surface-2"
            >
              <span
                className="block h-full bg-accent"
                style={{ width: `${(count / max) * 100}%` }}
              />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ActivityHeatmap({ days }: { days: DailyReading[] }) {
  const weeks = ["M", "T", "W", "T", "F", "S", "S"];
  const months = Map.groupBy(days, (day) => monthOf(day.date));
  const peak = days.reduce((max, { intensity }) => Math.max(max, intensity), 1);
  return (
    <figure role="img" aria-label="Daily activity heatmap" className="grid min-w-0 gap-2">
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,23ch),1fr))] gap-3">
        {[...months].map(([month, dates]) => {
          const first = new Date(`${dates[0]!.date}T00:00:00Z`);
          return (
            <div key={month} className="grid min-w-0 content-start gap-1">
              <p className="text-xs font-semibold">{monthLabel.format(first)}</p>
              <div className="grid grid-cols-7 gap-px text-center text-xs">
                {weeks.map((label, index) => (
                  <span key={index}>{label}</span>
                ))}
                {dates.map((day, index) => {
                  const activity = day.intensity === 0 ? 0 : 18 + (day.intensity / peak) * 67;
                  return (
                    <span
                      key={day.date}
                      title={`${day.date} · ${day.lines.join(", ")} · ${stateLabels[day.state]}`}
                      className="grid aspect-square place-items-center rounded-xs border border-border text-[0.625rem]"
                      style={{
                        gridColumnStart:
                          index === 0 ? ((first.getUTCDay() + 6) % 7) + 1 : undefined,
                        backgroundColor: `color-mix(in srgb, var(--accent) ${activity}%, var(--surface-2))`,
                      }}
                    >
                      <span className="rounded-xs bg-surface-2 px-0.5 leading-none">
                        {day.date.slice(-2)}
                      </span>
                    </span>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      <figcaption className="text-xs text-muted-foreground">
        Stronger shading means more activity. Exact values and date states appear in Daily history.
      </figcaption>
    </figure>
  );
}

function ScaleEvolution({ days, levels }: { days: DailyReading[]; levels: Rhythm["values"] }) {
  const entries = days.flatMap(({ entry }, index) =>
    entry?.type === "scale" ? [{ index, levelId: entry.level_id }] : [],
  );
  if (entries.length === 0)
    return <p className="text-sm text-muted-foreground">No recorded levels in this range.</p>;

  const byLevel = Map.groupBy(entries, (entry) => entry.levelId);
  return (
    <figure role="img" aria-label="Scale evolution" className="grid min-w-0 gap-2">
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,3fr)] items-center gap-x-2 gap-y-1">
        {[...levels].reverse().map(({ id, label }) => (
          <div key={id} className="contents">
            <span className="text-xs wrap-anywhere">{label}</span>
            <div className="relative min-h-6 border-b border-dashed border-border">
              {byLevel.get(id)?.map(({ index }) => (
                <span
                  key={days[index]!.date}
                  title={`${days[index]!.date} · ${days[index]!.lines.join(", ")}`}
                  style={{ left: `${((index + 0.5) / days.length) * 100}%` }}
                  className="absolute top-1/2 size-2 -translate-1/2 rounded-full bg-accent"
                />
              ))}
            </div>
          </div>
        ))}
        <div className="col-start-2 flex flex-wrap justify-between gap-x-2 text-xs text-muted-foreground">
          <time dateTime={days[0]!.date}>{days[0]!.date}</time>
          {days.length > 1 && <time dateTime={days.at(-1)!.date}>{days.at(-1)!.date}</time>}
        </div>
      </div>
      <figcaption className="text-xs text-muted-foreground">
        Each point is a recorded level. Exact dates and levels appear in Daily history.
      </figcaption>
    </figure>
  );
}
