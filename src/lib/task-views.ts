import type { ListTasksData, Task } from "../api/generated";
import { currentMinute, periodEnd, periodStart } from "./partial-date";
import { taskTree } from "./task-tree";

export type TaskView = "backlog" | "today" | "upcoming";
export type TaskDays = { today: string; tomorrow: string };

export function taskDays(now: Date): TaskDays {
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  return { today: currentMinute(now).slice(0, 10), tomorrow: currentMinute(tomorrow).slice(0, 10) };
}

export function taskViewQuery(
  project: string,
  view: TaskView,
  days: TaskDays,
): NonNullable<ListTasksData["query"]> {
  if (view === "today") return { project, to: days.today };
  if (view === "upcoming") return { project, from: days.tomorrow };
  return { project };
}

export function taskCreationDate(view: TaskView, days: TaskDays): string | null {
  if (view === "today") return days.today;
  if (view === "upcoming") return days.tomorrow;
  return null;
}

function compareDate(a: Task["date"], b: Task["date"]) {
  if (a === null) return b === null ? 0 : 1;
  if (b === null) return -1;
  return periodStart(a).localeCompare(periodStart(b)) || a.length - b.length;
}

function matchesRoot(task: Task, view: TaskView, { today, tomorrow }: TaskDays) {
  if (view === "backlog") return true;
  if (task.date === null) return false;
  const start = periodStart(task.date);
  if (view === "upcoming") return start >= periodStart(tomorrow);
  return (
    start <= periodEnd(today) &&
    (task.status !== "done" || periodEnd(task.date) >= periodStart(today))
  );
}

export function taskViewTree(tasks: Task[], view: TaskView, days: TaskDays) {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const visible = tasks.filter((task) => {
    let root: Task | undefined = task;
    while (root?.parent_id) root = byId.get(root.parent_id);
    return root !== undefined && matchesRoot(root, view, days);
  });
  return taskTree(visible, (a, b) => {
    const priority = a.priority - b.priority;
    const date = compareDate(a.date, b.date);
    return (
      (view === "upcoming" ? date || priority : priority || date) ||
      Date.parse(b.created_at) - Date.parse(a.created_at) ||
      a.id.localeCompare(b.id)
    );
  });
}
