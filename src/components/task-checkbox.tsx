import { type QueryClient, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { type Task, type TaskStatus, updateTask } from "../api/generated";
import { updateTaskMutation } from "../api/generated/@tanstack/react-query.gen";
import { plural } from "../lib/plural";
import { describeError, isUnauthorized } from "../lib/problem";
import { cancelTaskQueries, patchCachedTasks, refreshTasks } from "../lib/task-cache";
import { Button } from "./ui/button";
import { Checkbox } from "./ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "./ui/dialog";
import { toast } from "./ui/sonner";

const checkedState = { todo: false, doing: "indeterminate", done: true } as const;
const nextStatus: Record<TaskStatus, TaskStatus> = { todo: "doing", doing: "done", done: "todo" };
const statusMutationKey = ["taskStatus"];
const pendingStatusRefresh = new WeakMap<QueryClient, Set<string>>();

function refreshAfterStatusChanges(queryClient: QueryClient, ids: string[]) {
  const queued = pendingStatusRefresh.get(queryClient);
  if (queued) {
    for (const id of ids) queued.add(id);
    return;
  }

  const changed = new Set(ids);
  pendingStatusRefresh.set(queryClient, changed);
  // onSettled runs before the mutation leaves the pending state.
  const unsubscribe = queryClient.getMutationCache().subscribe(() => {
    if (queryClient.isMutating({ mutationKey: statusMutationKey }) > 0) return;
    unsubscribe();
    pendingStatusRefresh.delete(queryClient);
    refreshTasks(queryClient, [...changed]);
  });
}

function useTaskStatus(task: Task) {
  const queryClient = useQueryClient();
  const setStatus = (status: TaskStatus, updatedAt: string) =>
    patchCachedTasks(queryClient, [task.id], { status, updated_at: updatedAt });

  return useMutation({
    ...updateTaskMutation(),
    mutationKey: statusMutationKey,
    meta: { showsOwnError: true },
    scope: { id: `task-status-${task.id}` },
    onMutate: async ({ body }) => {
      await cancelTaskQueries(queryClient, [task.id]);
      const previous = { status: task.status, updatedAt: task.updated_at };
      setStatus(body?.status ?? previous.status, new Date().toISOString());
      return previous;
    },
    onError: (error, _variables, previous) => {
      if (previous) setStatus(previous.status, previous.updatedAt);
      if (!isUnauthorized(error))
        toast.error("Couldn't update task.", { description: describeError(error) });
    },
    onSettled: () => refreshAfterStatusChanges(queryClient, [task.id]),
  });
}

type Completion = { task: Task; saved?: Task };

function useCompleteTasks() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationKey: statusMutationKey,
    meta: { showsOwnError: true },
    mutationFn: (tasks: Task[]) =>
      Promise.all(
        tasks.map(({ id }) =>
          updateTask({ path: { id }, body: { status: "done" } }).then(({ data }) => data),
        ),
      ),
    onMutate: async (tasks) => {
      const ids = tasks.map(({ id }) => id);
      await cancelTaskQueries(queryClient, ids);
      patchCachedTasks(queryClient, ids, { status: "done", updated_at: new Date().toISOString() });
    },
    onSuccess: (saved, tasks) => {
      const completions: Completion[] = tasks.map((task, index) => ({ task, saved: saved[index] }));
      for (const { task, saved } of completions) {
        const { status, updated_at } = saved ?? task;
        patchCachedTasks(queryClient, [task.id], { status, updated_at });
      }
      const failed = completions.filter(({ saved }) => !saved).map(({ task }) => task.title);
      if (failed.length > 0)
        toast.error("Couldn't complete every task.", {
          description: `Still pending: ${failed.join(", ")}.`,
        });
    },
    onError: (error, tasks) => {
      for (const { id, status, updated_at } of tasks) {
        patchCachedTasks(queryClient, [id], { status, updated_at });
      }
      if (!isUnauthorized(error))
        toast.error("Couldn't complete the tasks.", { description: describeError(error) });
    },
    onSettled: (_data, _error, tasks) =>
      refreshAfterStatusChanges(
        queryClient,
        tasks.map(({ id }) => id),
      ),
  });
}

function CompleteSubtasksPrompt({
  pending,
  onOnlyThis,
  onAll,
  onCancel,
}: {
  pending: number;
  onOnlyThis: () => void;
  onAll: () => void;
  onCancel: () => void;
}) {
  const question = `Complete its ${plural(pending, "pending subtask")} too?`;
  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent label="Complete task" showCloseButton={false}>
        <DialogTitle className="sr-only">Complete task</DialogTitle>
        <DialogDescription>{question}</DialogDescription>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onCancel}>
            cancel
          </Button>
          <Button type="button" variant="secondary" onClick={onOnlyThis}>
            only this task
          </Button>
          <Button type="button" variant="default" onClick={onAll}>
            all
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function TaskCheckbox({ task, subtasks }: { task: Task; subtasks?: () => Task[] }) {
  const update = useTaskStatus(task);
  const completeAll = useCompleteTasks();
  const [pendingToConfirm, setPendingToConfirm] = useState<Task[]>();
  const next = nextStatus[task.status];
  const setNext = () => update.mutate({ path: { id: task.id }, body: { status: next } });

  const change = () => {
    const pending =
      next === "done" ? (subtasks?.().filter((subtask) => subtask.status !== "done") ?? []) : [];
    if (pending.length > 0) setPendingToConfirm(pending);
    else setNext();
  };

  return (
    <>
      <Checkbox
        checked={checkedState[task.status]}
        disabled={next === "done" && !subtasks}
        aria-label={`${task.title}: ${task.status}`}
        onCheckedChange={change}
      />
      {pendingToConfirm && (
        <CompleteSubtasksPrompt
          pending={pendingToConfirm.length}
          onCancel={() => setPendingToConfirm(undefined)}
          onOnlyThis={() => {
            setPendingToConfirm(undefined);
            setNext();
          }}
          onAll={() => {
            setPendingToConfirm(undefined);
            completeAll.mutate([task, ...pendingToConfirm]);
          }}
        />
      )}
    </>
  );
}
