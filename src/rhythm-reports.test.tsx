import { beforeEach, expect, test } from "bun:test";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { api, device } from "../test/api";
import { renderAppAt } from "../test/render";
import type {
  PutRhythmEntryResponse,
  Rhythm,
  RhythmDay,
  RhythmReport,
  RhythmReportBucket,
  RhythmReportDay,
} from "./api/generated";

const first = "2026-12-02";
const last = "2026-12-04";
const low = "0190f3a2-7c1e-7b3d-9a4f-2c8e5d6b1a94";
const high = "0190f3a2-7c1e-7b3d-9a4f-2c8e5d6b1a95";
const values: Rhythm["values"] = [
  { id: low, label: "Low" },
  { id: high, label: "High" },
];
const check: Rhythm = {
  id: "0190f3a2-7c1e-7b3d-9a4f-2c8e5d6b1a90",
  name: "Walk",
  kind: "check",
  values: [],
  versions: [
    {
      starts_on: "2026-11-30",
      direction: "good",
      target: 1,
      target_level_id: null,
      target_period: "day",
      schedule: null,
      step: null,
    },
  ],
  pauses: [],
  ended_periods: [{ starts_on: last, ends_on: null }],
  counter_unit: null,
  created_at: "2026-11-30T12:00:00Z",
  updated_at: "2026-11-30T12:00:00Z",
};

function day(date: string, overrides: Partial<RhythmReportDay> = {}): RhythmReportDay {
  return { date, state: "expected", entry: null, note: null, daily_met: null, ...overrides };
}

function report(
  rhythm: Rhythm,
  totals: RhythmReportBucket["totals"],
  days: RhythmReportDay[],
  comparisons?: Pick<RhythmReportBucket, "evaluation" | "subperiods">,
): RhythmReport {
  return {
    rhythm,
    from: first,
    to: last,
    granularity: "week",
    days,
    buckets: [
      {
        starts_on: first,
        ends_on: last,
        active_days: 2,
        expected_days: 2,
        totals,
        evaluation: null,
        subperiods: [],
        ...comparisons,
      },
    ],
  };
}

function mockReport(response: RhythmReport) {
  const requests: string[] = [];
  api.use(
    http.get("/api/rhythms/:id/report", ({ request, params }) => {
      requests.push(new URL(request.url).search);
      expect(params.id).toBe(response.rhythm.id);
      return HttpResponse.json<RhythmReport>(response);
    }),
  );
  return requests;
}

function openReport() {
  return renderAppAt(
    `/rhythms/reports/${check.id}?reportFrom=${first}&reportTo=${last}&granularity=week`,
  );
}

beforeEach(() => {
  api.use(
    http.get("/api/devices/current", () => HttpResponse.json(device)),
    http.get("/api/rhythms", () => HttpResponse.json<Rhythm[]>([check])),
    http.get("/api/rhythm-days/:date", () =>
      HttpResponse.json<RhythmDay>({
        date: "2026-12-01",
        today: "2026-12-01",
        items: [],
        others: [],
      }),
    ),
  );
});

test("opens an ended Rhythm with the selected dates and granularity in the URL", async () => {
  const requests = mockReport(report(check, { kind: "check", practiced_days: 0 }, [day(first)]));
  const history = renderAppAt("/rhythms?from=2025&to=2025-06");
  const nav = within(await screen.findByRole("navigation", { name: "Rhythms" }));
  await userEvent.click(nav.getByRole("link", { name: "Reports" }));
  expect(history.location.pathname.replace(/\/$/, "")).toBe("/rhythms/reports");
  const filters = within(await screen.findByRole("form", { name: "Report filters" }));
  fireEvent.change(filters.getByLabelText("From"), { target: { value: first } });
  fireEvent.change(filters.getByLabelText("To"), { target: { value: last } });
  await userEvent.selectOptions(filters.getByLabelText("Granularity"), "week");
  await userEvent.click(filters.getByRole("button", { name: "Apply filters" }));
  await userEvent.click(await screen.findByRole("link", { name: /Walk.*Ended.*2026-12-04/ }));
  await screen.findByText("Practiced days");
  expect(history.location.pathname).toBe(`/rhythms/reports/${check.id}`);
  expect(Object.fromEntries(new URLSearchParams(history.location.search))).toEqual({
    from: "2025",
    to: "2025-06",
    reportFrom: first,
    reportTo: last,
    granularity: "week",
  });
  expect(Object.fromEntries(new URLSearchParams(requests.at(-1)))).toEqual({
    from: first,
    to: last,
    granularity: "week",
  });
});

test("shows Check practice after End and keeps both mixed Target comparisons", async () => {
  mockReport(
    report(
      check,
      { kind: "check", practiced_days: 2 },
      [
        day(first, { entry: { type: "check", date: first }, daily_met: true }),
        day("2026-12-03", { daily_met: false }),
        day(last, { entry: { type: "check", date: last }, state: "out_of_effect" }),
      ],
      {
        evaluation: null,
        subperiods: [
          {
            starts_on: first,
            ends_on: first,
            period: "day",
            eligible_days: 1,
            nominal_days: 2,
            evaluation: { direction: "good", done: 1, threshold: 1, met: true },
          },
          {
            starts_on: "2026-12-03",
            ends_on: "2026-12-03",
            period: "day",
            eligible_days: 1,
            nominal_days: 1,
            evaluation: { direction: "bad", done: 0, threshold: 0, met: true },
          },
        ],
      },
    ),
  );
  openReport();
  expect(await screen.findByRole("img", { name: "Daily activity heatmap" })).toBeTruthy();
  expect(screen.getByText("Practiced days")).toBeTruthy();
  expect(screen.getByText(/Minimum 1/)).toBeTruthy();
  expect(screen.getByText(/Maximum 0/)).toBeTruthy();
  expect(screen.getByText(/1 of 2 days eligible/)).toBeTruthy();
  const history = within(screen.getByRole("table", { name: "Daily history" }));
  expect(history.getByText("Out of effect")).toBeTruthy();
  expect(history.getAllByText("Practiced")).toHaveLength(2);
});

