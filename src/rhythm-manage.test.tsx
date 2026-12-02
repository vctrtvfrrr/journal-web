import { beforeEach, expect, test } from "bun:test";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import type {
  CreateRhythmData,
  CreateRhythmPauseData,
  EndRhythmData,
  PutRhythmVersionData,
  ReactivateRhythmData,
  Rhythm,
  UpdateRhythmData,
} from "./api/generated";
import { api, device, problem } from "../test/api";
import { browserTimeZone, todayIn } from "./lib/agenda-dates";
import { renderAppAt } from "../test/render";

const walk: Rhythm = {
  id: "0190f3a2-7c1e-7b3d-9a4f-2c8e5d6b1a90",
  name: "Walk",
  kind: "check",
  values: [],
  versions: [
    {
      starts_on: "2026-11-30",
      direction: "good",
      target: 2,
      target_level_id: null,
      target_period: "week",
      schedule: null,
      step: null,
    },
  ],
  pauses: [],
  ended_periods: [],
  counter_unit: null,
  created_at: "2026-11-30T12:00:00Z",
  updated_at: "2026-11-30T12:00:00Z",
};
const endedWalk: Rhythm = {
  ...walk,
  id: "0190f3a2-7c1e-7b3d-9a4f-2c8e5d6b1a91",
  ended_periods: [{ starts_on: "2026-11-30", ends_on: null }],
};

beforeEach(() => {
  api.use(
    http.get("/api/devices/current", () => HttpResponse.json(device)),
    http.get("/api/rhythms", () => HttpResponse.json([endedWalk, walk] satisfies Rhythm[])),
    http.get("/api/rhythms/:id", ({ params }) =>
      HttpResponse.json(params.id === endedWalk.id ? endedWalk : walk),
    ),
  );
});

test("Manage keeps ended rhythms and distinguishes identical names, kinds, and starts", async () => {
  const history = renderAppAt("/rhythms");
  const nav = within(await screen.findByRole("navigation", { name: "Rhythms" }));
  await userEvent.click(nav.getByRole("link", { name: "Manage" }));

  const list = within(await screen.findByRole("list", { name: "Rhythms" }));
  const rhythms = list.getAllByRole("listitem");
  expect(rhythms).toHaveLength(2);
  expect(rhythms.every((item) => item.textContent?.includes("Check"))).toBe(true);
  expect(rhythms.every((item) => item.textContent?.includes("2026-11-30"))).toBe(true);

  const ended = within(rhythms.find((item) => item.textContent?.includes("Ended"))!);
  await userEvent.click(ended.getByRole("link", { name: new RegExp(endedWalk.id) }));
  expect(history.location.pathname).toBe(`/rhythms/manage/${endedWalk.id}`);
});

test("creates a Scale and its Target in one request using the level position", async () => {
  const submitted: CreateRhythmData["body"][] = [];
  api.use(
    http.post("/api/rhythms", async ({ request }) => {
      submitted.push((await request.json()) as CreateRhythmData["body"]);
      return HttpResponse.json(walk, { status: 201 });
    }),
  );
  const history = renderAppAt("/rhythms/manage/new");
  const form = within(await screen.findByRole("form", { name: "New rhythm" }));
  await userEvent.type(form.getByLabelText("Name"), "Energy");
  await userEvent.selectOptions(form.getByLabelText("Kind"), "scale");
  await userEvent.type(form.getByLabelText("Level 1"), "Low");
  await userEvent.type(form.getByLabelText("Level 2"), "Medium");
  await userEvent.click(form.getByRole("button", { name: "Add level" }));
  await userEvent.type(form.getByLabelText("Level 3"), "High");
  await userEvent.selectOptions(
    form.getByLabelText("Target level"),
    form.getByRole("option", { name: "Medium" }),
  );
  await userEvent.selectOptions(form.getByLabelText("Scheduled Days"), "weekdays");
  await userEvent.click(form.getByRole("checkbox", { name: "Tuesday" }));
  const startsOn = (form.getByLabelText("Start date") as HTMLInputElement).value;
  await userEvent.click(form.getByRole("button", { name: "Create rhythm" }));

  await waitFor(() => expect(history.location.pathname).toBe(`/rhythms/manage/${walk.id}`));
  expect(submitted).toEqual([
    {
      name: "Energy",
      kind: "scale",
      starts_on: startsOn,
      values: ["Low", "Medium", "High"],
      version: {
        direction: "good",
        target_level_position: 2,
        target_period: "day",
        schedule: { type: "weekdays", weekdays: ["tuesday"] },
      },
    },
  ]);
});

