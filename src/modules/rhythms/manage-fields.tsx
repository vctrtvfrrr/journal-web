import { useId, useState, type ComponentProps } from "react";
import type {
  RhythmCounterUnit,
  RhythmKind,
  RhythmValueInput,
  RhythmVersion,
} from "../../api/generated";
import { zRhythmDirection, zRhythmTargetPeriod, zRhythmWeekday } from "../../api/generated/zod.gen";
import { Field } from "../../components/field";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { rhythmKindLabels } from "./manage";

type Option = { value: string; label: string };

export function TextField({
  label,
  hint,
  ...props
}: ComponentProps<typeof Input> & { label: string; hint?: string }) {
  const id = useId();
  return (
    <Field label={label} htmlFor={id} hint={hint}>
      <Input id={id} {...props} />
    </Field>
  );
}

export function SelectField({
  label,
  options,
  ...props
}: Omit<ComponentProps<"select">, "children"> & { label: string; options: Option[] }) {
  const id = useId();
  return (
    <Field label={label} htmlFor={id}>
      <select
        id={id}
        className="h-7 w-full min-w-0 border border-border-strong bg-background px-[1ch] text-foreground outline-none focus-visible:border-accent"
        {...props}
      >
        {options.map(({ value, label }) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </Field>
  );
}

export const kindOptions = Object.entries(rhythmKindLabels).map(([value, label]) => ({
  value,
  label,
}));

function option(value: string, label = value[0]!.toUpperCase() + value.slice(1)) {
  return { value, label };
}

export type DraftValue = RhythmValueInput & { key: string };

let nextDraftId = 0;

export function newDraftValue(): DraftValue {
  return { key: `draft-${nextDraftId++}`, label: "" };
}

export function CatalogFields({
  kind,
  values,
  onChange,
}: {
  kind: "scale" | "tag";
  values: DraftValue[];
  onChange: (values: DraftValue[]) => void;
}) {
  const scale = kind === "scale";
  const rowLabel = scale ? "Level" : "Value";
  const minimum = scale ? 2 : 1;

  function move(from: number, to: number) {
    const reordered = [...values];
    const [value] = reordered.splice(from, 1);
    reordered.splice(to, 0, value!);
    onChange(reordered);
  }

  return (
    <fieldset className="grid min-w-0 gap-2">
      <legend className="pb-1 text-xs font-bold text-muted-foreground">
        {scale ? "Levels, lowest to highest" : "Tag values"}
      </legend>
      {values.map((value, index) => (
        <div
          key={value.key}
          className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-end gap-1"
        >
          <TextField
            label={`${rowLabel} ${index + 1}`}
            value={value.label}
            required
            onChange={(event) =>
              onChange(
                values.map((row) =>
                  row.key === value.key ? { ...row, label: event.target.value } : row,
                ),
              )
            }
          />
          <div className="flex gap-1">
            {scale && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label={`Move level ${index + 1} up`}
                  disabled={index === 0}
                  onClick={() => move(index, index - 1)}
                >
                  ↑
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label={`Move level ${index + 1} down`}
                  disabled={index === values.length - 1}
                  onClick={() => move(index, index + 1)}
                >
                  ↓
                </Button>
              </>
            )}
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label={`Remove ${rowLabel.toLowerCase()} ${index + 1}`}
              disabled={values.length <= minimum}
              onClick={() => onChange(values.filter((row) => row.key !== value.key))}
            >
              ×
            </Button>
          </div>
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="w-fit"
        onClick={() => onChange([...values, newDraftValue()])}
      >
        Add {rowLabel.toLowerCase()}
      </Button>
    </fieldset>
  );
}

export function UnitFields({ unit }: { unit?: RhythmCounterUnit }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <TextField label="Unit (singular)" name="unit" required defaultValue={unit?.singular} />
      <TextField label="Unit (plural)" name="unitPlural" defaultValue={unit?.plural} />
    </div>
  );
}

export function readUnit(form: FormData) {
  return { singular: formText(form, "unit"), plural: formText(form, "unitPlural") || undefined };
}

const schedules = [
  option("", "None"),
  option("daily", "Every day"),
  option("weekdays", "Days of the week"),
  option("month_day", "Day of the month"),
  option("month_last_day", "Last day of the month"),
];

const directions = zRhythmDirection.options.map((direction) => option(direction));

export function ConfigurationFields({
  kind,
  levels,
  version,
}: {
  kind: RhythmKind;
  levels: Option[];
  version?: RhythmVersion;
}) {
  const [schedule, setSchedule] = useState<string>(version?.schedule?.type ?? "");

  return (
    <div className="grid gap-2">
      {kind !== "tag" && (
        <SelectField
          label="Direction"
          name="direction"
          options={directions}
          defaultValue={version?.direction ?? "good"}
        />
      )}
      {kind === "scale" ? (
        <SelectField
          label="Target level"
          name="targetLevel"
          options={[option("", "None"), ...levels]}
          defaultValue={version?.target_level_id ?? ""}
        />
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          <TextField
            label="Target"
            hint="Leave blank for no Target."
            name="target"
            type="number"
            min="0"
            step={kind === "counter" ? "0.001" : "1"}
            defaultValue={version?.target ?? ""}
          />
          <SelectField
            label="Target Period"
            name="targetPeriod"
            options={zRhythmTargetPeriod.options.map((period) => option(period))}
            defaultValue={version?.target_period ?? "day"}
          />
        </div>
      )}
      {kind === "counter" && (
        <TextField
          label="Step"
          name="step"
          type="number"
          min="0.001"
          step="0.001"
          defaultValue={version?.step ?? "1"}
        />
      )}
      <SelectField
        label="Scheduled Days"
        name="schedule"
        options={schedules}
        value={schedule}
        onChange={(event) => setSchedule(event.target.value)}
      />
      {schedule === "weekdays" && (
        <fieldset className="grid min-w-0 gap-1">
          <legend className="text-xs text-muted-foreground">Days of the week</legend>
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            {zRhythmWeekday.options.map((day) => (
              <label key={day} className="inline-flex items-center gap-1">
                <input
                  type="checkbox"
                  name="weekdays"
                  value={day}
                  defaultChecked={
                    version?.schedule?.type === "weekdays" &&
                    version.schedule.weekdays.includes(day)
                  }
                  className="accent-accent"
                />
                {option(day).label}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {schedule === "month_day" && (
        <TextField
          label="Day of the month"
          name="monthDay"
          type="number"
          min="1"
          max="31"
          required
          defaultValue={version?.schedule?.type === "month_day" ? version.schedule.day : "1"}
        />
      )}
    </div>
  );
}

export function formText(form: FormData, key: string) {
  return String(form.get(key) ?? "").trim();
}

function formNumber(form: FormData, key: string) {
  const text = formText(form, key);
  return text ? Number(text) : undefined;
}

export function readConfiguration(form: FormData) {
  const scheduleType = formText(form, "schedule");
  const schedule = scheduleType
    ? {
        type: scheduleType,
        weekdays: scheduleType === "weekdays" ? form.getAll("weekdays") : undefined,
        day: scheduleType === "month_day" ? formNumber(form, "monthDay") : undefined,
      }
    : undefined;
  const target = formNumber(form, "target");
  const targetLevel = formText(form, "targetLevel") || undefined;
  return {
    targetLevel,
    settings: {
      direction: formText(form, "direction") || undefined,
      target,
      target_period: targetLevel
        ? "day"
        : target !== undefined
          ? formText(form, "targetPeriod")
          : undefined,
      step: formNumber(form, "step"),
      schedule,
    },
  };
}
