import { useState } from "react";
import type { RhythmDayItem, RhythmNoteInput } from "../../api/generated";
import { zPutRhythmNoteBody } from "../../api/generated/zod.gen";
import { Button } from "../../components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "../../components/ui/collapsible";
import { Textarea } from "../../components/ui/input";

export function DayNote({
  item,
  readOnly,
  disabled,
  onSave,
}: {
  item: RhythmDayItem;
  readOnly: boolean;
  disabled: boolean;
  onSave: (note: RhythmNoteInput | null, onSuccess: () => void) => void;
}) {
  const [draft, setDraft] = useState<string>();
  const [error, setError] = useState<string>();
  const text = draft ?? item.note?.text ?? "";
  const label = `Rhythm Note for ${item.name}`;

  return (
    <Collapsible>
      <CollapsibleTrigger asChild>
        <Button type="button" variant="link" size="sm" aria-label={label} className="group">
          <span aria-hidden className="group-aria-expanded:hidden">
            ▸
          </span>
          <span aria-hidden className="hidden group-aria-expanded:inline">
            ▾
          </span>
          {item.note ? "Rhythm Note" : "Add note"}
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <form
          className="grid min-w-0 gap-1 pt-1"
          onSubmit={(event) => {
            event.preventDefault();
            if (disabled) return;
            const value = zPutRhythmNoteBody.safeParse({ text: text.trim() });
            if (!value.success || [...value.data.text].length > 500) {
              setError("Enter a note with 1 to 500 characters.");
              return;
            }
            setError(undefined);
            onSave(value.data, () => setDraft(undefined));
          }}
        >
          <Textarea
            className="min-h-[3lh] text-xs"
            aria-label={label}
            aria-invalid={error ? true : undefined}
            value={text}
            readOnly={readOnly}
            disabled={disabled && !readOnly}
            onChange={(event) => {
              setDraft(event.target.value);
              setError(undefined);
            }}
          />
          {error && (
            <p role="alert" className="text-xs text-red-ink">
              {error}
            </p>
          )}
          {!readOnly && (
            <div className="flex flex-wrap gap-1">
              <Button
                type="submit"
                variant="outline"
                size="sm"
                disabled={disabled || text.trim() === (item.note?.text ?? "")}
              >
                Save note
              </Button>
              {item.note && (
                <Button
                  type="button"
                  variant="bracket"
                  size="sm"
                  disabled={disabled}
                  onClick={() => {
                    setError(undefined);
                    onSave(null, () => setDraft(undefined));
                  }}
                >
                  Remove note
                </Button>
              )}
            </div>
          )}
        </form>
      </CollapsibleContent>
    </Collapsible>
  );
}
