import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { Task } from "../api/generated";
import { deleteTaskMutation } from "../api/generated/@tanstack/react-query.gen";
import { plural } from "../lib/plural";
import { refreshTasks } from "../lib/task-cache";
import { ConfirmDialog } from "./confirm-dialog";
import { Button } from "./ui/button";

export function TaskDelete({
  task,
  subtasks,
  onDeleted,
  className,
}: {
  task: Task;
  subtasks?: Task[];
  onDeleted?: () => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const count = subtasks?.length;
  const remove = useMutation({
    ...deleteTaskMutation(),
    meta: { showsOwnError: true },
    onSuccess: () => {
      setOpen(false);
      onDeleted?.();
      refreshTasks(queryClient, [task.id, ...(subtasks ?? []).map(({ id }) => id)]);
    },
  });

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={setOpen}
      trigger={
        <Button
          type="button"
          variant="destructive"
          size="sm"
          className={className}
          aria-label={`Delete ${task.title}`}
          title="Delete task"
        >
          <span aria-hidden>delete</span>
        </Button>
      }
      title="Delete task?"
      description={
        count === undefined
          ? "Checking the subtasks that would go with this task..."
          : count === 0
            ? "Remove this task from your list?"
            : `Delete this task and its ${plural(count, "subtask")}?`
      }
      confirmDisabled={count === undefined}
      confirmLabel="delete task"
      status={remove}
      onConfirm={() => remove.mutate({ path: { id: task.id } })}
    >
      <p className="max-h-[35dvh] overflow-y-auto wrap-anywhere whitespace-pre-wrap">
        {task.title}
      </p>
    </ConfirmDialog>
  );
}
