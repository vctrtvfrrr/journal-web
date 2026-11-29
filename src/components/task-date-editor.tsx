import { useId, useState } from "react";
import type { Task } from "../api/generated";
import { zTaskChanges } from "../api/generated/zod.gen";
import { apiTrim } from "../lib/api-trim";
import { describeError, fieldError } from "../lib/problem";
import { Field } from "./field";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

const dateChanges = zTaskChanges.pick({ date: true });

export function TaskDateEditor({
  date,
  onSave,
  onDone,
}: {
  date: Task["date"];
  onSave: (date: Task["date"]) => Promise<unknown>;
  onDone: () => void;
}) {
  const id = useId();
  const [value, setValue] = useState(date ?? "");
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  async function save() {
    const next = apiTrim(value) || null;
    const parsed = dateChanges.safeParse({ date: next });
    if (!parsed.success) {
      setError("Enter a date such as 2027, 2027-02, 2027-02-28, or 2027-02-28T09:15.");
      return;
    }
    setSaving(true);
    try {
      await onSave(next);
      onDone();
    } catch (failure) {
      setError(fieldError(failure, "date") ?? describeError(failure));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      className="grid gap-1"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
      noValidate
    >
      <Field
        label="Date"
        htmlFor={id}
        error={error}
        hint="YYYY, YYYY-MM, YYYY-MM-DD, YYYY-MM-DDTHH, or YYYY-MM-DDTHH:MM"
      >
        <Input
          id={id}
          autoFocus
          autoComplete="off"
          aria-invalid={!!error}
          readOnly={saving}
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            setError(undefined);
          }}
        />
      </Field>
      <div className="flex gap-[1ch]">
        <Button type="submit" size="sm" disabled={saving}>
          save date
        </Button>
        <Button type="button" size="sm" variant="secondary" disabled={saving} onClick={onDone}>
          cancel
        </Button>
      </div>
    </form>
  );
}
