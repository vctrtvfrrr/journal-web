import { afterEach, beforeEach, expect, setSystemTime, spyOn, test } from "bun:test";
import { timeoutManager } from "@tanstack/react-query";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { aCalendar, aCalendarConnection, anOccurrence, api, device, problem } from "../test/api";
import { renderAppAt } from "../test/render";
import type { CalendarOccurrenceList } from "./api/generated";

const emptySchedule = { occurrences: [], incomplete: false } satisfies CalendarOccurrenceList;

beforeEach(() => {
  setSystemTime(new Date(2026, 10, 30, 13, 20));
  api.use(http.get("/api/devices/current", () => HttpResponse.json(device)));
});

afterEach(() => setSystemTime());

async function sidebar() {
  return within(await screen.findByRole("complementary", { name: "Left sidebar" }));
}

test("the widget reads today plus 14 days in the browser time zone and shows an empty schedule", async () => {
  let query: URLSearchParams | undefined;
  const connection = aCalendarConnection({ status: "connected", has_local_snapshot: true });
  api.use(
    http.get("/api/calendar/connection", () => HttpResponse.json(connection)),
    http.post("/api/calendar/sync", () => HttpResponse.json(connection)),
    http.get("/api/calendar/occurrences", ({ request }) => {
      query = new URL(request.url).searchParams;
      return HttpResponse.json(emptySchedule);
    }),
  );
  renderAppAt("/");

  const widget = await sidebar();
  expect(await widget.findByText("No events in the next 14 days")).toBeDefined();
  expect(query?.get("from")).toBe("2026-11-30");
  expect(query?.get("to")).toBe("2026-12-15");
  expect(query?.get("time_zone")).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
});

test.each([
  [aCalendarConnection(), "Connect Google Calendar"],
  [
    aCalendarConnection({ status: "connected", sync_in_progress: true }),
    "Importing your calendars…",
  ],
  [
    aCalendarConnection({ status: "connected", last_sync_error: "Google unavailable" }),
    "Couldn't import your calendars.",
  ],
] as const)("the widget waits for a readable snapshot (%j)", async (connection, notice) => {
  let occurrencesRead = false;
  api.use(
    http.get("/api/calendar/connection", () => HttpResponse.json(connection)),
    http.post("/api/calendar/sync", () => HttpResponse.json(connection)),
    http.get("/api/calendar/occurrences", () => {
      occurrencesRead = true;
      return HttpResponse.json(emptySchedule);
    }),
  );
  renderAppAt("/");

  const widget = await sidebar();
  expect(await widget.findByText(notice)).toBeDefined();
  await waitFor(() => expect(occurrencesRead).toBe(true));
  expect(widget.queryByText("No events in the next 14 days") === null).toBe(true);
});

