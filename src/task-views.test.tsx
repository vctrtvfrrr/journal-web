import { beforeEach, expect, setSystemTime, test } from "bun:test";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import {
  aProject,
  aTask,
  api,
  device,
  inbox,
  problem,
  tasksViewResponse,
  validationProblem,
} from "../test/api";
import { renderAppAt } from "../test/render";
import { setViewportWidth } from "../test/viewport";
import type { ProjectChanges, Task, TaskChanges, TaskInput } from "./api/generated";
import { taskDays } from "./lib/task-views";

const house = aProject("99", "House");

beforeEach(() => {
  api.use(
    http.get("/api/devices/current", () => HttpResponse.json(device)),
    http.get("/api/projects", () => HttpResponse.json([house, inbox])),
  );
});

test("shows Project tabs before view tabs on mobile and resets to Today when changing Project", async () => {
  setViewportWidth(390);
  const requests: string[] = [];
  const { today, tomorrow } = taskDays(new Date());
  api.use(
    http.get("/api/tasks", ({ request }) => {
      requests.push(new URL(request.url).search);
      return HttpResponse.json([]);
    }),
  );
  renderAppAt("/");
  const projects = within(await screen.findByRole("tablist", { name: "Projects" }));
  const views = within(await screen.findByRole("tablist", { name: "Task view" }));
  expect(projects.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["Inbox", "House"]);
  expect(projects.getByRole("tab", { selected: true }).textContent).toBe("Inbox");
  expect(views.getByRole("tab", { selected: true }).textContent).toBe("Today");
  expect(
    (await screen.findAllByRole("tablist")).map((list) => list.getAttribute("aria-label")),
  ).toEqual(["Projects", "Task view", "View"]);
  await screen.findByRole("textbox", { name: "Task title" });
  expect(requests).toEqual([`?project=${inbox.id}&to=${today}`]);
  await userEvent.click(views.getByRole("tab", { name: "Upcoming" }));
  await screen.findByRole("textbox", { name: "Task title" });
  expect(requests.at(-1)).toBe(`?project=${inbox.id}&from=${tomorrow}`);
  await userEvent.click(projects.getByRole("tab", { name: "House" }));
  await screen.findByRole("textbox", { name: "Task title" });
  expect(requests.at(-1)).toBe(`?project=${house.id}&to=${today}`);
  expect(views.getByRole("tab", { selected: true }).textContent).toBe("Today");
  expect(localStorage.getItem("journal-project")).toBe(house.id);
});

