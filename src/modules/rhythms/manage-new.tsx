import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import type { RhythmKind } from "../../api/generated";
import { createRhythmMutation } from "../../api/generated/@tanstack/react-query.gen";
import { zCreateRhythmBody, zRhythmKind } from "../../api/generated/zod.gen";
import { Button, buttonVariants } from "../../components/ui/button";
import { browserTimeZone, todayIn } from "../../lib/agenda-dates";
import { Section } from "../section";
import {
  CatalogFields,
  ConfigurationFields,
  kindOptions,
  newDraftValue,
  readConfiguration,
  readUnit,
  formText,
  SelectField,
  TextField,
  UnitFields,
  type DraftValue,
} from "./manage-fields";
import { refreshRhythms, SaveFeedback, validationMessage } from "./manage-save";

export function NewRhythm() {
  const navigate = useNavigate();
  const cache = useQueryClient();
  const [kind, setKind] = useState<RhythmKind>("check");
  const [values, setValues] = useState<DraftValue[]>([]);
  const [invalid, setInvalid] = useState("");
  const create = useMutation({
    ...createRhythmMutation(),
    meta: { showsOwnError: true },
    onSuccess: async (rhythm) => {
      await refreshRhythms(cache, rhythm);
      void navigate({ to: "/rhythms/manage/$rhythmId", params: { rhythmId: rhythm.id } });
    },
  });
  const catalog = kind === "scale" || kind === "tag";

  return (
    <Section title="New rhythm">
      <form
        aria-label="New rhythm"
        className="grid gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const { targetLevel, settings } = readConfiguration(form);
          const parsed = zCreateRhythmBody.safeParse({
            name: formText(form, "name"),
            kind,
            starts_on: formText(form, "date"),
            counter_unit: kind === "counter" ? readUnit(form) : undefined,
            values: catalog ? values.map((value) => value.label.trim()) : undefined,
            version: {
              ...settings,
              target_level_position: targetLevel
                ? values.findIndex(({ key }) => key === targetLevel) + 1
                : undefined,
            },
          });
          create.reset();
          setInvalid(parsed.success ? "" : validationMessage(parsed.error));
          if (parsed.success) create.mutate({ body: parsed.data });
        }}
      >
        <fieldset className="grid min-w-0 gap-2" disabled={create.isPending}>
          <TextField label="Name" name="name" required />
          <SelectField
            label="Kind"
            name="kind"
            options={kindOptions}
            value={kind}
            onChange={(event) => {
              const value = zRhythmKind.parse(event.target.value);
              setKind(value);
              setValues(
                value === "scale"
                  ? [newDraftValue(), newDraftValue()]
                  : value === "tag"
                    ? [newDraftValue()]
                    : [],
              );
            }}
          />
          <TextField
            label="Start date"
            name="date"
            type="date"
            defaultValue={todayIn(browserTimeZone())}
            required
          />
          {kind === "counter" && <UnitFields />}
          {catalog && <CatalogFields kind={kind} values={values} onChange={setValues} />}
          <ConfigurationFields
            key={kind}
            kind={kind}
            levels={values.map(({ key, label }, index) => ({
              value: key,
              label: label.trim() || `Level ${index + 1}`,
            }))}
          />
          <SaveFeedback invalid={invalid} error={create.error} />
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit">Create rhythm</Button>
            <Link to="/rhythms/manage" className={buttonVariants({ variant: "outline" })}>
              Cancel
            </Link>
          </div>
        </fieldset>
      </form>
    </Section>
  );
}
