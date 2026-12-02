import { beforeEach, expect, test } from "bun:test";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { api, device, problem } from "../test/api";
import { renderAppAt } from "../test/render";
import { setViewportWidth } from "../test/viewport";
import type {
  PutRhythmEntryData,
  PutRhythmEntryResponse,
  PutRhythmNoteData,
  PutRhythmNoteResponse,
  RhythmDay,
  RhythmDayItem,
  RhythmValue,
} from "./api/generated";

const today = "2026-12-03";
const yesterday = "2026-12-02";
const walk: RhythmDayItem = {
  id: "0193b3a0-0000-7000-8000-000000000201",
  name: "Walk",
  kind: "check",
  values: [],
  counter_unit: null,
  state: "active",
  version: {
    starts_on: "2026-11-01",
    direction: "good",
    target: 3,
    target_level_id: null,
    target_period: "week",
    schedule: null,
    step: null,
  },
  entry: null,
  note: null,
  daily_met: null,
  progress: {
    period: "week",
    starts_on: "2026-11-30",
    ends_on: "2026-12-06",
    done: 2,
    target: 3,
    met: false,
  },
};
const meditate: RhythmDayItem = {
  ...walk,
  id: "0193b3a0-0000-7000-8000-000000000202",
  name: "Meditate",
  state: "paused",
  progress: null,
};

function serveDays(day: (date: string) => Partial<RhythmDay> = () => ({})) {
  api.use(
    http.get("/api/rhythm-days/:date", ({ params }) => {
      const date = String(params.date);
      return HttpResponse.json<RhythmDay>({
        date,
        today,
        items: [walk],
        others: [meditate],
        ...day(date),
      });
    }),
  );
}

beforeEach(() => {
  setViewportWidth(390);
  api.use(http.get("/api/devices/current", () => HttpResponse.json(device)));
  serveDays();
});

test("opens a URL date, moves by Civil Date and returns to the API's today", async () => {
  const history = renderAppAt(`/rhythms?date=${yesterday}`);

  expect((await screen.findByText("Dec 2, 2026")).getAttribute("datetime")).toBe(yesterday);
  expect(screen.getByText("2 of 3 · Week")).toBeDefined();
  await userEvent.click(screen.getByRole("button", { name: "Previous day" }));
  await waitFor(() => expect(history.location.search).toBe("?date=2026-12-01"));
  await userEvent.click(await screen.findByRole("button", { name: "Next day" }));
  await waitFor(() => expect(history.location.search).toBe(`?date=${yesterday}`));
  await userEvent.click(await screen.findByRole("button", { name: "Today" }));
  await screen.findByText("Dec 3, 2026");
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Next day" }).disabled).toBe(true);
});

test("marks and clears a Check on the selected date", async () => {
  let entry: RhythmDayItem["entry"] = null;
  serveDays(() => ({ items: [{ ...walk, entry }] }));
  api.use(
    http.put<PutRhythmEntryData["path"], PutRhythmEntryData["body"]>(
      "/api/rhythms/:id/entries/:date",
      async ({ params, request }) => {
        expect(params.id).toBe(walk.id);
        expect(params.date).toBe(yesterday);
        expect(await request.json()).toEqual({ type: "check" });
        entry = { date: yesterday, type: "check" };
        return HttpResponse.json<PutRhythmEntryResponse>(entry);
      },
    ),
    http.delete("/api/rhythms/:id/entries/:date", ({ params }) => {
      expect(params.date).toBe(yesterday);
      entry = null;
      return new HttpResponse(null, { status: 204 });
    }),
  );
  renderAppAt(`/rhythms?date=${yesterday}`);

  const check = await screen.findByRole("checkbox", { name: "Walk" });
  await userEvent.click(check);
  await waitFor(() => expect(check.getAttribute("aria-checked")).toBe("true"));
  await userEvent.click(check);
  await waitFor(() => expect(check.getAttribute("aria-checked")).toBe("false"));
});

const water: RhythmDayItem = {
  ...walk,
  id: "0193b3a0-0000-7000-8000-000000000203",
  name: "Water",
  kind: "counter",
  counter_unit: { singular: "liter", plural: "liters" },
  version: { ...walk.version, step: 0.25 },
  progress: null,
};

