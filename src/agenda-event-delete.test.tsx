import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { aCalendar, aCalendarConnection, aCalendarEvent, api, device, problem } from "../test/api";
import { renderAppAt } from "../test/render";

const coffee = aCalendarEvent({
  period: { all_day: true, start: "2026-11-30", end: "2026-12-01" },
});
const eventUrl = `/agenda/events/${coffee.event_id}`;

beforeEach(() => {
  setSystemTime(new Date(2026, 10, 30, 13, 20));
  const connection = aCalendarConnection({ status: "connected", has_local_snapshot: true });
  api.use(
    http.get("/api/devices/current", () => HttpResponse.json(device)),
    http.get("/api/calendar/connection", () => HttpResponse.json(connection)),
    http.post("/api/calendar/sync", () => HttpResponse.json(connection)),
    http.get("/api/calendars", () => HttpResponse.json([aCalendar()])),
    http.get("/api/calendar/occurrences", () =>
      HttpResponse.json({ occurrences: [coffee], incomplete: false }),
    ),
    http.get("/api/calendar/events/:id", () => HttpResponse.json(coffee)),
  );
});

afterEach(() => setSystemTime());

async function deleteEvent() {
  const detail = within(await screen.findByRole("dialog", { name: "Coffee" }));
  await userEvent.click(detail.getByRole("button", { name: "Delete" }));
}

test("deleting a one-time event confirms with its version and removes the event from the same month", async () => {
  let removed = false;
  const queries: string[] = [];
  api.use(
    http.get("/api/calendar/occurrences", () =>
      HttpResponse.json({ occurrences: removed ? [] : [coffee], incomplete: false }),
    ),
    http.get("/api/calendar/events/:id", () =>
      removed ? problem(404, "Event not found.") : HttpResponse.json(coffee),
    ),
    http.delete("/api/calendar/events/:id", ({ request }) => {
      queries.push(new URL(request.url).search);
      removed = true;
      return new HttpResponse(null, { status: 204 });
    }),
  );

  const history = renderAppAt("/agenda?month=2026-11");
  const month = within(await screen.findByRole("table", { name: "November 2026" }));
  await userEvent.click(await month.findByRole("button", { name: "Coffee" }));
  await deleteEvent();

  const confirm = within(await screen.findByRole("dialog", { name: "Delete event?" }));
  expect(confirm.getByText('"Coffee" will be deleted from Google Calendar.')).toBeDefined();
  expect(queries).toEqual([]);
  await userEvent.click(confirm.getByRole("button", { name: "cancel" }));
  expect(await screen.findByRole("dialog", { name: "Coffee" })).toBeDefined();
  expect(queries).toEqual([]);

  await deleteEvent();
  await userEvent.click(
    within(await screen.findByRole("dialog", { name: "Delete event?" })).getByRole("button", {
      name: "Delete",
    }),
  );

  await waitFor(() => expect(history.location.href).toBe("/agenda?month=2026-11"));
  await waitFor(() => expect(!!month.queryByRole("button", { name: "Coffee" })).toBe(false));
  expect(queries).toEqual(["?version=event-version"]);
  expect(screen.queryByText("This event is no longer available.")).toBeNull();
});

const recurring = aCalendarEvent({
  ...coffee,
  occurrence_start: "2026-11-29T13:00:00Z",
  series: {
    title: "Coffee series",
    location: null,
    description: null,
    version: "series-version",
    can_edit: false,
    can_delete: true,
  },
});
const occurrenceUrl = `${eventUrl}?occurrence_start=${encodeURIComponent(recurring.occurrence_start!)}`;

