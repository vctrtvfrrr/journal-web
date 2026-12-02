import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { listRhythmsOptions } from "../../api/generated/@tanstack/react-query.gen";
import type { Rhythm } from "../../api/generated";
import { LoadError } from "../../components/load-error";
import { Badge } from "../../components/ui/badge";
import { buttonVariants } from "../../components/ui/button";
import { browserTimeZone, todayIn } from "../../lib/agenda-dates";
import { Section } from "../section";

export const rhythmKindLabels = {
  check: "Check",
  counter: "Counter",
  scale: "Scale",
  tag: "Tag",
} satisfies Record<Rhythm["kind"], string>;

export function RhythmList() {
  const rhythms = useQuery({ ...listRhythmsOptions(), meta: { handledByRoute: true } });
  const today = todayIn(browserTimeZone());

  return (
    <Section title="Manage">
      <Link to="/rhythms/manage/new" className={buttonVariants({ className: "w-fit", size: "sm" })}>
        New rhythm
      </Link>
      {rhythms.isPending && <p role="status">Loading rhythms…</p>}
      {rhythms.isError && <LoadError error={rhythms.error} onRetry={() => rhythms.refetch()} />}
      {rhythms.data?.length === 0 && <p className="text-muted-foreground">No rhythms yet.</p>}
      {!!rhythms.data?.length && <RhythmRows rhythms={rhythms.data} today={today} />}
    </Section>
  );
}

function RhythmRows({ rhythms, today }: { rhythms: Rhythm[]; today: string }) {
  const counts = new Map<string, number>();
  for (const rhythm of rhythms) {
    const key = identityKey(rhythm);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const sorted = [...rhythms].sort(
    (a, b) =>
      a.name.localeCompare(b.name) ||
      a.kind.localeCompare(b.kind) ||
      a.versions[0]!.starts_on.localeCompare(b.versions[0]!.starts_on) ||
      a.id.localeCompare(b.id),
  );

  return (
    <ul aria-label="Rhythms" className="divide-y divide-border">
      {sorted.map((rhythm) => {
        const start = rhythm.versions[0]!.starts_on;
        const ended = rhythm.ended_periods.some(
          (period) => period.starts_on <= today && (!period.ends_on || period.ends_on >= today),
        );
        const paused = rhythm.pauses.some(
          (pause) => pause.starts_on <= today && pause.ends_on >= today,
        );

        return (
          <li key={rhythm.id}>
            <Link
              to="/rhythms/manage/$rhythmId"
              params={{ rhythmId: rhythm.id }}
              className="grid min-w-0 gap-1 px-[1ch] py-2 hover:bg-surface-2"
            >
              <span className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 font-bold wrap-anywhere text-accent-ink">
                  {rhythm.name}
                </span>
                {ended && <Badge variant="secondary">Ended</Badge>}
                {!ended && paused && <Badge variant="warning">Paused</Badge>}
              </span>
              <span className="flex flex-wrap gap-x-[2ch] text-xs text-muted-foreground">
                <span>{rhythmKindLabels[rhythm.kind]}</span>
                <span>
                  Start <time dateTime={start}>{start}</time>
                </span>
              </span>
              {(counts.get(identityKey(rhythm)) ?? 0) > 1 && (
                <span className="text-xs wrap-anywhere text-muted-foreground">ID {rhythm.id}</span>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function identityKey(rhythm: Rhythm) {
  return JSON.stringify([rhythm.name, rhythm.kind, rhythm.versions[0]!.starts_on]);
}
