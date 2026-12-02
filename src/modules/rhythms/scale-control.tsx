import type { RhythmDayItem, RhythmEntryInput } from "../../api/generated";
import { Button } from "../../components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../components/ui/select";

export function ScaleControl({
  item,
  disabled,
  onSave,
}: {
  item: RhythmDayItem;
  disabled: boolean;
  onSave: (entry: RhythmEntryInput | null) => void;
}) {
  const level = item.entry?.type === "scale" ? item.entry.level_id : "";
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1">
      <Select
        value={level}
        disabled={disabled}
        onValueChange={(level_id) => onSave({ type: "scale", level_id })}
      >
        <SelectTrigger aria-label={`${item.name} level`} className="h-6 min-w-0 flex-1 text-xs">
          <SelectValue placeholder="Select level" />
        </SelectTrigger>
        <SelectContent>
          {item.values.map(({ id, label }) => (
            <SelectItem key={id} value={id}>
              {label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button
        type="button"
        variant="bracket"
        size="sm"
        aria-label={`Clear ${item.name}`}
        disabled={disabled || !level}
        onClick={() => onSave(null)}
      >
        Clear
      </Button>
    </div>
  );
}