function serveEntries(item: RhythmDayItem) {
  let entry = item.entry;
  serveDays(() => ({ items: [{ ...item, entry }] }));
  api.use(
    http.put<PutRhythmEntryData["path"], PutRhythmEntryData["body"]>(
      "/api/rhythms/:id/entries/:date",
      async ({ params, request }) => {
        entry = { ...(await request.json()), date: String(params.date) };
        return HttpResponse.json<PutRhythmEntryResponse>(entry);
      },
    ),
    http.delete("/api/rhythms/:id/entries/:date", () => {
      entry = null;
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return () => entry;
}

test("steps a Counter in exact decimals, accepts a typed amount and deletes zero", async () => {
  const saved = serveEntries(water);
  renderAppAt("/rhythms");

  const input = await screen.findByRole<HTMLInputElement>("textbox", { name: "Water amount" });
  expect(input.value).toBe("");
  const plus = screen.getByRole("button", { name: "Increase Water" });
  const minus = screen.getByRole("button", { name: "Decrease Water" });
  await userEvent.click(plus);
  await waitFor(() => expect(input.value).toBe("0.25"));
  expect(saved()).toEqual({ date: today, type: "counter", amount: 0.25 });

  await userEvent.clear(input);
  await userEvent.type(input, "1.25{Enter}");
  await waitFor(() => expect(saved()).toEqual({ date: today, type: "counter", amount: 1.25 }));
  await waitFor(() => expect(input.disabled).toBe(false));
  await userEvent.click(minus);
  await waitFor(() => expect(input.value).toBe("1"));
  expect(screen.getByText("liter")).toBeDefined();

  await userEvent.clear(input);
  await userEvent.type(input, "0{Enter}");
  await waitFor(() => expect(saved()).toBeNull());
  await waitFor(() => expect(input.value).toBe(""));
});

const low: RhythmValue = { id: "0193b3a0-0000-7000-8000-000000000209", label: "Low" };
const high: RhythmValue = { id: "0193b3a0-0000-7000-8000-000000000210", label: "High" };

test("offers Scale levels in their configured order and clears the selected level", async () => {
  const saved = serveEntries({
    ...walk,
    name: "Energy",
    kind: "scale",
    values: [low, high],
    progress: null,
  });
  renderAppAt("/rhythms");

  await userEvent.click(await screen.findByRole("combobox", { name: "Energy level" }));
  const levels = await screen.findAllByRole("option");
  expect(levels.map((level) => level.textContent?.trim())).toEqual(["Low", "High"]);
  await userEvent.click(levels[1]!);
  await waitFor(() => expect(saved()).toEqual({ date: today, type: "scale", level_id: high.id }));
  const clear = await screen.findByRole<HTMLButtonElement>("button", { name: "Clear Energy" });
  await waitFor(() => expect(clear.disabled).toBe(false));
  await userEvent.click(clear);
  await waitFor(() => expect(saved()).toBeNull());
});

const longTag: RhythmValue = { ...low, label: "abcdefghijklmnopqrst" };
const emoji: RhythmValue = { ...high, label: "🧘🏽‍♀️" };

test("edits each Tag count, preserving complete text and emoji labels on a narrow screen", async () => {
  const saved = serveEntries({
    ...walk,
    name: "Practice",
    kind: "tag",
    values: [longTag, emoji],
    progress: null,
  });
  renderAppAt("/rhythms");

  await userEvent.click(await screen.findByRole("button", { name: "Edit Practice tags" }));
  const panel = within(await screen.findByRole("dialog", { name: "Practice tags" }));
  expect(panel.getByText(longTag.label)).toBeDefined();
  expect(panel.getByText(emoji.label)).toBeDefined();

  const addLong = panel.getByRole<HTMLButtonElement>("button", {
    name: `Add ${longTag.label} mark`,
  });
  const addEmoji = panel.getByRole("button", { name: `Add ${emoji.label} mark` });
  const removeLong = panel.getByRole<HTMLButtonElement>("button", {
    name: `Remove ${longTag.label} mark`,
  });
  await userEvent.click(addLong);
  await waitFor(() => expect(removeLong.disabled).toBe(false));
  await userEvent.click(addLong);
  await waitFor(() => expect(addLong.disabled).toBe(false));
  await userEvent.click(addEmoji);
  await waitFor(() =>
    expect(saved()).toEqual({
      date: today,
      type: "tag",
      marks: [
        { value_id: longTag.id, count: 2 },
        { value_id: emoji.id, count: 1 },
      ],
    }),
  );
  await waitFor(() => expect(removeLong.disabled).toBe(false));
  await userEvent.click(removeLong);
  await waitFor(() => expect(saved()).toMatchObject({ marks: [{ count: 1 }, { count: 1 }] }));
  await userEvent.keyboard("{Escape}");

  const row = within(screen.getByRole("listitem", { name: "Practice" }));
  expect(row.getByText(longTag.label)).toBeDefined();
  expect(row.getByText(emoji.label)).toBeDefined();
});

test("adds and removes a collapsed Rhythm Note independently of a Rhythm Entry", async () => {
  let note: RhythmDayItem["note"] = null;
  serveDays(() => ({ items: [{ ...walk, note }] }));
  api.use(
    http.put<PutRhythmNoteData["path"], PutRhythmNoteData["body"]>(
      "/api/rhythms/:id/notes/:date",
      async ({ params, request }) => {
        expect(params).toEqual({ id: walk.id, date: yesterday });
        note = { date: params.date, ...(await request.json()) };
        return HttpResponse.json<PutRhythmNoteResponse>(note);
      },
    ),
    http.delete("/api/rhythms/:id/notes/:date", () => {
      note = null;
      return new HttpResponse(null, { status: 204 });
    }),
  );
  renderAppAt(`/rhythms?date=${yesterday}`);

  const toggle = await screen.findByRole("button", { name: "Rhythm Note for Walk" });
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  expect(screen.queryByRole("textbox", { name: "Rhythm Note for Walk" })).toBeNull();
  await userEvent.click(toggle);
  const editor = await screen.findByRole<HTMLTextAreaElement>("textbox", {
    name: "Rhythm Note for Walk",
  });
  await userEvent.type(editor, " Walked with a sore knee ");
  await userEvent.click(screen.getByRole("button", { name: "Save note" }));
  await waitFor(() => expect(note).toEqual({ date: yesterday, text: "Walked with a sore knee" }));
  await waitFor(() => expect(editor.value).toBe("Walked with a sore knee"));
  expect(screen.getByRole("checkbox", { name: "Walk" }).getAttribute("aria-checked")).toBe("false");
  await userEvent.click(screen.getByRole("button", { name: "Remove note" }));
  await waitFor(() => expect(editor.value).toBe(""));
  expect(note).toBeNull();
});

test("offers the states of other Rhythms and discards an unsaved selection when the date changes", async () => {
  renderAppAt(`/rhythms?date=${today}`);

  await userEvent.click(await screen.findByRole("button", { name: "Add rhythm" }));
  await userEvent.click(await screen.findByRole("menuitem", { name: "Meditate Paused" }));
  const row = within(await screen.findByRole("listitem", { name: "Meditate" }));
  expect(row.getByText("Paused")).toBeDefined();
  expect(row.getByRole("checkbox", { name: "Meditate" }).getAttribute("aria-checked")).toBe(
    "false",
  );

  await userEvent.click(screen.getByRole("button", { name: "Previous day" }));
  await screen.findByRole("checkbox", { name: "Walk" });
  expect(screen.queryByRole("listitem", { name: "Meditate" })).toBeNull();
  await userEvent.click(await screen.findByRole("button", { name: "Today" }));
  await screen.findByRole("checkbox", { name: "Walk" });
  expect(screen.queryByRole("listitem", { name: "Meditate" })).toBeNull();
});

test("reads an explicitly linked future date and prevents writes", async () => {
  const history = renderAppAt("/rhythms?date=2026-12-04");

  await screen.findByText("Dec 4, 2026");
  expect(history.location.search).toBe("?date=2026-12-04");
  expect(screen.getByRole<HTMLButtonElement>("checkbox", { name: "Walk" }).disabled).toBe(true);
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Next day" }).disabled).toBe(true);
  expect(screen.queryByRole("button", { name: "Rhythm Note for Walk" })).toBeNull();
});

test("shows a failed write and preserves the saved value", async () => {
  api.use(
    http.put("/api/rhythms/:id/entries/:date", () => problem(500, "Could not save the Entry.")),
  );
  renderAppAt("/rhythms");

  const check = await screen.findByRole<HTMLButtonElement>("checkbox", { name: "Walk" });
  await userEvent.click(check);
  expect(await screen.findByText("Could not save the Entry.")).toBeDefined();
  expect(check.getAttribute("aria-checked")).toBe("false");
  expect(check.disabled).toBe(false);
});

test("uses the API date for the widget and opens Daily on the widget's selected date", async () => {
  const history = renderAppAt("/");
  await userEvent.click(await screen.findByRole("tab", { name: "Widgets" }));

  await screen.findByText("Dec 3, 2026");
  const header = screen.getByRole<HTMLAnchorElement>("link", { name: "Open Rhythms" });
  const openDaily = screen.getByRole<HTMLAnchorElement>("link", { name: "Open Daily" });
  expect(header.getAttribute("href")).toBe(`/rhythms?date=${today}`);
  expect(openDaily.getAttribute("href")).toBe(`/rhythms?date=${today}`);
  await userEvent.click(screen.getByRole("button", { name: "Previous day" }));
  await screen.findByText("Dec 2, 2026");
  expect(header.getAttribute("href")).toBe(`/rhythms?date=${yesterday}`);
  expect(openDaily.getAttribute("href")).toBe(`/rhythms?date=${yesterday}`);

  await userEvent.click(screen.getByRole("button", { name: "Add rhythm" }));
  await userEvent.click(await screen.findByRole("menuitem", { name: "Meditate Paused" }));
  expect(screen.getByRole("checkbox", { name: "Meditate" })).toBeDefined();
  expect(screen.queryByRole("button", { name: "Rhythm Note for Meditate" })).toBeNull();

  await userEvent.click(header);
  await waitFor(() => expect(history.location.search).toBe(`?date=${yesterday}`));
  expect(await screen.findByRole("button", { name: "Rhythm Note for Walk" })).toBeDefined();
});
