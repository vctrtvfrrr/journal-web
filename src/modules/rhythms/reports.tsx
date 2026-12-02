import { useQuery } from "@tanstack/react-query";
import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import type { GetRhythmReportData, Rhythm } from "../../api/generated";
import {
  getRhythmDayOptions,
  getRhythmReportOptions,
  listRhythmsOptions,
} from "../../api/generated/@tanstack/react-query.gen";
import { zGetRhythmReportQuery, zRhythmId, zRhythmTargetPeriod } from "../../api/generated/zod.gen";
import { LoadError } from "../../components/load-error";
import { Button } from "../../components/ui/button";
import { browserTimeZone, monthOf, todayIn } from "../../lib/agenda-dates";
import { Section } from "../section";
import { rhythmKindLabels } from "./manage";
import { SelectField, TextField } from "./manage-fields";
import { dateRange, ReportResults } from "./report-results";

type ReportFilters = GetRhythmReportData["query"];
type ReportSearch = {
  reportFrom?: ReportFilters["from"];
  reportTo?: ReportFilters["to"];
  granularity?: ReportFilters["granularity"];
};
const granularityOptions = zRhythmTargetPeriod.options.map((value) => ({
  value,
  label: value[0]!.toUpperCase() + value.slice(1),
}));

export function validateReportSearch(search: Record<string, unknown>): ReportSearch {
  return {
    reportFrom: zGetRhythmReportQuery.shape.from.safeParse(search.reportFrom).data,
    reportTo: zGetRhythmReportQuery.shape.to.safeParse(search.reportTo).data,
    granularity: zRhythmTargetPeriod.safeParse(search.granularity).data,
  };
}

function toReportSearch({ from, to, granularity }: ReportFilters): ReportSearch {
  return { reportFrom: from, reportTo: to, granularity };
}

const reportListRoute = getRouteApi("/home/rhythms/reports");
const reportDetailRoute = getRouteApi("/home/rhythms/reports/$rhythmId");

export function ReportListPage() {
  return <RhythmReports search={reportListRoute.useSearch()} />;
}

export function ReportDetailPage() {
  const { rhythmId } = reportDetailRoute.useParams();
  return <RhythmReports rhythmId={rhythmId} search={reportDetailRoute.useSearch()} />;
}

function RhythmReports({ rhythmId, search }: { rhythmId?: string; search: ReportSearch }) {
  const browserToday = todayIn(browserTimeZone());
  const clock = useQuery({
    ...getRhythmDayOptions({ path: { date: browserToday } }),
    enabled: !search.reportTo,
    meta: { handledByRoute: true },
  });
  const today = clock.data?.today ?? browserToday;
  const to =
    search.reportTo ?? (search.reportFrom && search.reportFrom > today ? search.reportFrom : today);
  const from = search.reportFrom ?? `${monthOf(to)}-01`;
  const granularity = search.granularity ?? "month";
  const filters = { from, to, granularity };
  const waitingForToday = !search.reportTo && clock.isPending;
  const rhythm = zRhythmId.safeParse(rhythmId);
  const reversed = from > to;

  if (waitingForToday) return <p role="status">Loading report dates…</p>;

  return (
    <>
      <Section title="Reports">
        <Filters key={`${from}/${to}/${granularity}`} filters={filters} rhythmId={rhythmId} />
        {reversed && <p role="alert">To must be on or after From.</p>}
        <RhythmPicker selectedId={rhythmId} filters={filters} />
      </Section>
      {rhythmId && !rhythm.success && <p role="alert">This rhythm ID is invalid.</p>}
      {rhythm.success && !reversed && <Report id={rhythm.data} filters={filters} />}
    </>
  );
}

