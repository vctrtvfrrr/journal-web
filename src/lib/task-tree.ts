import type { Task } from "../api/generated";

export type TaskNode = {
  task: Task;
  depth: number;
  pending: TaskNode[];
  completed: TaskNode[];
  children: TaskNode[];
};

type Level = Pick<TaskNode, "pending" | "completed" | "children">;
type TaskOrder = (a: Task, b: Task) => number;

export type TaskTree = Level & {
  node: (id: string) => TaskNode | undefined;
  canMove: (id: string, parentId: string | null) => boolean;
  ancestors: (id: string) => Task[];
  subtasks: (id: string) => Task[];
};

export const MAX_DEPTH = 4;

const childrenOfNode = (node: TaskNode) => node.children;

export const hasSubtasks = (node: TaskNode) => childrenOfNode(node).length > 0;

function height(node: TaskNode): number {
  return 1 + Math.max(0, ...childrenOfNode(node).map(height));
}

export function taskDescendants(node: TaskNode): Task[] {
  return childrenOfNode(node).flatMap((child) => [child.task, ...taskDescendants(child)]);
}

function contains(node: TaskNode, id: string): boolean {
  return node.task.id === id || childrenOfNode(node).some((child) => contains(child, id));
}

const isDone = (task: Task) => task.status === "done";
const isDoing = (task: Task) => task.status === "doing";

function byListOrder(a: TaskNode, b: TaskNode) {
  return a.task.priority - b.task.priority || Number(isDoing(b.task)) - Number(isDoing(a.task));
}

function byLatestUpdate(a: TaskNode, b: TaskNode) {
  return Date.parse(b.task.updated_at) - Date.parse(a.task.updated_at);
}

function level(children: TaskNode[], compare?: TaskOrder): Level {
  const ordered = compare ? children.toSorted((a, b) => compare(a.task, b.task)) : children;
  const pending = ordered.filter((child) => !isDone(child.task));
  const completed = ordered.filter((child) => isDone(child.task));
  if (compare) return { pending, completed, children: ordered };
  pending.sort(byListOrder);
  completed.sort(byLatestUpdate);
  return { pending, completed, children: [...pending, ...completed] };
}

export function taskTree(tasks: Task[], compare?: TaskOrder): TaskTree {
  const ids = new Set(tasks.map((task) => task.id));
  const childrenOf = Map.groupBy(tasks, (task) =>
    task.parent_id && ids.has(task.parent_id) ? task.parent_id : null,
  );
  const nodes = new Map<string, TaskNode>();

  const build = (task: Task, depth: number): TaskNode => {
    const node: TaskNode = { task, depth, pending: [], completed: [], children: [] };
    nodes.set(task.id, node);
    const children = (childrenOf.get(task.id) ?? []).map((child) => build(child, depth + 1));
    return Object.assign(node, level(children, compare));
  };

  const roots = (childrenOf.get(null) ?? []).map((task) => build(task, 1));
  const canMove = (id: string, parentId: string | null) => {
    const moved = nodes.get(id);
    if (!moved) return false;
    if (parentId === null) return true;
    const parent = nodes.get(parentId);
    if (!parent || contains(moved, parentId)) return false;
    return parent.depth + height(moved) <= MAX_DEPTH;
  };

  const ancestors = (id: string): Task[] => {
    const parentId = nodes.get(id)?.task.parent_id;
    const parent = parentId ? nodes.get(parentId) : undefined;
    return parent ? [...ancestors(parent.task.id), parent.task] : [];
  };

  const subtasks = (id: string) => {
    const node = nodes.get(id);
    return node ? taskDescendants(node) : [];
  };

  return { ...level(roots, compare), node: (id) => nodes.get(id), canMove, ancestors, subtasks };
}
