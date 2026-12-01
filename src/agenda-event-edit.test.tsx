import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { aCalendar, aCalendarConnection, aCalendarEvent, api, device, problem } from "../test/api";
import { renderAppAt } from "../test/render";
import type { UpdateCalendarEventData } from "./api/generated";

const coffee = aCalendarEvent({
  location: "Cafe",
  description: "Bring notes",
  period: { all_day: true, start: "2026-11-30", end: "2026-12-02" },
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

async function editEvent() {
  const detail = within(await screen.findByRole("dialog", { name: "Coffee" }));
  await userEvent.click(detail.getByRole("button", { name: "Edit" }));
  return within(await screen.findByRole("dialog", { name: "Edit event" }));
}

test("editing a one-time event refreshes the month and sends only the changed title with the event version", async () => {
  let event = coffee;
  const writes: { query: string; body: UpdateCalendarEventData["body"] }[] = [];
  api.use(
    http.get("/api/calendar/occurrences", () =>
      HttpResponse.json({ occurrences: [event], incomplete: false }),
    ),
    http.patch("/api/calendar/events/:id", async ({ request }) => {
      const body = (await request.json()) as UpdateCalendarEventData["body"];
      writes.push({ query: new URL(request.url).search, body });
      event = { ...event, title: "Lunch" };
      return HttpResponse.json(event);
    }),
  );
  const history = renderAppAt("/agenda?month=2026-11");
  const month = await screen.findByRole("table", { name: "November 2026" });
  const day = within(within(month).getByRole("cell", { name: "Monday, November 30, 2026" }));
  await userEvent.click(await day.findByRole("button", { name: "Coffee" }));
  const form = await editEvent();
  expect(screen.getByRole("dialog", { name: "Edit event" }).contains(document.activeElement)).toBe(
    true,
  );
  expect(form.queryByLabelText("Calendar")).toBeNull();
  expect((form.getByLabelText("End date") as HTMLInputElement).value).toBe("2026-12-01");
  fireEvent.change(form.getByLabelText("Title"), { target: { value: "Lunch" } });
  await userEvent.click(form.getByRole("button", { name: "Save" }));

  await day.findByRole("button", { name: "Lunch" });
  await waitFor(() => expect(history.location.href).toBe("/agenda?month=2026-11"));
  expect(writes).toEqual([{ query: "?version=event-version", body: { title: "Lunch" } }]);
});

test("an untitled Event can save a location change without sending a title", async () => {
  const event = { ...coffee, title: "" };
  const writes: UpdateCalendarEventData["body"][] = [];
  api.use(
    http.get("/api/calendar/events/:id", () => HttpResponse.json(event)),
    http.patch("/api/calendar/events/:id", async ({ request }) => {
      writes.push((await request.json()) as UpdateCalendarEventData["body"]);
      return HttpResponse.json({ ...event, location: "Studio" });
    }),
  );
  const history = renderAppAt(eventUrl);
  const detail = within(await screen.findByRole("dialog", { name: "Untitled event" }));
  await userEvent.click(detail.getByRole("button", { name: "Edit" }));
  const form = within(await screen.findByRole("dialog", { name: "Edit event" }));
  expect((form.getByLabelText("Title") as HTMLInputElement).value).toBe("");
  fireEvent.change(form.getByLabelText("Location"), { target: { value: "Studio" } });
  await userEvent.click(form.getByRole("button", { name: "Save" }));

  await waitFor(() => expect(history.location.href).toBe("/agenda?month=2026-11"));
  expect(writes).toEqual([{ location: "Studio" }]);
});

const recurring = aCalendarEvent({
  ...coffee,
  occurrence_start: "2026-11-29",
  series: {
    title: "Coffee series",
    location: "Series location",
    description: "Series description",
    version: "series-version",
    can_edit: true,
    can_delete: false,
  },
});
const occurrenceUrl = `${eventUrl}?occurrence_start=${recurring.occurrence_start}`;

test("All events edits the series text with the series version and clears a location with null", async () => {
  const writes: { query: string; body: UpdateCalendarEventData["body"] }[] = [];
  api.use(
    http.get("/api/calendar/events/:id", () => HttpResponse.json(recurring)),
    http.patch("/api/calendar/events/:id", async ({ request }) => {
      writes.push({
        query: new URL(request.url).search,
        body: (await request.json()) as UpdateCalendarEventData["body"],
      });
      const series = { ...recurring.series!, location: null, version: "updated-series-version" };
      return HttpResponse.json({
        ...recurring,
        ...series,
        occurrence_start: null,
        period: { all_day: true, start: "2024-01-01", end: "2024-01-02" },
        series,
      });
    }),
  );
  const history = renderAppAt(occurrenceUrl);
  const detail = within(await screen.findByRole("dialog", { name: "Coffee" }));
  await userEvent.click(detail.getByRole("button", { name: "Edit" }));
  const scope = within(
    await screen.findByRole("dialog", { name: "Edit this event or all events?" }),
  );
  await userEvent.click(scope.getByRole("button", { name: "All events" }));
  const form = within(await screen.findByRole("dialog", { name: "Edit event" }));
  expect((form.getByLabelText("Title") as HTMLInputElement).value).toBe("Coffee series");
  expect((form.getByLabelText("Location") as HTMLInputElement).value).toBe("Series location");
  expect(form.queryByLabelText("Start date")).toBeNull();
  expect(form.queryByLabelText("All day")).toBeNull();
  fireEvent.change(form.getByLabelText("Location"), { target: { value: "" } });
  await userEvent.click(form.getByRole("button", { name: "Save" }));

  await waitFor(() => expect(history.location.href).toBe("/agenda?month=2026-11"));
  expect(writes).toEqual([
    { query: "?scope=series&version=series-version", body: { location: null } },
  ]);
});

test("This event converts a moved occurrence to all day using its original start", async () => {
  const moved = aCalendarEvent({
    ...recurring,
    occurrence_start: "2026-11-29T13:00:00Z",
    period: {
      all_day: false,
      start: new Date(2026, 10, 30, 15, 30).toISOString(),
      end: new Date(2026, 10, 30, 16, 30).toISOString(),
      time_zone: "UTC",
    },
  });
  const writes: { query: object; body: UpdateCalendarEventData["body"] }[] = [];
  api.use(
    http.get("/api/calendar/events/:id", () => HttpResponse.json(moved)),
    http.patch("/api/calendar/events/:id", async ({ request }) => {
      writes.push({
        query: Object.fromEntries(new URL(request.url).searchParams),
        body: (await request.json()) as UpdateCalendarEventData["body"],
      });
      return HttpResponse.json(moved);
    }),
  );
  const history = renderAppAt(
    `${eventUrl}?occurrence_start=${encodeURIComponent(moved.occurrence_start!)}`,
  );
  const detail = within(await screen.findByRole("dialog", { name: "Coffee" }));
  await userEvent.click(detail.getByRole("button", { name: "Edit" }));
  const scope = within(
    await screen.findByRole("dialog", { name: "Edit this event or all events?" }),
  );
  await userEvent.click(scope.getByRole("button", { name: "This event" }));
  const form = within(await screen.findByRole("dialog", { name: "Edit event" }));
  expect((form.getByLabelText("Start time") as HTMLInputElement).value).toBe("15:30");
  await userEvent.click(form.getByLabelText("All day"));
  await userEvent.click(form.getByRole("button", { name: "Save" }));

  await waitFor(() => expect(history.location.href).toBe("/agenda?month=2026-11"));
  expect(writes).toEqual([
    {
      query: {
        version: "event-version",
        scope: "occurrence",
        occurrence_start: "2026-11-29T13:00:00Z",
      },
      body: { period: { all_day: true, start: "2026-11-30", end: "2026-12-01" } },
    },
  ]);
});

test("Reload keeps the draft, updates untouched fields and sends the latest version", async () => {
  let current = coffee;
  let reads = 0;
  const writes: { query: string; body: UpdateCalendarEventData["body"] }[] = [];
  api.use(
    http.get("/api/calendar/events/:id", () => {
      reads++;
      return HttpResponse.json(current);
    }),
    http.patch("/api/calendar/events/:id", async ({ request }) => {
      writes.push({
        query: new URL(request.url).search,
        body: (await request.json()) as UpdateCalendarEventData["body"],
      });
      if (writes.length === 1) {
        current = { ...coffee, location: "New cafe", version: "new-version" };
        return problem(409, "The event changed in Google Calendar.");
      }
      return HttpResponse.json({ ...current, title: "Lunch" });
    }),
  );
  const history = renderAppAt(eventUrl);
  const form = await editEvent();
  fireEvent.change(form.getByLabelText("Title"), { target: { value: "Lunch" } });
  await userEvent.click(form.getByRole("button", { name: "Save" }));
  expect(
    await form.findByText("The event changed in Google Calendar.", { exact: false }),
  ).toBeDefined();
  expect((form.getByLabelText("Title") as HTMLInputElement).value).toBe("Lunch");
  expect(reads).toBe(1);

  await userEvent.click(form.getByRole("button", { name: "Reload" }));
  await waitFor(() =>
    expect((form.getByLabelText("Location") as HTMLInputElement).value).toBe("New cafe"),
  );
  expect(reads).toBe(2);
  expect((form.getByLabelText("Title") as HTMLInputElement).value).toBe("Lunch");
  await userEvent.click(form.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(history.location.href).toBe("/agenda?month=2026-11"));
  expect(writes).toEqual([
    { query: "?version=event-version", body: { title: "Lunch" } },
    { query: "?version=new-version", body: { title: "Lunch" } },
  ]);
});

test("a 503 displays the edit failure detail and refreshes the month without losing the draft", async () => {
  let current = coffee;
  api.use(
    http.get("/api/calendar/occurrences", () =>
      HttpResponse.json({ occurrences: [current], incomplete: false }),
    ),
    http.get("/api/calendar/events/:id", () => HttpResponse.json(current)),
    http.patch("/api/calendar/events/:id", () => {
      current = { ...coffee, title: "Lunch", version: "new-version" };
      return problem(503, "Google Calendar is unavailable. The change may have been applied.");
    }),
  );

  const history = renderAppAt(eventUrl);
  const form = await editEvent();
  const month = within(await screen.findByRole("table", { name: "November 2026", hidden: true }));
  expect(month.getAllByRole("button", { name: "Coffee", hidden: true })).toHaveLength(2);
  fireEvent.change(form.getByLabelText("Title"), { target: { value: "Lunch" } });
  await userEvent.click(form.getByRole("button", { name: "Save" }));

  expect(
    await form.findByText("Google Calendar is unavailable. The change may have been applied.", {
      exact: false,
    }),
  ).toBeDefined();
  expect((form.getByLabelText("Title") as HTMLInputElement).value).toBe("Lunch");
  await waitFor(() =>
    expect(month.getAllByRole("button", { name: "Lunch", hidden: true })).toHaveLength(2),
  );
  expect(history.location.href).toBe(eventUrl);
});

test("a missing event closes the editor and shows the missing event toast", async () => {
  api.use(http.patch("/api/calendar/events/:id", () => problem(404, "Event not found.")));
  const history = renderAppAt(eventUrl);
  const form = await editEvent();
  fireEvent.change(form.getByLabelText("Title"), { target: { value: "Lunch" } });
  await userEvent.click(form.getByRole("button", { name: "Save" }));

  expect(await screen.findByText("This event is no longer available.")).toBeDefined();
  expect(history.location.href).toBe("/agenda?month=2026-11");
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("editing an end time preserves an unchanged start in a repeated DST hour", async () => {
  const originalZone = process.env.TZ;
  process.env.TZ = "America/New_York";
  try {
    const event = {
      ...coffee,
      period: {
        all_day: false,
        start: "2026-11-01T05:30:45Z",
        end: "2026-11-01T07:30:00Z",
        time_zone: "America/New_York",
      },
    } as const;
    const writes: UpdateCalendarEventData["body"][] = [];
    api.use(
      http.get("/api/calendar/events/:id", () => HttpResponse.json(event)),
      http.patch("/api/calendar/events/:id", async ({ request }) => {
        writes.push((await request.json()) as UpdateCalendarEventData["body"]);
        return HttpResponse.json(event);
      }),
    );

    const history = renderAppAt(eventUrl);
    const form = await editEvent();
    expect((form.getByLabelText("Start time") as HTMLInputElement).value).toBe("01:30");
    fireEvent.change(form.getByLabelText("End time"), { target: { value: "03:00" } });
    await userEvent.click(form.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(history.location.href).toBe("/agenda?month=2026-11"));
    expect(writes).toEqual([
      {
        period: {
          all_day: false,
          start: "2026-11-01T05:30:45Z",
          end: "2026-11-01T08:00:00.000Z",
          time_zone: "America/New_York",
        },
      },
    ]);
  } finally {
    process.env.TZ = originalZone;
  }
});

test("a pending edit refreshes Agenda after the owner leaves the dialog", async () => {
  const response = Promise.withResolvers<void>();
  const requested = Promise.withResolvers<void>();
  let current = coffee;
  api.use(
    http.get("/api/calendar/occurrences", () =>
      HttpResponse.json({ occurrences: [current], incomplete: false }),
    ),
    http.patch("/api/calendar/events/:id", async () => {
      requested.resolve();
      await response.promise;
      current = {
        ...coffee,
        title: "Lunch",
        period: { all_day: true, start: "2027-01-04", end: "2027-01-05" },
      };
      return HttpResponse.json(current);
    }),
  );

  const history = renderAppAt(eventUrl);
  const form = await editEvent();
  fireEvent.change(form.getByLabelText("Title"), { target: { value: "Lunch" } });
  await userEvent.click(form.getByRole("button", { name: "Save" }));
  await requested.promise;

  await act(async () => history.push("/agenda?month=2027-01"));
  const january = within(await screen.findByRole("table", { name: "January 2027" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  response.resolve();

  await january.findByRole("button", { name: "Lunch" });
  expect(history.location.href).toBe("/agenda?month=2027-01");
});