test("an incomplete empty result explains the missing events", async () => {
  api.use(
    http.get("/api/calendar/connection", () =>
      HttpResponse.json(aCalendarConnection({ status: "revoked", has_local_snapshot: true })),
    ),
    http.get("/api/calendar/occurrences", () =>
      HttpResponse.json({ ...emptySchedule, incomplete: true }),
    ),
  );
  renderAppAt("/");

  const widget = await sidebar();
  expect(await widget.findByText(/Some recurring events couldn't be shown/)).toBeDefined();
  expect(widget.queryByText("No events in the next 14 days") === null).toBe(true);
});

test("the widget waits for events in the new range after midnight", async () => {
  const nextRange = Promise.withResolvers<void>();
  const occurrence = anOccurrence({
    title: "Old result",
    period: { all_day: true, start: "2026-12-02", end: "2026-12-03" },
  });
  api.use(
    http.get("/api/calendar/connection", () =>
      HttpResponse.json(aCalendarConnection({ status: "revoked", has_local_snapshot: true })),
    ),
    http.get("/api/calendar/occurrences", async ({ request }) => {
      if (new URL(request.url).searchParams.get("from") === "2026-12-01") {
        await nextRange.promise;
        return HttpResponse.json(emptySchedule);
      }
      return HttpResponse.json({ occurrences: [occurrence], incomplete: true });
    }),
  );
  renderAppAt("/");

  const widget = await sidebar();
  expect(await widget.findByRole("button", { name: "Old result, All day" })).toBeDefined();
  try {
    setSystemTime(new Date(2026, 11, 1, 0, 1));
    fireEvent(window, new Event("visibilitychange"));
    expect(await widget.findByText("Loading events...")).toBeDefined();
    expect(widget.queryByRole("button", { name: "Old result, All day" }) === null).toBe(true);
    expect(widget.queryByText(/Some recurring events couldn't be shown/) === null).toBe(true);
    expect(widget.queryByText("No events in the next 14 days") === null).toBe(true);
  } finally {
    nextRange.resolve();
  }
  expect(await widget.findByText("No events in the next 14 days")).toBeDefined();
});

function localInstant(day: number, hour: number, minute = 0) {
  return new Date(2026, 10, day, hour, minute).toISOString();
}

test("an idle connection detects a finished background sync and refreshes the widget", async () => {
  const setInterval = timeoutManager.setInterval.bind(timeoutManager);
  const timers = spyOn(timeoutManager, "setInterval").mockImplementation((callback, delay) =>
    setInterval(callback, delay === 15_000 ? 80 : delay),
  );
  let connectionReads = 0;
  let refresh = false;
  const initial = aCalendarConnection({
    status: "connected",
    has_local_snapshot: true,
    last_synced_at: localInstant(29, 12),
  });
  api.use(
    http.get("/api/calendar/connection", () => {
      connectionReads++;
      return HttpResponse.json({
        ...initial,
        last_synced_at: refresh ? localInstant(30, 12) : initial.last_synced_at,
      });
    }),
    http.post("/api/calendar/sync", () => HttpResponse.json(initial)),
    http.get("/api/calendar/occurrences", () =>
      refresh ? problem(400, "Couldn't refresh events.") : HttpResponse.json(emptySchedule),
    ),
  );
  try {
    renderAppAt("/");
    const widget = await sidebar();
    expect(await widget.findByText("No events in the next 14 days")).toBeDefined();
    await waitFor(() => expect(connectionReads).toBeGreaterThanOrEqual(2));
    refresh = true;
    expect(await widget.findByText("Couldn't refresh events.")).toBeDefined();
    expect(widget.queryByText("No events in the next 14 days") === null).toBe(true);
  } finally {
    timers.mockRestore();
  }
});

test("the Schedule keeps revoked events, skips empty days and moves today's Now rule", async () => {
  const longTitle = "Daily stand-up with the platform team and other working groups";
  const occurrences = [
    anOccurrence({
      title: longTitle,
      period: {
        all_day: false,
        start: localInstant(30, 10),
        end: localInstant(30, 10, 15),
        time_zone: "UTC",
      },
    }),
    anOccurrence({
      event_id: "0193b3a0-0000-7000-8000-000000000023",
      title: "Dentist",
      period: {
        all_day: false,
        start: localInstant(30, 14, 30),
        end: localInstant(30, 15, 30),
        time_zone: "UTC",
      },
    }),
    anOccurrence({
      event_id: "0193b3a0-0000-7000-8000-000000000024",
      title: "Mom's birthday",
      period: { all_day: true, start: "2026-11-30", end: "2026-12-01" },
    }),
    anOccurrence({
      event_id: "0193b3a0-0000-7000-8000-000000000025",
      title: "Quarter planning",
      period: {
        all_day: false,
        start: localInstant(33, 9),
        end: localInstant(33, 11),
        time_zone: "UTC",
      },
    }),
  ];
  api.use(
    http.get("/api/calendar/connection", () =>
      HttpResponse.json(aCalendarConnection({ status: "revoked", has_local_snapshot: true })),
    ),
    http.get("/api/calendars", () => HttpResponse.json([aCalendar()])),
    http.get("/api/calendar/occurrences", () =>
      HttpResponse.json({ occurrences, incomplete: false } satisfies CalendarOccurrenceList),
    ),
  );
  renderAppAt("/");

  const widget = await sidebar();
  expect(await widget.findByText(/Google Calendar access was revoked/)).toBeDefined();
  const schedule = await widget.findByRole("list", { name: "Schedule" });
  const days = within(schedule).getAllByRole("listitem");
  expect(days).toHaveLength(2);
  expect(within(days[1]).getByText("Thu")).toBeDefined();

  const today = within(days[0]);
  const [birthday, standup, dentist] = today.getAllByRole("button");
  expect(birthday.getAttribute("aria-label")).toBe("Mom's birthday, All day");
  expect(standup.getAttribute("aria-label")).toBe(`${longTitle}, 10:00–10:15`);
  expect(dentist.getAttribute("aria-label")).toBe("Dentist, 14:30–15:30");
  const title = within(standup).getByText(longTitle);
  expect(title.classList.contains("truncate")).toBe(true);
  expect(standup.classList.contains("min-w-0")).toBe(true);
  expect(title.nextElementSibling?.textContent).toBe("10:00–10:15");

  const now = today.getByRole("separator", { name: "Now" });
  expect(now.previousElementSibling?.getAttribute("aria-label")).toBe(
    standup.getAttribute("aria-label"),
  );
  expect(now.nextElementSibling?.getAttribute("aria-label")).toBe(
    dentist.getAttribute("aria-label"),
  );
  setSystemTime(new Date(2026, 10, 30, 15));
  fireEvent(window, new Event("visibilitychange"));
  expect(
    today
      .getByRole("separator", { name: "Now" })
      .previousElementSibling?.getAttribute("aria-label"),
  ).toBe(dentist.getAttribute("aria-label"));
});

test("mounting requests a sync and the finished run refreshes events and Calendar colors", async () => {
  const snapshot = aCalendarConnection({
    status: "connected",
    has_local_snapshot: true,
    last_synced_at: localInstant(29, 12),
  });
  let requests = 0;
  let completed = false;
  const period = {
    all_day: false,
    start: localInstant(30, 14, 30),
    end: localInstant(30, 15, 30),
    time_zone: "UTC",
  } as const;
  api.use(
    http.post("/api/calendar/sync", () => {
      requests++;
      return HttpResponse.json({ ...snapshot, sync_in_progress: true }, { status: 202 });
    }),
    http.get("/api/calendar/connection", () =>
      HttpResponse.json({
        ...snapshot,
        sync_in_progress: requests > 0 && !completed,
        last_synced_at: completed ? localInstant(30, 13, 20) : snapshot.last_synced_at,
      }),
    ),
    http.get("/api/calendar/occurrences", () =>
      HttpResponse.json({
        occurrences: [anOccurrence({ title: completed ? "Dentist" : "Coffee", period })],
        incomplete: !completed,
      } satisfies CalendarOccurrenceList),
    ),
    http.get("/api/calendars", () =>
      HttpResponse.json([aCalendar({ color: completed ? "#123abc" : "#4285f4" })]),
    ),
  );
  renderAppAt("/");

  const widget = await sidebar();
  const coffee = await widget.findByRole("button", { name: "Coffee, 14:30–15:30" });
  expect(await widget.findByText(/Some recurring events couldn't be shown/)).toBeDefined();
  await waitFor(() => {
    expect(requests).toBe(1);
    expect(coffee.style.getPropertyValue("--calendar-color")).toBe("#4285f4");
  });

  completed = true;
  const dentist = await widget.findByRole(
    "button",
    { name: "Dentist, 14:30–15:30" },
    { timeout: 5_000 },
  );
  await waitFor(() => expect(dentist.style.getPropertyValue("--calendar-color")).toBe("#123abc"));
  expect(widget.queryByRole("button", { name: "Coffee, 14:30–15:30" })).toBeNull();
  expect(widget.queryByText(/Some recurring events couldn't be shown/) === null).toBe(true);
  expect(requests).toBe(1);
});
