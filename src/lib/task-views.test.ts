import { expect, test } from "bun:test";
import { aTask, inbox } from "../../test/api";
import type { Task } from "../api/generated";
import { taskCreationDate, taskDays, taskViewQuery, taskViewTree } from "./task-views";

const days = { today: "2026-11-30", tomorrow: "2026-12-01" };

function task(id: string, fields: Partial<Task> = {}) {
  return aTask({ id, ...fields });
}

test("uses local calendar dates for each view and its quick creation default", () => {
  expect(taskDays(new Date(2026, 10, 30, 23, 59))).toEqual(days);
  expect(taskViewQuery(inbox.id, "backlog", days)).toEqual({ project: inbox.id });
  expect(taskViewQuery(inbox.id, "today", days)).toEqual({ project: inbox.id, to: "2026-11-30" });
  expect(taskViewQuery(inbox.id, "upcoming", days)).toEqual({
    project: inbox.id,
    from: "2026-12-01",
  });
  expect(taskCreationDate("backlog", days)).toBeNull();
  expect(taskCreationDate("today", days)).toBe(days.today);
  expect(taskCreationDate("upcoming", days)).toBe(days.tomorrow);
});

test("Today keeps every descendant of included roots and drops whole excluded trees", () => {
  const tasks = [
    task("past", { date: "2026-11-29", status: "done" }),
    task("past-child", { parent_id: "past", date: days.today }),
    task("month", { date: "2026-11" }),
    task("undated-child", { parent_id: "month" }),
    task("future-child", { parent_id: "month", date: "2026-12-03" }),
    task("done-child", { parent_id: "future-child", date: "2026-11-29", status: "done" }),
    task("done-today", { date: "2026-11-30T00", status: "done" }),
    task("undated"),
  ];
  const tree = taskViewTree(tasks, "today", days);
  expect(tree.children.map(({ task }) => task.id)).toEqual(["month", "done-today"]);
  expect(
    tree
      .subtasks("month")
      .map(({ id }) => id)
      .sort(),
  ).toEqual(["done-child", "future-child", "undated-child"]);
  expect(tree.node("past-child")).toBeUndefined();
  expect(taskViewTree(tasks, "backlog", days).node("undated")).toBeDefined();
});

test("Upcoming excludes a partial period that has already started, and keeps future roots", () => {
  const tasks = [
    task("year", { date: "2026" }),
    task("later", { date: "2026-12" }),
    task("undated"),
  ];
  expect(taskViewTree(tasks, "upcoming", days).children.map(({ task }) => task.id)).toEqual([
    "later",
  ]);
});

test("sorts siblings by priority or date with precision, creation and ID tie breakers", () => {
  const root = task("root");
  const tasks = [
    task("undated", { parent_id: root.id }),
    task("hour", { parent_id: root.id, date: "2026-11-01T00" }),
    task("day", { parent_id: root.id, date: "2026-11-01" }),
    task("z-month", { parent_id: root.id, date: "2026-11" }),
    task("b-month", { parent_id: root.id, date: "2026-11", created_at: "2026-11-26T00:00:00Z" }),
    task("a-month", {
      parent_id: root.id,
      date: "2026-11",
      created_at: "2026-11-26T00:00:00Z",
      status: "done",
    }),
    root,
  ];
  expect(
    taskViewTree(tasks, "backlog", days)
      .node(root.id)
      ?.children.map(({ task }) => task.id),
  ).toEqual(["a-month", "b-month", "z-month", "day", "hour", "undated"]);
  const future = [
    task("early", { date: "2026-12", priority: 5 }),
    task("urgent", { date: "2026-12-02", priority: 1 }),
  ];
  expect(taskViewTree(future, "upcoming", days).children.map(({ task }) => task.id)).toEqual([
    "early",
    "urgent",
  ]);
  expect(taskViewTree(future, "backlog", days).children.map(({ task }) => task.id)).toEqual([
    "urgent",
    "early",
  ]);
});
