import { useQuery } from "@tanstack/react-query";
import { Link, getRouteApi } from "@tanstack/react-router";
import { useState } from "react";
import type { Rhythm } from "../../api/generated";
import {
  getRhythmOptions,
  putRhythmVersionMutation,
  updateRhythmMutation,
} from "../../api/generated/@tanstack/react-query.gen";
import {
  zPutRhythmVersionBody,
  zPutRhythmVersionPath,
  zRhythmId,
  zUpdateRhythmBody,
} from "../../api/generated/zod.gen";
import { LoadError } from "../../components/load-error";
import { Button, buttonVariants } from "../../components/ui/button";
import { browserTimeZone, todayIn } from "../../lib/agenda-dates";
import { Section } from "../section";
import { rhythmKindLabels } from "./manage";
import {
  CatalogFields,
  ConfigurationFields,
  formText,
  readConfiguration,
  readUnit,
  TextField,
  UnitFields,
  type DraftValue,
} from "./manage-fields";
import { RhythmLifecycle } from "./manage-lifecycle";
import { SaveFeedback, useRhythmSave, validationMessage } from "./manage-save";

const editRoute = getRouteApi("/home/rhythms/manage/$rhythmId");

export function EditRhythm() {
  const { rhythmId } = editRoute.useParams();
  const id = zRhythmId.safeParse(rhythmId).data;
  const rhythm = useQuery({
    ...getRhythmOptions({ path: { id: id ?? "" } }),
    enabled: id !== undefined,
    meta: { handledByRoute: true },
  });

  if (!id) return <p role="alert">This rhythm ID is invalid.</p>;
  if (rhythm.isPending) return <p role="status">Loading rhythm…</p>;
  if (rhythm.isError) return <LoadError error={rhythm.error} onRetry={() => rhythm.refetch()} />;
  return <RhythmEditor key={id} rhythm={rhythm.data} />;
}

function RhythmEditor({ rhythm }: { rhythm: Rhythm }) {
  const today = todayIn(browserTimeZone());
  const start = rhythm.versions[0]!.starts_on;
  return (
    <>
      <div className="flex flex-wrap items-baseline gap-x-[2ch] gap-y-1">
        <Link to="/rhythms/manage" className={buttonVariants({ variant: "link", size: "sm" })}>
          All rhythms
        </Link>
        <h3 className="min-w-0 font-bold wrap-anywhere">{rhythm.name}</h3>
        <span className="text-xs text-muted-foreground">
          {rhythmKindLabels[rhythm.kind]} · Start <time dateTime={start}>{start}</time>
        </span>
      </div>
      <RhythmDetails rhythm={rhythm} />
      <RhythmConfiguration rhythm={rhythm} today={today} />
      <RhythmLifecycle rhythm={rhythm} today={today} />
    </>
  );
}

function draftCatalog(values: Rhythm["values"]) {
  return values.map((value) => ({ ...value, key: value.id }));
}

function RhythmDetails({ rhythm }: { rhythm: Rhythm }) {
  const { kind, counter_unit } = rhythm;
  const catalog = kind === "scale" || kind === "tag";
  const [values, setValues] = useState<DraftValue[]>(() => draftCatalog(rhythm.values));
  const [invalid, setInvalid] = useState("");
  const change = useRhythmSave(rhythm.id, updateRhythmMutation());

  return (
    <Section title="Details">
      <form
        aria-label="Rhythm details"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const parsed = zUpdateRhythmBody.safeParse({
            name: formText(form, "name"),
            values: catalog
              ? values.map(({ id, label }) => ({ id, label: label.trim() }))
              : undefined,
            counter_unit: kind === "counter" ? readUnit(form) : undefined,
          });
          change.reset();
          setInvalid(parsed.success ? "" : validationMessage(parsed.error));
          if (parsed.success)
            change.mutate(
              { path: { id: rhythm.id }, body: parsed.data },
              { onSuccess: (updated) => setValues(draftCatalog(updated.values)) },
            );
        }}
      >
        <fieldset className="grid min-w-0 gap-2" disabled={change.isPending}>
          <TextField label="Name" name="name" required defaultValue={rhythm.name} />
          {counter_unit && <UnitFields unit={counter_unit} />}
          {catalog && <CatalogFields kind={kind} values={values} onChange={setValues} />}
          <SaveFeedback
            invalid={invalid}
            error={change.error}
            saved={change.isSuccess ? "Details saved." : undefined}
          />
          <Button type="submit" className="w-fit">
            Save details
          </Button>
        </fieldset>
      </form>
    </Section>
  );
}

function RhythmConfiguration({ rhythm, today }: { rhythm: Rhythm; today: string }) {
  const [date, setDate] = useState(today);
  const [invalid, setInvalid] = useState("");
  const change = useRhythmSave(rhythm.id, putRhythmVersionMutation());
  const version =
    rhythm.versions.findLast((version) => version.starts_on <= date) ?? rhythm.versions[0]!;

  return (
    <Section title="Configuration">
      <form
        aria-label="Rhythm configuration"
        onSubmit={(event) => {
          event.preventDefault();
          const { targetLevel, settings } = readConfiguration(new FormData(event.currentTarget));
          const path = zPutRhythmVersionPath.safeParse({ id: rhythm.id, starts_on: date });
          const body = zPutRhythmVersionBody.safeParse({
            ...settings,
            target_level_id: targetLevel,
          });
          change.reset();
          if (!path.success) {
            setInvalid("Choose a valid effective date.");
          } else if (!body.success) {
            setInvalid(validationMessage(body.error));
          } else {
            setInvalid("");
            change.mutate({ path: path.data, body: body.data });
          }
        }}
      >
        <fieldset className="grid min-w-0 gap-2" disabled={change.isPending}>
          <TextField
            label="Effective date"
            name="date"
            type="date"
            value={date}
            required
            hint="Choose when this configuration begins."
            onChange={(event) => {
              setDate(event.target.value);
              setInvalid("");
              change.reset();
            }}
          />
          <ConfigurationFields
            key={JSON.stringify(version)}
            kind={rhythm.kind}
            version={version}
            levels={rhythm.values.map(({ id, label }) => ({ value: id, label }))}
          />
          <SaveFeedback
            invalid={invalid}
            error={change.error}
            saved={change.isSuccess ? "Configuration saved." : undefined}
          />
          <Button type="submit" className="w-fit">
            Save configuration
          </Button>
        </fieldset>
      </form>
      <div className="grid gap-1">
        <h4 className="text-xs font-bold text-muted-foreground">Configuration dates</h4>
        <ul className="flex flex-wrap gap-1">
          {rhythm.versions.map(({ starts_on }) => (
            <li key={starts_on}>
              <Button
                type="button"
                size="sm"
                variant="outline"
                aria-label={`Edit configuration from ${starts_on}`}
                aria-pressed={starts_on === date}
                disabled={change.isPending}
                onClick={() => {
                  setDate(starts_on);
                  setInvalid("");
                  change.reset();
                }}
              >
                <time dateTime={starts_on}>{starts_on}</time>
              </Button>
            </li>
          ))}
        </ul>
      </div>
    </Section>
  );
}