test("Today shows all descendants of a matching root and omits a completed overdue tree", async () => {
  const { today, tomorrow } = taskDays(new Date());
  const parent = aTask({ title: "Plan the trip", date: today });
  const done = aTask({ id: house.id, title: "Old task", date: "2000-01-01", status: "done" });
  api.use(
    http.get("/api/tasks", () =>
      HttpResponse.json([
        aTask({
          id: aProject("51", "").id,
          title: "Pack for tomorrow",
          parent_id: parent.id,
          date: tomorrow,
        }),
        aTask({ id: aProject("52", "").id, title: "Check the map", parent_id: parent.id }),
        aTask({ id: aProject("53", "").id, title: "Old subtask", parent_id: done.id, date: today }),
        done,
        parent,
      ]),
    ),
  );
  renderAppAt("/");
  expect(await screen.findByRole("button", { name: "Pack for tomorrow" })).toBeDefined();
  expect(screen.getByRole("button", { name: "Check the map" })).toBeDefined();
  expect(screen.queryByRole("button", { name: "Old task" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Old subtask" })).toBeNull();
});

test("edits a Task's Partial Date, validates format, and can clear it", async () => {
  let task = aTask({ title: "Schedule inspection" });
  const bodies: unknown[] = [];
  api.use(
    http.get("/api/tasks", () => HttpResponse.json([task])),
    http.get("/api/tasks/:id", () => HttpResponse.json(task)),
    http.patch("/api/tasks/:id", async ({ request }) => {
      const body = (await request.json()) as TaskChanges;
      bodies.push(body);
      if (body.date === "2027-02-29") {
        return validationProblem([{ pointer: "#/date", detail: "The date must exist." }]);
      }
      task = { ...task, date: body.date ?? null };
      return HttpResponse.json(task);
    }),
  );
  renderAppAt(`/tasks/${task.id}`);
  const dialog = within(await screen.findByRole("dialog", { name: "Task" }));
  const openDate = () => userEvent.click(dialog.getByRole("button", { name: "Edit task date" }));
  const enterDate = async (date: string) => {
    const field = dialog.getByRole("textbox", { name: "Date" });
    await userEvent.clear(field);
    if (date) await userEvent.type(field, date);
    await userEvent.click(dialog.getByRole("button", { name: "save date" }));
  };

  await dialog.findByRole("button", { name: "Edit task date" });
  await openDate();
  await enterDate("2027/02/28");
  expect(dialog.getByRole("textbox", { name: "Date" }).getAttribute("aria-invalid")).toBe("true");
  expect(bodies).toEqual([]);
  await enterDate("2027-02-29");
  expect(await dialog.findByText(/The date must exist/)).toBeDefined();
  await enterDate("2027-02");
  expect(await dialog.findByText("2027-02")).toBeDefined();
  await openDate();
  await enterDate("2000-01-01T09:15");
  expect(await dialog.findByText("2000-01-01T09:15")).toBeDefined();
  await openDate();
  await enterDate("");
  expect(await dialog.findByText("No date")).toBeDefined();
  expect(bodies).toEqual([
    { date: "2027-02-29" },
    { date: "2027-02" },
    { date: "2000-01-01T09:15" },
    { date: null },
  ]);
});

test("recovers a Task tree from a deleted Project by changing only the root's Project", async () => {
  const deleted = aProject("89", "Deleted");
  let root = aTask({ title: "Fix the door", project_id: deleted.id });
  let child = aTask({
    id: aProject("88", "").id,
    parent_id: root.id,
    title: "Find the screws",
    project_id: deleted.id,
    date: "2027-02",
  });
  const bodies: unknown[] = [];
  let rejected = false;
  api.use(
    http.get("/api/tasks", ({ request }) => {
      const project = new URL(request.url).searchParams.get("project");
      return HttpResponse.json(
        [root, child].filter((task) => !project || task.project_id === project),
      );
    }),
    http.get("/api/tasks/:id", ({ params }) =>
      HttpResponse.json(params.id === root.id ? root : child),
    ),
    http.patch("/api/tasks/:id", async ({ request }) => {
      const body = (await request.json()) as TaskChanges;
      bodies.push(body);
      if (!rejected) {
        rejected = true;
        return problem(422, "The destination Project cannot be used.");
      }
      root = { ...root, project_id: body.project_id ?? root.project_id };
      child = { ...child, project_id: body.project_id ?? root.project_id };
      return HttpResponse.json(root);
    }),
  );
  const history = renderAppAt("/");
  await userEvent.click(await screen.findByRole("tab", { name: "House" }));
  await userEvent.click(screen.getByRole("tab", { name: "Backlog" }));
  await screen.findByText("No tasks in this view.");

  history.push(`/tasks/${child.id}`);
  const dialog = within(await screen.findByRole("dialog", { name: "Task" }));
  expect(await dialog.findByText("Deleted project")).toBeDefined();
  expect(dialog.queryByRole("combobox", { name: "Project" })).toBeNull();
  await userEvent.click(await dialog.findByRole("link", { name: "Fix the door" }));
  const project = await dialog.findByRole("combobox", { name: "Project" });
  expect(
    within(project).getByRole("option", { name: "Deleted project", selected: true }),
  ).toBeDefined();
  await userEvent.selectOptions(project, house.id);
  expect(await dialog.findByText(/The destination Project cannot be used/)).toBeDefined();
  expect(
    within(project).getByRole("option", { name: "Deleted project", selected: true }),
  ).toBeDefined();
  await userEvent.selectOptions(project, house.id);
  await waitFor(() => expect(bodies).toEqual([{ project_id: house.id }, { project_id: house.id }]));
  expect(
    await within(project).findByRole("option", { name: "House", selected: true }),
  ).toBeDefined();
  await userEvent.click(await dialog.findByRole("button", { name: "Find the screws" }));
  await dialog.findByText("House");
  expect(dialog.getByText("2027-02")).toBeDefined();

  await userEvent.keyboard("{Escape}");
  expect(await screen.findByRole("tab", { name: "Backlog", selected: true })).toBeDefined();
  expect(await screen.findByRole("button", { name: "Fix the door" })).toBeDefined();
  expect(screen.getByRole("button", { name: "Find the screws" })).toBeDefined();
});

test("creates and renames a Project, handles a name conflict, and returns to Inbox after deletion", async () => {
  let projects = [house, inbox];
  const garden = aProject("64", "Garden");
  api.use(
    http.get("/api/projects", () => HttpResponse.json(projects)),
    http.post("/api/projects", async ({ request }) => {
      expect(await request.json()).toEqual({ name: "Garden" });
      projects = [...projects, garden];
      return HttpResponse.json(garden, { status: 201 });
    }),
    http.patch("/api/projects/:id", async ({ request }) => {
      const { name } = (await request.json()) as ProjectChanges;
      if (name === "House") return problem(409, "A project named House already exists.");
      const renamed = { ...garden, name: name ?? garden.name };
      projects = projects.map((project) => (project.id === garden.id ? renamed : project));
      return HttpResponse.json(renamed);
    }),
    http.delete("/api/projects/:id", ({ params }) => {
      projects = projects.filter(({ id }) => id !== params.id);
      return new HttpResponse(null, { status: 204 });
    }),
  );
  renderAppAt("/");
  await userEvent.click(await screen.findByRole("tab", { name: "Backlog" }));
  await userEvent.click(screen.getByRole("button", { name: "New project" }));
  await userEvent.type(
    screen.getByRole("textbox", { name: "New project name" }),
    " Garden {Enter}",
  );
  const created = await screen.findByRole("tab", { name: "Garden", selected: true });
  expect(screen.getByRole("tab", { name: "Today", selected: true })).toBeDefined();

  created.focus();
  await userEvent.keyboard("{F2}");
  const field = screen.getByRole("textbox", { name: "Project name" });
  await userEvent.clear(field);
  await userEvent.type(field, "House{Enter}");
  expect(await screen.findByText("A project named House already exists.")).toBeDefined();
  expect(field.getAttribute("aria-invalid")).toBe("true");
  await userEvent.clear(field);
  await userEvent.type(field, "Vegetables{Enter}");
  const renamed = await screen.findByRole("tab", { name: "Vegetables", selected: true });
  await userEvent.pointer({ keys: "[MouseRight]", target: renamed });
  await userEvent.click(await screen.findByRole("menuitem", { name: "Delete" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Delete project?" }));
  expect(dialog.getByText(/remain available by direct link/)).toBeDefined();
  await userEvent.click(dialog.getByRole("button", { name: "delete project" }));
  const inboxTab = await screen.findByRole("tab", { name: "Inbox", selected: true });
  expect(screen.getByRole("tab", { name: "Today", selected: true })).toBeDefined();
  inboxTab.focus();
  await userEvent.keyboard("{F2}");
  expect(screen.queryByRole("textbox", { name: "Project name" })).toBeNull();
});

test("restores the stored Project and returns to Inbox when its Tasks return a Project 404", async () => {
  let projects = [house, inbox];
  localStorage.setItem("journal-project", house.id);
  api.use(
    http.get("/api/projects", () => HttpResponse.json(projects)),
    http.get("/api/tasks", ({ request }) => {
      if (new URL(request.url).searchParams.get("project") !== house.id)
        return HttpResponse.json([]);
      projects = [inbox];
      return problem(404, "The Project was deleted.");
    }),
  );
  renderAppAt("/");
  await waitFor(() => expect(localStorage.getItem("journal-project")).toBe(inbox.id));
  expect(screen.getByRole("tab", { name: "Inbox", selected: true })).toBeDefined();
  expect(screen.getByRole("tab", { name: "Today", selected: true })).toBeDefined();
});

test("recalculates Today at local midnight without leaving the window", async () => {
  const dates: (string | null)[] = [];
  api.use(
    http.get("/api/tasks", ({ request }) => {
      dates.push(new URL(request.url).searchParams.get("to"));
      return HttpResponse.json([]);
    }),
  );
  setSystemTime(new Date(2026, 10, 30, 23, 59, 59, 300));
  try {
    renderAppAt("/");
    await waitFor(() => expect(dates).toEqual(["2026-11-30"]));
    setSystemTime(new Date(2026, 11, 1, 0, 1));
    await waitFor(() => expect(dates).toEqual(["2026-11-30", "2026-12-01"]));
  } finally {
    setSystemTime();
  }
});

test("creates root Tasks in the current Project with the date default of each view", async () => {
  const { today, tomorrow } = taskDays(new Date());
  const bodies: TaskInput[] = [];
  const tasks: Task[] = [];
  api.use(
    http.get("/api/tasks", ({ request }) => tasksViewResponse(request, [house, inbox], tasks)),
    http.post("/api/tasks", async ({ request }) => {
      const body = (await request.json()) as TaskInput;
      bodies.push(body);
      const task = aTask({ ...body, id: aProject(String(60 + tasks.length), "").id });
      tasks.push(task);
      return HttpResponse.json(task, { status: 201 });
    }),
  );
  renderAppAt("/");
  await userEvent.click(await screen.findByRole("tab", { name: "House" }));
  for (const view of ["Today", "Upcoming", "Backlog"]) {
    await userEvent.click(screen.getByRole("tab", { name: view }));
    await userEvent.type(await screen.findByLabelText("Task title"), `Read in ${view}{Enter}`);
    await screen.findByRole("button", { name: `Read in ${view}` });
  }
  expect(bodies).toEqual([
    { title: "Read in Today", project_id: house.id, date: today },
    { title: "Read in Upcoming", project_id: house.id, date: tomorrow },
    { title: "Read in Backlog", project_id: house.id },
  ]);
});

test("restores an overdue tree's visibility when completing its root is rejected", async () => {
  const root = aTask({ title: "Finish overdue work", date: "2000-01-01", status: "doing" });
  const child = aTask({ id: aProject("42", "").id, title: "Undated child", parent_id: root.id });
  let answer = () => {};
  const response = new Promise<void>((resolve) => {
    answer = resolve;
  });
  api.use(
    http.get("/api/tasks", ({ request }) => tasksViewResponse(request, [inbox], [root, child])),
    http.patch("/api/tasks/:id", async () => {
      await response;
      return problem(500, "The server refused the change.");
    }),
  );
  renderAppAt("/");
  await userEvent.click(
    await screen.findByRole("checkbox", { name: "Finish overdue work: doing" }),
  );
  const dialog = within(await screen.findByRole("dialog"));
  expect(dialog.getByText("Complete its 1 pending subtask too?")).toBeDefined();
  await userEvent.click(dialog.getByRole("button", { name: "only this task" }));
  await waitFor(() => expect(screen.queryByRole("button", { name: "Undated child" })).toBeNull());
  answer();
  expect(await screen.findByRole("checkbox", { name: "Finish overdue work: doing" })).toBeDefined();
  expect(screen.getByRole("button", { name: "Undated child" })).toBeDefined();
});

test("discards a date draft when following a parent link", async () => {
  const root = aTask({ title: "Parent task", date: "2026" });
  const child = aTask({
    id: aProject("71", "").id,
    parent_id: root.id,
    title: "Child task",
    date: "2030",
  });
  api.use(
    http.get("/api/tasks", () => HttpResponse.json([root, child])),
    http.get("/api/tasks/:id", ({ params }) =>
      HttpResponse.json(params.id === root.id ? root : child),
    ),
  );
  renderAppAt(`/tasks/${child.id}`);
  const dialog = within(await screen.findByRole("dialog", { name: "Task" }));
  await userEvent.click(await dialog.findByRole("button", { name: "Edit task date" }));
  await userEvent.click(await dialog.findByRole("link", { name: "Parent task" }));
  await dialog.findByRole("button", { name: "Parent task" });
  expect(dialog.queryByRole("textbox", { name: "Date" }) === null).toBe(true);
  expect(dialog.getByText("2026")).toBeDefined();
});

test("a delayed save from a Subtask never replaces the parent's detail", async () => {
  const root = aTask({ title: "Parent task", date: "2026" });
  let child = aTask({
    id: aProject("72", "").id,
    parent_id: root.id,
    title: "Child task",
    date: "2030",
  });
  let reply = () => {};
  const pending = new Promise<void>((resolve) => {
    reply = resolve;
  });
  let started = false;
  let listLoads = 0;
  api.use(
    http.get("/api/tasks", () => {
      listLoads++;
      return HttpResponse.json([root, child]);
    }),
    http.get("/api/tasks/:id", ({ params }) =>
      HttpResponse.json(params.id === root.id ? root : child),
    ),
    http.patch("/api/tasks/:id", async ({ request }) => {
      const body = (await request.json()) as TaskChanges;
      started = true;
      await pending;
      child = { ...child, date: body.date ?? null };
      return HttpResponse.json(child);
    }),
  );
  renderAppAt(`/tasks/${child.id}`);
  const dialog = within(await screen.findByRole("dialog", { name: "Task" }));
  await userEvent.click(await dialog.findByRole("button", { name: "Edit task date" }));
  const date = dialog.getByRole("textbox", { name: "Date" });
  await userEvent.clear(date);
  await userEvent.type(date, "2031");
  await userEvent.click(dialog.getByRole("button", { name: "save date" }));
  try {
    await waitFor(() => expect(started).toBe(true));
    await userEvent.click(await dialog.findByRole("link", { name: "Parent task" }));
    await dialog.findByRole("button", { name: "Parent task" });
  } finally {
    reply();
  }
  const count = listLoads;
  await waitFor(() => expect(listLoads).toBeGreaterThan(count));
  expect(dialog.getByRole("button", { name: "Parent task" })).toBeDefined();
  expect(dialog.getByText("2026")).toBeDefined();
});

test("offers a retry for the detail's tree and enables completion after it loads", async () => {
  const root = aTask({ title: "Parent task", status: "doing" });
  const child = aTask({ id: aProject("73", "").id, parent_id: root.id, title: "Child task" });
  let failed = false;
  api.use(
    http.get("/api/tasks", ({ request }) => {
      if (new URL(request.url).searchParams.has("project")) return HttpResponse.json([]);
      if (!failed) {
        failed = true;
        return problem(503, "The Task tree could not load.");
      }
      return HttpResponse.json([root, child]);
    }),
    http.get("/api/tasks/:id", () => HttpResponse.json(root)),
  );
  renderAppAt(`/tasks/${root.id}`);
  const dialog = within(await screen.findByRole("dialog", { name: "Task" }));
  expect(await dialog.findByText("The Task tree could not load.", { exact: false })).toBeDefined();
  const status = dialog.getByRole("checkbox", { name: "Parent task: doing" }) as HTMLButtonElement;
  expect(status.disabled).toBe(true);
  await userEvent.click(dialog.getByRole("button", { name: "retry" }));
  await waitFor(() => expect(status.disabled).toBe(false));
  await userEvent.click(status);
  expect(await screen.findByText("Complete its 1 pending subtask too?")).toBeDefined();
});

test("failed bulk completion preserves an unrelated optimistic Task status", async () => {
  const root = aTask({ title: "Overdue task", date: "2000-01-01", status: "doing" });
  const child = aTask({ id: aProject("74", "").id, parent_id: root.id, title: "Undated child" });
  const independent = aTask({
    id: aProject("75", "").id,
    title: "Related work",
    date: taskDays(new Date()).today,
  });
  let finishBulk = () => {};
  let finishIndependent = () => {};
  const bulkReply = new Promise<void>((resolve) => {
    finishBulk = resolve;
  });
  const independentReply = new Promise<void>((resolve) => {
    finishIndependent = resolve;
  });
  let listLoads = 0;
  api.use(
    http.get("/api/tasks", ({ request }) => {
      listLoads++;
      return tasksViewResponse(request, [inbox], [root, child, independent]);
    }),
    http.patch("/api/tasks/:id", async ({ params }) => {
      if (params.id === independent.id) {
        await independentReply;
        independent.status = "doing";
        return HttpResponse.json(independent);
      }
      await bulkReply;
      return problem(503, "The bulk update failed.");
    }),
  );
  renderAppAt("/");
  await userEvent.click(await screen.findByRole("checkbox", { name: "Overdue task: doing" }));
  await userEvent.click(
    within(await screen.findByRole("dialog")).getByRole("button", { name: "all" }),
  );
  await userEvent.click(screen.getByRole("checkbox", { name: "Related work: todo" }));
  await screen.findByRole("checkbox", { name: "Related work: doing" });
  try {
    finishBulk();
    await screen.findByRole("checkbox", { name: "Overdue task: doing" });
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(listLoads).toBe(1);
    expect(screen.getByRole("checkbox", { name: "Related work: doing" })).toBeDefined();
  } finally {
    finishBulk();
    finishIndependent();
  }
  await waitFor(() => expect(listLoads).toBeGreaterThan(1));
  expect(screen.getByRole("checkbox", { name: "Related work: doing" })).toBeDefined();
});

test("a late date response preserves the new Project and reclassifies the Task", async () => {
  const { today } = taskDays(new Date());
  let task = aTask({ title: "Check the roof", date: today });
  let dateSaved = false;
  let finishDate = () => {};
  const delayedDate = new Promise<void>((resolve) => {
    finishDate = resolve;
  });
  api.use(
    http.get("/api/tasks", ({ request }) => tasksViewResponse(request, [inbox, house], [task])),
    http.get("/api/tasks/:id", () => HttpResponse.json(task)),
    http.patch("/api/tasks/:id", async ({ request }) => {
      const body = (await request.json()) as TaskChanges;
      if (body.date) {
        task = { ...task, date: body.date };
        const saved = task;
        dateSaved = true;
        await delayedDate;
        return HttpResponse.json(saved);
      }
      task = { ...task, project_id: body.project_id ?? task.project_id };
      return HttpResponse.json(task);
    }),
  );
  renderAppAt(`/tasks/${task.id}`);
  const dialog = within(await screen.findByRole("dialog", { name: "Task" }));
  await userEvent.click(await dialog.findByRole("button", { name: "Edit task date" }));
  const date = dialog.getByRole("textbox", { name: "Date" });
  await userEvent.clear(date);
  await userEvent.type(date, "9998");
  await userEvent.click(dialog.getByRole("button", { name: "save date" }));
  const project = dialog.getByRole("combobox", { name: "Project" });
  try {
    await waitFor(() => expect(dateSaved).toBe(true));
    await userEvent.selectOptions(project, house.id);
    await within(project).findByRole("option", { name: "House", selected: true });
  } finally {
    finishDate();
  }
  await dialog.findByRole("button", { name: "Edit task date" });
  expect(within(project).getByRole("option", { name: "House", selected: true })).toBeDefined();

  await userEvent.keyboard("{Escape}");
  await userEvent.click(await screen.findByRole("tab", { name: "House" }));
  await screen.findByText("No tasks in this view.");
  await userEvent.click(screen.getByRole("tab", { name: "Upcoming" }));
  expect(await screen.findByRole("button", { name: "Check the roof" })).toBeDefined();
});
