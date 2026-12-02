import { useState } from "react";
import type { RhythmDayItem, RhythmEntryInput } from "../../api/generated";
import { zRhythmCounterAmount } from "../../api/generated/zod.gen";
import { Button } from "../../components/ui/button";
import { ButtonGroup } from "../../components/ui/button-group";
import { Input } from "../../components/ui/input";

export function CounterControl({
  item,
  disabled,
  onSave,
}: {
  item: RhythmDayItem;
  disabled: boolean;
  onSave: (entry: RhythmEntryInput | null, onSuccess: () => void) => void;
}) {
  const amount = item.entry?.type === "counter" ? item.entry.amount : 0;
  const step = item.version.step ?? 1;
  const [draft, setDraft] = useState<string>();
  const [error, setError] = useState<string>();
  const value = draft ?? (amount === 0 ? "" : String(amount));
  const unit = amount === 1 ? item.counter_unit?.singular : item.counter_unit?.plural;

  function commit(direction = 0) {
    setError(undefined);
    if (disabled) return;
    if (value.trim() !== "" && !/^(?:\d+(?:\.\d{0,3})?|\.\d{1,3})$/.test(value.trim())) {
      setError("Enter a nonnegative amount with up to three decimal places.");
      return;
    }
    const next = Math.max(
      0,
      (Math.round(Number(value) * 1_000) + direction * Math.round(step * 1_000)) / 1_000,
    );
    if (next !== 0 && !zRhythmCounterAmount.safeParse(next).success) {
      setError("Enter an amount between 0 and 999999999.999.");
      return;
    }
    if (next === amount) {
      setDraft(undefined);
      return;
    }
    onSave(next === 0 ? null : { type: "counter", amount: next }, () => setDraft(undefined));
  }

  return (
    <form
      className="flex min-w-0 flex-wrap items-center gap-1"
      onSubmit={(event) => {
        event.preventDefault();
        commit();
      }}
      onBlur={(event) => {
        if (draft !== undefined && !event.currentTarget.contains(event.relatedTarget)) commit();
      }}
    >
      <ButtonGroup>
        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          aria-label={`Decrease ${item.name}`}
          title={`Decrease by ${step}`}
          disabled={disabled || Number(value) === 0}
          onClick={() => commit(-1)}
        >
          −
        </Button>
        <Input
          aria-label={`${item.name} amount`}
          aria-invalid={error ? true : undefined}
          className="h-6 w-[10ch] px-[0.5ch] text-xs tabular-nums"
          inputMode="decimal"
          value={value}
          disabled={disabled}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              setDraft(undefined);
              setError(undefined);
            }
          }}
        />
        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          aria-label={`Increase ${item.name}`}
          title={`Increase by ${step}`}
          disabled={disabled}
          onClick={() => commit(1)}
        >
          +
        </Button>
      </ButtonGroup>
      {unit && <span className="min-w-0 wrap-anywhere text-xs text-muted-foreground">{unit}</span>}
      {error && (
        <p role="alert" className="basis-full text-xs text-red-ink">
          {error}
        </p>
      )}
    </form>
  );
}