test("shows Counter gross total, active-day average, and daily heatmap", async () => {
  mockReport(
    report(
      { ...check, kind: "counter", counter_unit: { singular: "mile", plural: "miles" } },
      { kind: "counter", total: 9.125, average: 2.063 },
      [
        day(first, { entry: { type: "counter", date: first, amount: 4.125 } }),
        day("2026-12-03"),
        day(last, { state: "out_of_effect", entry: { type: "counter", date: last, amount: 5 } }),
      ],
    ),
  );
  openReport();
  expect(await screen.findByText("2.063 miles")).toBeTruthy();
  expect(screen.getByText("9.125 miles")).toBeTruthy();
  expect(screen.getByRole("img", { name: "Daily activity heatmap" })).toBeTruthy();
  expect(screen.getByText("4.125 miles")).toBeTruthy();
});

test("shows Scale evolution on its ordered levels and counts each level", async () => {
  mockReport(
    report(
      { ...check, kind: "scale", values },
      {
        kind: "scale",
        levels: [
          { level_id: low, count: 0 },
          { level_id: high, count: 1 },
        ],
        met_days: 1,
      },
      [
        day(first, { entry: { type: "scale", date: first, level_id: high }, daily_met: true }),
        day("2026-12-03"),
      ],
    ),
  );
  openReport();
  expect(await screen.findByRole("img", { name: "Scale evolution" })).toBeTruthy();
  expect(screen.getByRole("list", { name: "Level distribution" }).textContent).toContain("Low0");
  expect(screen.getByRole("list", { name: "Level distribution" }).textContent).toContain("High1");
  const days = within(screen.getByRole("table", { name: "Daily history" }));
  expect(days.getByText("High")).toBeTruthy();
  expect(days.getByText("No entry")).toBeTruthy();
});

test("shows Tag Mark totals by value and the same Marks in daily history", async () => {
  const tagValues = [
    { id: low, label: "🧭".repeat(20) },
    { id: high, label: "🎒" },
  ];
  mockReport(
    report(
      { ...check, kind: "tag", values: tagValues },
      {
        kind: "tag",
        total: 5,
        marked_days: 1,
        values: [
          { value_id: low, count: 3 },
          { value_id: high, count: 2 },
        ],
      },
      [
        day(first, {
          entry: {
            type: "tag",
            date: first,
            marks: [
              { value_id: low, count: 3 },
              { value_id: high, count: 2 },
            ],
          },
        }),
      ],
    ),
  );
  openReport();
  const valuesList = within(await screen.findByRole("list", { name: "Marks by value" }));
  expect(valuesList.getByText(tagValues[0]!.label)).toBeTruthy();
  expect(valuesList.getByText("3")).toBeTruthy();
  expect(valuesList.getByText("2")).toBeTruthy();
  expect(screen.getByText("Total Marks")).toBeTruthy();
  expect(screen.getByRole("img", { name: "Daily activity heatmap" })).toBeTruthy();
  expect(
    within(screen.getByRole("table", { name: "Daily history" })).getByText(/🧭.*3/),
  ).toBeTruthy();
});

test("rejects a reversed date range before requesting a report", async () => {
  const requests = mockReport(report(check, { kind: "check", practiced_days: 0 }, [day(first)]));
  renderAppAt(`/rhythms/reports/${check.id}?reportFrom=${last}&reportTo=${first}&granularity=week`);
  expect(await screen.findByText("To must be on or after From.")).toBeTruthy();
  expect(requests).toEqual([]);
});

test("uses the API Civil Date for the default month through today", async () => {
  const requests = mockReport(report(check, { kind: "check", practiced_days: 0 }, [day(first)]));
  renderAppAt(`/rhythms/reports/${check.id}`);
  await waitFor(() =>
    expect(requests).toEqual(["?from=2026-12-01&to=2026-12-01&granularity=month"]),
  );
});

test("refreshes the open report after a Check is recorded from the dashboard widget", async () => {
  let entry: RhythmReportDay["entry"] = null;
  api.use(
    http.get("/api/rhythm-days/:date", ({ params }) =>
      HttpResponse.json<RhythmDay>({
        date: String(params.date),
        today: first,
        others: [],
        items: [
          {
            id: check.id,
            name: check.name,
            kind: check.kind,
            values: check.values,
            counter_unit: null,
            version: check.versions[0]!,
            state: "active",
            entry,
            note: null,
            daily_met: null,
            progress: null,
          },
        ],
      }),
    ),
    http.put("/api/rhythms/:id/entries/:date", () => {
      entry = { date: first, type: "check" };
      return HttpResponse.json<PutRhythmEntryResponse>(entry);
    }),
    http.get("/api/rhythms/:id/report", () =>
      HttpResponse.json<RhythmReport>(
        report(check, { kind: "check", practiced_days: entry ? 1 : 0 }, [day(first, { entry })]),
      ),
    ),
  );
  openReport();
  const history = within(await screen.findByRole("table", { name: "Daily history" }));
  expect(history.getByText("No entry")).toBeTruthy();
  await userEvent.click(await screen.findByRole("checkbox", { name: "Walk" }));
  await history.findByText("Practiced");
});