test("renames a level by ID and changes configuration on a past effective date", async () => {
  const scale: Rhythm = {
    ...walk,
    name: "Energy",
    kind: "scale",
    values: [
      { id: "0190f3a2-7c1e-7b3d-9a4f-2c8e5d6b1a92", label: "  Low  " },
      { id: "0190f3a2-7c1e-7b3d-9a4f-2c8e5d6b1a93", label: "High" },
    ],
    versions: [
      {
        ...walk.versions[0]!,
        target: null,
        target_period: "day",
        target_level_id: "0190f3a2-7c1e-7b3d-9a4f-2c8e5d6b1a93",
      },
    ],
  };
  const patches: UpdateRhythmData["body"][] = [];
  const versions: { date: string; body: PutRhythmVersionData["body"] }[] = [];
  api.use(
    http.get("/api/rhythms/:id", () => HttpResponse.json(scale)),
    http.patch("/api/rhythms/:id", async ({ request }) => {
      const body = (await request.json()) as UpdateRhythmData["body"];
      patches.push(body);
      return HttpResponse.json({
        ...scale,
        values: scale.values.map((value, index) => ({
          ...value,
          label: body.values?.[index]?.label ?? value.label,
        })),
      } satisfies Rhythm);
    }),
    http.put("/api/rhythms/:id/versions/:date", async ({ params, request }) => {
      versions.push({
        date: String(params.date),
        body: (await request.json()) as PutRhythmVersionData["body"],
      });
      return HttpResponse.json(scale);
    }),
  );

  renderAppAt(`/rhythms/manage/${scale.id}`);
  const details = within(await screen.findByRole("form", { name: "Rhythm details" }));
  const high = details.getByLabelText("Level 2");
  await userEvent.clear(high);
  await userEvent.type(high, "Very high");
  await userEvent.click(details.getByRole("button", { name: "Save details" }));
  expect(await details.findByText("Details saved.")).toBeDefined();
  expect(patches).toEqual([
    {
      values: [scale.values[0], { id: scale.values[1]!.id, label: "Very high" }],
    },
  ]);

  const config = within(screen.getByRole("form", { name: "Rhythm configuration" }));
  expect(config.getByRole("option", { name: "Very high", selected: true })).toBeDefined();
  fireEvent.change(config.getByLabelText("Effective date"), { target: { value: "2025-12-01" } });
  await userEvent.selectOptions(config.getByLabelText("Direction"), "bad");
  await userEvent.click(config.getByRole("button", { name: "Save configuration" }));
  expect(await config.findByText("Configuration saved.")).toBeDefined();
  expect(versions).toEqual([
    {
      date: "2025-12-01",
      body: { direction: "bad", target_level_id: scale.values[1]!.id, target_period: "day" },
    },
  ]);
});

test("patches only the name when a catalog has labels with surrounding whitespace", async () => {
  const tag: Rhythm = {
    ...walk,
    kind: "tag",
    values: [{ id: "0190f3a2-7c1e-7b3d-9a4f-2c8e5d6b1a92", label: "  Outside  " }],
  };
  const patches: UpdateRhythmData["body"][] = [];
  api.use(
    http.get("/api/rhythms/:id", () => HttpResponse.json(tag)),
    http.patch("/api/rhythms/:id", async ({ request }) => {
      patches.push((await request.json()) as UpdateRhythmData["body"]);
      return HttpResponse.json({ ...tag, name: "Step outside" } satisfies Rhythm);
    }),
  );

  renderAppAt(`/rhythms/manage/${tag.id}`);
  const form = within(await screen.findByRole("form", { name: "Rhythm details" }));
  const name = form.getByLabelText("Name");
  await userEvent.clear(name);
  await userEvent.type(name, "Step outside");
  await userEvent.click(form.getByRole("button", { name: "Save details" }));
  await form.findByText("Details saved.");

  expect(patches).toEqual([{ name: "Step outside" }]);
  expect(form.getByLabelText<HTMLInputElement>("Value 1").value).toBe("  Outside  ");
});

test("keeps an untouched name and plural unit when renaming the singular unit", async () => {
  const counter: Rhythm = {
    ...walk,
    name: "  Water\nTracking  ",
    kind: "counter",
    counter_unit: { singular: "  liter  ", plural: "  liters\n of water  " },
  };
  const patches: UpdateRhythmData["body"][] = [];
  api.use(
    http.get("/api/rhythms/:id", () => HttpResponse.json(counter)),
    http.patch("/api/rhythms/:id", async ({ request }) => {
      patches.push((await request.json()) as UpdateRhythmData["body"]);
      return HttpResponse.json(counter);
    }),
  );

  renderAppAt(`/rhythms/manage/${counter.id}`);
  const form = within(await screen.findByRole("form", { name: "Rhythm details" }));
  const unit = form.getByLabelText("Unit (singular)");
  await userEvent.clear(unit);
  await userEvent.type(unit, "gallon");
  await userEvent.click(form.getByRole("button", { name: "Save details" }));
  await form.findByText("Details saved.");

  expect(patches).toEqual([
    { counter_unit: { singular: "gallon", plural: "  liters\n of water  " } },
  ]);
});