function Filters({ filters, rhythmId }: { filters: ReportFilters; rhythmId?: string }) {
  const navigate = useNavigate();
  const [error, setError] = useState("");

  return (
    <form
      aria-label="Report filters"
      className="flex flex-wrap items-end gap-[1ch]"
      onSubmit={(event) => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        const parsed = zGetRhythmReportQuery.safeParse(Object.fromEntries(fields));
        if (!parsed.success) {
          setError("Enter both dates and choose a granularity.");
          return;
        }
        if (parsed.data.from > parsed.data.to) {
          setError("To must be on or after From.");
          return;
        }
        setError("");
        const values = toReportSearch(parsed.data);
        void (rhythmId
          ? navigate({
              to: "/rhythms/reports/$rhythmId",
              params: { rhythmId },
              search: (previous) => ({ ...previous, ...values }),
            })
          : navigate({
              to: "/rhythms/reports",
              search: (previous) => ({ ...previous, ...values }),
            }));
      }}
    >
      <TextField label="From" name="from" type="date" defaultValue={filters.from} required />
      <TextField label="To" name="to" type="date" defaultValue={filters.to} required />
      <SelectField
        label="Granularity"
        name="granularity"
        defaultValue={filters.granularity}
        options={granularityOptions}
      />
      <Button type="submit" size="sm">
        Apply filters
      </Button>
      {error && (
        <p role="alert" className="basis-full">
          {error}
        </p>
      )}
    </form>
  );
}

function RhythmPicker({ selectedId, filters }: { selectedId?: string; filters: ReportFilters }) {
  const list = useQuery({ ...listRhythmsOptions(), meta: { handledByRoute: true } });
  if (list.isPending) return <p role="status">Loading rhythms…</p>;
  if (list.isError) return <LoadError error={list.error} onRetry={() => list.refetch()} />;
  if (list.data.length === 0) return <p className="text-muted-foreground">No rhythms yet.</p>;

  const sorted = [...list.data].sort(
    (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
  );

  return (
    <details open={!selectedId} key={selectedId ?? "all"} className="min-w-0">
      <summary className="cursor-pointer font-semibold">Choose a rhythm</summary>
      <ul aria-label="Rhythms for reports" className="mt-1 divide-y divide-border">
        {sorted.map((rhythm, index) => (
          <li key={rhythm.id}>
            <Link
              to="/rhythms/reports/$rhythmId"
              params={{ rhythmId: rhythm.id }}
              search={(previous) => ({ ...previous, ...toReportSearch(filters) })}
              className="grid min-w-0 gap-1 px-[1ch] py-2 hover:bg-surface-2"
            >
              <span className="font-bold wrap-anywhere text-accent-ink">{rhythm.name}</span>
              <span className="text-xs text-muted-foreground">
                {rhythmKindLabels[rhythm.kind]}
                {(sorted[index - 1]?.name === rhythm.name ||
                  sorted[index + 1]?.name === rhythm.name) &&
                  ` · ID ${rhythm.id.slice(-8)}`}
              </span>
              <RhythmDates rhythm={rhythm} />
            </Link>
          </li>
        ))}
      </ul>
    </details>
  );
}

function RhythmDates({ rhythm }: { rhythm: Rhythm }) {
  const start = rhythm.versions[0]!.starts_on;
  return (
    <span className="flex flex-wrap gap-x-[2ch] text-xs text-muted-foreground">
      <span>
        Start <time dateTime={start}>{start}</time>
      </span>
      {rhythm.ended_periods.map(({ starts_on, ends_on }) => (
        <span key={starts_on}>
          Ended {ends_on ? dateRange(starts_on, ends_on) : `from ${starts_on}`}
        </span>
      ))}
      {rhythm.pauses.map(({ id, starts_on, ends_on }) => (
        <span key={id}>Pause {dateRange(starts_on, ends_on)}</span>
      ))}
    </span>
  );
}

function Report({ id, filters }: { id: string; filters: ReportFilters }) {
  const report = useQuery({
    ...getRhythmReportOptions({ path: { id }, query: filters }),
    meta: { handledByRoute: true },
  });
  if (report.isPending) return <p role="status">Loading report…</p>;
  if (report.isError) return <LoadError error={report.error} onRetry={() => report.refetch()} />;

  const { rhythm, from, to } = report.data;
  return (
    <>
      <header className="grid min-w-0 gap-1">
        <h3 className="font-bold wrap-anywhere">{rhythm.name}</h3>
        <p className="text-xs text-muted-foreground">
          {rhythmKindLabels[rhythm.kind]} · {dateRange(from, to)}
        </p>
        <RhythmDates rhythm={rhythm} />
      </header>
      <ReportResults report={report.data} />
    </>
  );
}