test.each([
  [
    "This event",
    "Delete this event?",
    { scope: "occurrence", version: "event-version", occurrence_start: "2026-11-29T13:00:00Z" },
  ],
  ["All events", "Delete all events?", { scope: "series", version: "series-version" }],
])("deleting %s uses the matching scope and version", async (choice, confirmation, query) => {
  const writes: object[] = [];
  api.use(
    http.get("/api/calendar/events/:id", () => HttpResponse.json(recurring)),
    http.delete("/api/calendar/events/:id", ({ request }) => {
      writes.push(Object.fromEntries(new URL(request.url).searchParams));
      return new HttpResponse(null, { status: 204 });
    }),
  );

  const history = renderAppAt(occurrenceUrl);
  await deleteEvent();
  const scope = within(
    await screen.findByRole("dialog", { name: "Delete this event or all events?" }),
  );
  await userEvent.click(scope.getByRole("button", { name: choice }));
  const confirm = within(await screen.findByRole("dialog", { name: confirmation }));
  await userEvent.click(confirm.getByRole("button", { name: "Delete" }));

  await waitFor(() => expect(history.location.href).toBe("/agenda?month=2026-11"));
  expect(writes).toEqual([query]);
});

test("the delete scope omits All events without series permission and keeps a conflict in the confirmation", async () => {
  api.use(
    http.get("/api/calendar/events/:id", () =>
      HttpResponse.json({ ...recurring, series: { ...recurring.series!, can_delete: false } }),
    ),
    http.delete("/api/calendar/events/:id", () =>
      problem(409, "The event changed in Google Calendar."),
    ),
  );
  const history = renderAppAt(occurrenceUrl);
  await deleteEvent();
  const scope = within(
    await screen.findByRole("dialog", { name: "Delete this event or all events?" }),
  );
  expect(scope.queryByRole("button", { name: "All events" })).toBeNull();
  await userEvent.click(scope.getByRole("button", { name: "This event" }));

  const confirm = within(await screen.findByRole("dialog", { name: "Delete this event?" }));
  await userEvent.click(confirm.getByRole("button", { name: "Delete" }));

  expect(
    await confirm.findByText("The event changed in Google Calendar.", { exact: false }),
  ).toBeDefined();
  expect(history.location.href).toBe(occurrenceUrl);
});

test("a 503 explains an uncertain delete even if the refreshed month no longer contains the event", async () => {
  let removed = false;
  api.use(
    http.get("/api/calendar/occurrences", () =>
      HttpResponse.json({ occurrences: removed ? [] : [coffee], incomplete: false }),
    ),
    http.get("/api/calendar/events/:id", () =>
      removed ? problem(404, "Event not found.") : HttpResponse.json(coffee),
    ),
    http.delete("/api/calendar/events/:id", () => {
      removed = true;
      return problem(503, "Google Calendar is unavailable. The deletion may have been applied.");
    }),
  );
  renderAppAt(eventUrl);
  const month = within(await screen.findByRole("table", { name: "November 2026", hidden: true }));
  await waitFor(() =>
    expect(month.getByRole("button", { name: "Coffee", hidden: true })).toBeDefined(),
  );
  await deleteEvent();
  const confirm = within(await screen.findByRole("dialog", { name: "Delete event?" }));
  await userEvent.click(confirm.getByRole("button", { name: "Delete" }));

  expect(
    await confirm.findByText(
      "Google Calendar is unavailable. The deletion may have been applied.",
      { exact: false },
    ),
  ).toBeDefined();
  await waitFor(() =>
    expect(month.queryByRole("button", { name: "Coffee", hidden: true })).toBeNull(),
  );
});

test("a missing event closes the delete confirmation, refreshes the month and shows the missing event toast", async () => {
  let removed = false;
  api.use(
    http.get("/api/calendar/occurrences", () =>
      HttpResponse.json({ occurrences: removed ? [] : [coffee], incomplete: false }),
    ),
    http.delete("/api/calendar/events/:id", () => {
      removed = true;
      return problem(404, "Event not found.");
    }),
  );
  const history = renderAppAt(eventUrl);
  await deleteEvent();
  const confirm = within(await screen.findByRole("dialog", { name: "Delete event?" }));
  await userEvent.click(confirm.getByRole("button", { name: "Delete" }));

  expect(await screen.findByText("This event is no longer available.")).toBeDefined();
  expect(history.location.href).toBe("/agenda?month=2026-11");
  expect(screen.queryByRole("dialog")).toBeNull();
  const month = within(await screen.findByRole("table", { name: "November 2026" }));
  await waitFor(() => expect(!!month.queryByRole("button", { name: "Coffee" })).toBe(false));
});
