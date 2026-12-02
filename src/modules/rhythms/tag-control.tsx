import type { RhythmDayItem, RhythmEntryInput } from "../../api/generated";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { ButtonGroup } from "../../components/ui/button-group";
import { Popover, PopoverContent, PopoverTrigger } from "../../components/ui/popover";

export function TagControl({
  item,
  disabled,
  readOnly,
  onSave,
}: {
  item: RhythmDayItem;
  disabled: boolean;
  readOnly: boolean;
  onSave: (entry: RhythmEntryInput | null) => void;
}) {
  const counts = new Map(
    item.entry?.type === "tag"
      ? item.entry.marks.map(({ value_id, count }) => [value_id, count])
      : [],
  );

  function change(valueId: string, delta: number) {
    const next = (counts.get(valueId) ?? 0) + delta;
    if (next === 0) counts.delete(valueId);
    else counts.set(valueId, next);
    const marks = [...counts].map(([value_id, count]) => ({ value_id, count }));
    onSave(marks.length ? { type: "tag", marks } : null);
  }

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1">
      {item.values.map(({ id, label }) => {
        const count = counts.get(id);
        return count === undefined ? null : (
          <Badge key={id} variant="outline" className="max-w-full min-w-0 shrink whitespace-normal">
            <span className="min-w-0 wrap-anywhere">{label}</span>
            <span className="shrink-0 tabular-nums">×{count}</span>
          </Badge>
        );
      })}
      <Popover>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label={`Edit ${item.name} tags`}
            disabled={readOnly}
          >
            Edit tags
          </Button>
        </PopoverTrigger>
        <PopoverContent
          aria-label={`${item.name} tags`}
          align="end"
          className="max-h-(--radix-popover-content-available-height) max-w-[calc(100vw-1rem)] overflow-y-auto"
        >
          <ul className="grid gap-2">
            {item.values.map(({ id, label }) => {
              const count = counts.get(id) ?? 0;
              return (
                <li key={id} className="flex min-w-0 items-center justify-between gap-2">
                  <span className="min-w-0 wrap-anywhere">{label}</span>
                  <ButtonGroup className="shrink-0 items-center">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      aria-label={`Remove ${label} mark`}
                      disabled={disabled || count === 0}
                      onClick={() => change(id, -1)}
                    >
                      −
                    </Button>
                    <span className="min-w-[3ch] px-[0.5ch] text-center text-xs tabular-nums">
                      {count}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      aria-label={`Add ${label} mark`}
                      disabled={disabled}
                      onClick={() => change(id, 1)}
                    >
                      +
                    </Button>
                  </ButtonGroup>
                </li>
              );
            })}
          </ul>
        </PopoverContent>
      </Popover>
    </div>
  );
}