test("keeps the Target draft when the effective date crosses a version boundary", async () => {
  const prior = { ...walk.versions[0]!, starts_on: "2025-11-30" };
  const later = { ...prior, starts_on: "2025-12-07", target: 7 };
  const rhythm: Rhythm = { ...walk, versions: [prior, later] };
  const submitted: { date: string; body: PutRhythmVersionData["body"] }[] = [];
  api.use(
    http.get("/api/rhythms/:id", () => HttpResponse.json(rhythm)),
    http.put("/api/rhythms/:id/versions/:date", async ({ params, request }) => {
      submitted.push({
        date: String(params.date),
        body: (await request.json()) as PutRhythmVersionData["body"],
      });
      return HttpResponse.json(rhythm);
    }),
  );

  renderAppAt(`/rhythms/manage/${rhythm.id}`);
  const form = within(await screen.findByRole("form", { name: "Rhythm configuration" }));
  const date = form.getByLabelText("Effective date");
  fireEvent.change(date, { target: { value: "2025-12-01" } });
  expect(form.getByLabelText<HTMLInputElement>("Target").value).toBe("2");
  fireEvent.change(date, { target: { value: "2025-12-07" } });
  expect(form.getByLabelText<HTMLInputElement>("Target").value).toBe("7");

  fireEvent.change(form.getByLabelText("Target"), { target: { value: "10" } });
  fireEvent.change(date, { target: { value: "2025-12-02" } });
  await userEvent.click(form.getByRole("button", { name: "Save configuration" }));
  await form.findByText("Configuration saved.");

  expect(submitted).toEqual([
    { date: "2025-12-02", body: { direction: "good", target: 10, target_period: "week" } },
  ]);
});

