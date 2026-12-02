import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import type { Rhythm } from "../../api/generated";
import {
  createRhythmPauseMutation,
  deleteRhythmMutation,
  deleteRhythmPauseMutation,
  endRhythmMutation,
  getRhythmQueryKey,
  reactivateRhythmMutation,
} from "../../api/generated/@tanstack/react-query.gen";
import {
  zCreateRhythmPauseBody,
  zEndRhythmBody,
  zReactivateRhythmBody,
} from "../../api/generated/zod.gen";
import { ConfirmDialog } from "../../components/confirm-dialog";
import { Button } from "../../components/ui/button";
import { Section } from "../section";
import { formText, TextField } from "./manage-fields";
import { refreshRhythms, SaveFeedback, useRhythmSave, validationMessage } from "./manage-save";
import { rhythmReportQueryKey } from "./report-query";

export function RhythmLifecycle({ rhythm, today }: { rhythm: Rhythm; today: string }) {
  const { id } = rhythm;
  const path = { id };
  const start = rhythm.versions[0]!.starts_on;
  const defaultDate = today < start ? start : today;
  const openEnd = rhythm.ended_periods.find((period) => period.ends_on === null);
  const pause = useRhythmSave(id, createRhythmPauseMutation());
  const removePause = useRhythmSave(id, deleteRhythmPauseMutation());
  const end = useRhythmSave(id, endRhythmMutation());
  const reactivate = useRhythmSave(id, reactivateRhythmMutation());

  return (
    <>
      <Section title="Pauses">
        {rhythm.pauses.length > 0 && (
          <ul aria-label="Pauses" className="grid gap-1">
            {rhythm.pauses.map(({ id: pause_id, starts_on, ends_on }) => (
              <li key={pause_id} className="flex flex-wrap items-center gap-x-[2ch] gap-y-1">
                <span>
                  <time dateTime={starts_on}>{starts_on}</time> through{" "}
                  <time dateTime={ends_on}>{ends_on}</time>
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label={`Remove pause from ${starts_on} through ${ends_on}`}
                  disabled={removePause.isPending}
                  onClick={() => removePause.mutate({ path: { id, pause_id } })}
                >
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        )}
        <SaveFeedback error={removePause.error} />
        <DateAction
          label="Pause"
          submitLabel="Add pause"
          mutation={pause}
          success="Pause added."
          onSave={(form) => {
            const parsed = zCreateRhythmPauseBody.safeParse({
              starts_on: formText(form, "start"),
              ends_on: formText(form, "end"),
            });
            if (!parsed.success) return validationMessage(parsed.error);
            pause.mutate({ path, body: parsed.data });
          }}
        >
          <TextField
            label="Pause start"
            name="start"
            type="date"
            defaultValue={defaultDate}
            required
          />
          <TextField label="Pause end" name="end" type="date" defaultValue={defaultDate} required />
        </DateAction>
      </Section>
      <Section title="End and reactivation">
        {rhythm.ended_periods.length > 0 && (
          <ul aria-label="Ended periods" className="grid gap-1">
            {rhythm.ended_periods.map(({ starts_on, ends_on }) => (
              <li key={starts_on}>
                {ends_on || starts_on <= today ? "Ended " : "End starts "}
                <time dateTime={starts_on}>{starts_on}</time>
                {ends_on && (
                  <>
                    {" "}
                    through <time dateTime={ends_on}>{ends_on}</time>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
        {!openEnd && reactivate.isSuccess && <p role="status">Rhythm reactivated.</p>}
        {openEnd ? (
          <DateAction
            key="reactivate"
            label="Reactivation"
            submitLabel="Reactivate rhythm"
            mutation={reactivate}
            onSave={(form) => {
              const parsed = zReactivateRhythmBody.safeParse({ on: formText(form, "date") });
              if (!parsed.success) return validationMessage(parsed.error);
              reactivate.mutate({ path, body: parsed.data });
            }}
          >
            <TextField
              label="Reactivation date"
              name="date"
              type="date"
              defaultValue={today < openEnd.starts_on ? openEnd.starts_on : today}
              required
            />
          </DateAction>
        ) : (
          <DateAction
            key="end"
            label="End"
            submitLabel="End rhythm"
            mutation={end}
            onSave={(form) => {
              const parsed = zEndRhythmBody.safeParse({ starts_on: formText(form, "date") });
              if (!parsed.success) return validationMessage(parsed.error);
              reactivate.reset();
              end.mutate({ path, body: parsed.data });
            }}
          >
            <TextField
              label="End date"
              name="date"
              type="date"
              defaultValue={defaultDate}
              required
            />
          </DateAction>
        )}
      </Section>
      <DeleteRhythm rhythm={rhythm} />
    </>
  );
}

function DateAction({
  label,
  submitLabel,
  success,
  mutation,
  onSave,
  children,
}: {
  label: string;
  submitLabel: string;
  success?: string;
  mutation: { isPending: boolean; isSuccess: boolean; error: unknown; reset: () => void };
  onSave: (form: FormData) => string | void;
  children: ReactNode;
}) {
  const [invalid, setInvalid] = useState<string>();
  return (
    <form
      aria-label={label}
      onSubmit={(event) => {
        event.preventDefault();
        mutation.reset();
        setInvalid(onSave(new FormData(event.currentTarget)) || undefined);
      }}
    >
      <fieldset
        className="grid min-w-0 items-end gap-2 sm:grid-cols-[repeat(auto-fit,minmax(11rem,1fr))]"
        disabled={mutation.isPending}
      >
        {children}
        <Button type="submit" variant="outline" className="w-fit">
          {submitLabel}
        </Button>
        <div className="contents sm:[&>*]:col-span-full">
          <SaveFeedback
            invalid={invalid}
            error={mutation.error}
            saved={mutation.isSuccess ? success : undefined}
          />
        </div>
      </fieldset>
    </form>
  );
}

function DeleteRhythm({ rhythm }: { rhythm: Rhythm }) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const cache = useQueryClient();
  const path = { id: rhythm.id };
  const remove = useMutation({
    ...deleteRhythmMutation(),
    scope: { id: rhythm.id },
    meta: { showsOwnError: true },
    onSuccess: async () => {
      setOpen(false);
      await refreshRhythms(cache);
      await navigate({ to: "/rhythms/manage" });
      cache.removeQueries({ queryKey: getRhythmQueryKey({ path }) });
      cache.removeQueries({ queryKey: rhythmReportQueryKey(rhythm.id) });
    },
  });

  return (
    <Section title="Delete">
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        trigger={
          <Button type="button" className="w-fit" variant="destructive">
            Delete rhythm
          </Button>
        }
        title="Delete rhythm?"
        description={`Permanently delete "${rhythm.name}" and its configuration? A rhythm must have no entries or notes to be deleted.`}
        confirmLabel="Delete rhythm"
        status={remove}
        onConfirm={() => remove.mutate({ path })}
      />
    </Section>
  );
}