test("pauses, ends, and reactivates a rhythm and shows API deletion conflicts", async () => {
  let rhythm = walk;
  let blocked = true;
  const calls: unknown[] = [];
  const pause = {
    id: "0190f3a2-7c1e-7b3d-9a4f-2c8e5d6b1a94",
    starts_on: "2026-12-10",
    ends_on: "2026-12-20",
  };
  api.use(
    http.get("/api/rhythms/:id", () => HttpResponse.json(rhythm)),
    http.post("/api/rhythms/:id/pauses", async ({ request }) => {
      calls.push((await request.json()) as CreateRhythmPauseData["body"]);
      rhythm = { ...rhythm, pauses: [pause] };
      return HttpResponse.json(rhythm, { status: 201 });
    }),
    http.post("/api/rhythms/:id/end", async ({ request }) => {
      calls.push((await request.json()) as EndRhythmData["body"]);
      rhythm = { ...rhythm, ended_periods: [{ starts_on: "2026-12-01", ends_on: null }] };
      return HttpResponse.json(rhythm);
    }),
    http.post("/api/rhythms/:id/reactivation", async ({ request }) => {
      calls.push((await request.json()) as ReactivateRhythmData["body"]);
      rhythm = { ...rhythm, ended_periods: [{ starts_on: "2026-12-01", ends_on: "2026-12-14" }] };
      return HttpResponse.json(rhythm);
    }),
    http.delete("/api/rhythms/:id", () =>
      blocked
        ? problem(409, "This rhythm has entries or notes.")
        : new HttpResponse(null, { status: 204 }),
    ),
  );
  const history = renderAppAt(`/rhythms/manage/${rhythm.id}`);
  const pauseForm = within(await screen.findByRole("form", { name: "Pause" }));
  fireEvent.change(pauseForm.getByLabelText("Pause start"), { target: { value: "2026-12-10" } });
  fireEvent.change(pauseForm.getByLabelText("Pause end"), { target: { value: "2026-12-20" } });
  await userEvent.click(pauseForm.getByRole("button", { name: "Add pause" }));
  expect(await pauseForm.findByText("Pause added.")).toBeDefined();

  const endForm = within(screen.getByRole("form", { name: "End" }));
  fireEvent.change(endForm.getByLabelText("End date"), { target: { value: "2026-12-01" } });
  await userEvent.click(endForm.getByRole("button", { name: "End rhythm" }));

  const reactivation = within(await screen.findByRole("form", { name: "Reactivation" }));
  fireEvent.change(reactivation.getByLabelText("Reactivation date"), {
    target: { value: "2026-12-15" },
  });
  await userEvent.click(reactivation.getByRole("button", { name: "Reactivate rhythm" }));
  expect(await screen.findByText("2026-12-14")).toBeDefined();
  expect(calls).toEqual([
    { starts_on: "2026-12-10", ends_on: "2026-12-20" },
    { starts_on: "2026-12-01" },
    { on: "2026-12-15" },
  ]);

  await userEvent.click(screen.getByRole("button", { name: "Delete rhythm" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Delete rhythm?" }));
  await userEvent.click(dialog.getByRole("button", { name: "Delete rhythm" }));
  expect(await dialog.findByText(/This rhythm has entries or notes/)).toBeDefined();
  blocked = false;
  await userEvent.click(dialog.getByRole("button", { name: "Delete rhythm" }));
  await waitFor(() => expect(history.location.pathname).toBe("/rhythms/manage"));
});

test("creates a Counter with unit labels, a decimal step, and a monthly schedule", async () => {
  const submitted: CreateRhythmData["body"][] = [];
  api.use(
    http.post("/api/rhythms", async ({ request }) => {
      submitted.push((await request.json()) as CreateRhythmData["body"]);
      return HttpResponse.json(walk, { status: 201 });
    }),
  );
  const history = renderAppAt("/rhythms/manage/new");
  const form = within(await screen.findByRole("form", { name: "New rhythm" }));
  await userEvent.type(form.getByLabelText("Name"), "Water");
  await userEvent.selectOptions(form.getByLabelText("Kind"), "counter");
  await userEvent.type(form.getByLabelText("Unit (singular)"), "liter");
  await userEvent.type(form.getByLabelText("Unit (plural)"), "liters");
  await userEvent.clear(form.getByLabelText("Step"));
  await userEvent.type(form.getByLabelText("Step"), "0.25");
  await userEvent.type(form.getByLabelText("Target"), "1.5");
  await userEvent.selectOptions(form.getByLabelText("Target Period"), "week");
  await userEvent.selectOptions(form.getByLabelText("Scheduled Days"), "month_day");
  await userEvent.clear(form.getByLabelText("Day of the month"));
  await userEvent.type(form.getByLabelText("Day of the month"), "31");
  // Happy DOM uses floating-point remainders for decimal step validation.
  fireEvent.submit(screen.getByRole("form", { name: "New rhythm" }));

  await waitFor(() => expect(history.location.pathname).toBe(`/rhythms/manage/${walk.id}`));
  expect(submitted).toEqual([
    {
      name: "Water",
      kind: "counter",
      starts_on: todayIn(browserTimeZone()),
      counter_unit: { singular: "liter", plural: "liters" },
      version: {
        direction: "good",
        target: 1.5,
        target_period: "week",
        step: 0.25,
        schedule: { type: "month_day", day: 31 },
      },
    },
  ]);
});

test("validates Scheduled Days and submits Tag values with text and emoji", async () => {
  const submitted: CreateRhythmData["body"][] = [];
  api.use(
    http.post("/api/rhythms", async ({ request }) => {
      submitted.push((await request.json()) as CreateRhythmData["body"]);
      return HttpResponse.json(walk, { status: 201 });
    }),
  );
  const history = renderAppAt("/rhythms/manage/new");
  const form = within(await screen.findByRole("form", { name: "New rhythm" }));
  await userEvent.type(form.getByLabelText("Name"), "Meals");
  await userEvent.selectOptions(form.getByLabelText("Kind"), "tag");
  await userEvent.type(form.getByLabelText("Value 1"), "At home");
  await userEvent.click(form.getByRole("button", { name: "Add value" }));
  fireEvent.change(form.getByLabelText("Value 2"), { target: { value: "🥗" } });
  await userEvent.selectOptions(form.getByLabelText("Scheduled Days"), "weekdays");
  await userEvent.click(form.getByRole("button", { name: "Create rhythm" }));
  expect((await form.findByRole("alert")).textContent).toBe("Choose at least one Scheduled Day.");
  expect(submitted).toHaveLength(0);

  await userEvent.selectOptions(form.getByLabelText("Scheduled Days"), "month_last_day");
  await userEvent.click(form.getByRole("button", { name: "Create rhythm" }));
  await waitFor(() => expect(history.location.pathname).toBe(`/rhythms/manage/${walk.id}`));
  expect(submitted).toEqual([
    {
      name: "Meals",
      kind: "tag",
      starts_on: todayIn(browserTimeZone()),
      values: ["At home", "🥗"],
      version: { schedule: { type: "month_last_day" } },
    },
  ]);
});
