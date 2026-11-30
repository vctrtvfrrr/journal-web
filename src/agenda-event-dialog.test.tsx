import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { createMemoryHistory } from "@tanstack/react-router";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import {
  aCalendar,
  aCalendarConnection,
  aCalendarEvent,
  aNote,
  aNotebook,
  anOccurrence,
  api,
  device,
  problem,
} from "../test/api";
import { renderAppAt } from "../test/render";
import { setViewportWidth } from "../test/viewport";
import type { CalendarEvent, CalendarOccurrenceList } from "./api/generated";
import { App } from "./app";

const coffee = anOccurrence({
  period: { all_day: true, start: "2026-11-30", end: "2026-12-01" },
});

function serveEvents(occurrences: CalendarOccurrenceList["occurrences"]) {
  api.use(
    http.get("/api/calendar/occurrences", () =>
      HttpResponse.json({ occurrences, incomplete: false } satisfies CalendarOccurrenceList),
    ),
  );
}

function serveDetail(event: CalendarEvent) {
  api.use(http.get("/api/calendar/events/:id", () => HttpResponse.json(event)));
}

beforeEach(() => {
  setSystemTime(new Date(2026, 10, 30, 13, 20));
  const connection = aCalendarConnection({ status: "connected", has_local_snapshot: true });
  api.use(
    http.get("/api/devices/current", () => HttpResponse.json(device)),
    http.get("/api/calendar/connection", () => HttpResponse.json(connection)),
    http.post("/api/calendar/sync", () => HttpResponse.json(connection)),
    http.get("/api/calendars", () => HttpResponse.json([aCalendar()])),
  );
  serveEvents([coffee]);
  serveDetail(aCalendarEvent(coffee));
});

afterEach(() => setSystemTime());

test("a widget event opens over the dashboard at its canonical URL and Close restores focus", async () => {
  const history = renderAppAt("/?q=coffee");
  const trigger = await screen.findByRole("button", { name: "Coffee, All day" });
  await userEvent.click(trigger);

  const dialog = await screen.findByRole("dialog", { name: "Coffee" });
  expect(history.location.pathname).toBe(`/agenda/events/${coffee.event_id}`);
  expect(history.location.search).toBe("");
  expect(screen.getByText("Tasks", { selector: "h2" })).toBeDefined();
  expect(dialog.contains(document.activeElement)).toBe(true);

  await userEvent.keyboard("{Escape}");
  await waitFor(() => expect(history.location.href).toBe("/?q=coffee"));
  await waitFor(() => expect(document.activeElement === trigger).toBe(true));
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("a direct link loads the original occurrence and closes to the month where it moved", async () => {
  const originalStart = "2026-12-10T13:00:00Z";
  const moved = aCalendarEvent({
    title: "Moved coffee",
    occurrence_start: originalStart,
    period: { all_day: true, start: "2027-01-02", end: "2027-01-05" },
    series: {
      title: "Coffee",
      description: null,
      location: null,
      version: "series-version",
      can_edit: true,
      can_delete: true,
    },
  });
  const starts: (string | null)[] = [];
  api.use(
    http.get("/api/calendar/events/:id", ({ request }) => {
      starts.push(new URL(request.url).searchParams.get("occurrence_start"));
      return HttpResponse.json(moved);
    }),
  );
  const history = renderAppAt(
    `/agenda/events/${coffee.event_id}?occurrence_start=${encodeURIComponent(originalStart)}`,
  );

  const dialog = await screen.findByRole("dialog", { name: "Moved coffee" });
  expect(starts).toEqual([originalStart]);
  expect(screen.getByText("January 2027", { selector: "h3" })).toBeDefined();
  expect(dialog.textContent).toContain("Jan 2, 2027 – Jan 4, 2027 · All day");
  expect(dialog.textContent).toContain("Repeats");

  await userEvent.click(within(dialog).getByRole("button", { name: /Close/ }));
  await waitFor(() => expect(history.location.href).toBe("/agenda?month=2027-01"));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByRole("heading", { name: "January 2027" })).toBeDefined();
});

test("opening from the widget keeps the selected month and Back after Close reopens the dialog", async () => {
  const history = renderAppAt("/agenda?month=2027-01");
  await userEvent.click(await screen.findByRole("button", { name: "Coffee, All day" }));
  const dialog = await screen.findByRole("dialog", { name: "Coffee" });
  expect(history.location.href).toBe(`/agenda/events/${coffee.event_id}`);
  expect(screen.getByText("January 2027", { selector: "h3" })).toBeDefined();

  await userEvent.click(within(dialog).getByRole("button", { name: /Close/ }));
  await waitFor(() => expect(history.location.href).toBe("/agenda?month=2027-01"));
  await act(async () => history.back());
  expect(await screen.findByRole("dialog", { name: "Coffee" })).toBeDefined();
  expect(screen.getByText("January 2027", { selector: "h3" })).toBeDefined();
});

test("a grid event opens by keyboard and Back and Forward preserve its month and occurrence", async () => {
  const recurring = { ...coffee, occurrence_start: "2026-11-28" };
  serveEvents([recurring]);
  const starts: (string | null)[] = [];
  api.use(
    http.get("/api/calendar/events/:id", ({ request }) => {
      starts.push(new URL(request.url).searchParams.get("occurrence_start"));
      return HttpResponse.json(aCalendarEvent(recurring));
    }),
  );
  const history = renderAppAt("/agenda?month=2026-11");
  const table = await screen.findByRole("table", { name: "November 2026" });
  const trigger = await within(table).findByRole("button", { name: "Coffee" });
  act(() => trigger.focus());
  await userEvent.keyboard("{Enter}");
  await screen.findByRole("dialog", { name: "Coffee" });
  expect(history.location.href).toBe(
    `/agenda/events/${coffee.event_id}?occurrence_start=2026-11-28`,
  );
  expect(starts).toEqual(["2026-11-28"]);

  await act(async () => history.back());
  await waitFor(() => expect(history.location.href).toBe("/agenda?month=2026-11"));
  await waitFor(() => expect(document.activeElement === trigger).toBe(true));
  expect(screen.queryByRole("dialog")).toBeNull();

  await act(async () => history.forward());
  expect(await screen.findByRole("dialog", { name: "Coffee" })).toBeDefined();
  expect(screen.getByText("November 2026", { selector: "h3" })).toBeDefined();
});

test("a sidebar event preserves the open module and a module navigation dismisses the overlay", async () => {
  const history = renderAppAt("/finance?q=coffee");
  const back = await screen.findByRole("link", { name: "Back to Tasks & Notes" });
  await userEvent.click(await screen.findByRole("button", { name: "Coffee, All day" }));
  await screen.findByRole("dialog", { name: "Coffee" });
  expect(screen.getByText("Finance", { selector: "h2" })).toBeDefined();

  fireEvent.click(back);
  await waitFor(() => expect(history.location.href).toBe("/?q=coffee"));
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("opening a mobile widget event keeps the Widgets tab selected", async () => {
  setViewportWidth(390);
  const history = renderAppAt("/");
  await userEvent.click(await screen.findByRole("tab", { name: "Widgets" }));
  await userEvent.click(await screen.findByRole("button", { name: "Coffee, All day" }));
  const dialog = await screen.findByRole("dialog", { name: "Coffee" });
  expect(history.location.href).toBe(`/agenda/events/${coffee.event_id}`);

  await userEvent.click(within(dialog).getByRole("button", { name: /Close/ }));
  const tab = await screen.findByRole("tab", { name: "Widgets" });
  expect(tab.getAttribute("aria-selected")).toBe("true");
  expect(history.location.href).toBe("/");
});

test("the read-only dialog shows the Google link and preserves plain-text event details", async () => {
  const description = "Bring <b>notes</b>.\nUse the side door.";
  const html_link = "https://calendar.google.com/calendar/event?eid=coffee";
  serveDetail(
    aCalendarEvent({
      ...coffee,
      can_edit: false,
      can_delete: false,
      description,
      location: "Room 12",
      html_link,
      period: {
        all_day: false,
        start: new Date(2026, 10, 30, 15, 30).toISOString(),
        end: new Date(2026, 10, 30, 16, 45).toISOString(),
        time_zone: "UTC",
      },
    }),
  );
  renderAppAt(`/agenda/events/${coffee.event_id}`);
  const dialog = within(await screen.findByRole("dialog", { name: "Coffee" }));
  expect(dialog.getByText("Nov 30, 2026 · 15:30–16:45")).toBeDefined();
  expect(await dialog.findByText("Personal")).toBeDefined();
  expect(dialog.getByText("Room 12")).toBeDefined();
  expect(dialog.getByText("Bring <b>notes</b>. Use the side door.").textContent).toBe(description);
  expect(dialog.queryByRole("button", { name: "Edit" })).toBeNull();
  expect(dialog.queryByRole("button", { name: "Delete" })).toBeNull();

  const link = dialog.getByRole("link", { name: "Open in Google Calendar" });
  expect(link.getAttribute("href")).toBe(html_link);
  expect(link.getAttribute("target")).toBe("_blank");
  expect(link.getAttribute("rel")).toBe("noreferrer");
});

test("an insecure Google Calendar link is omitted", async () => {
  serveDetail(
    aCalendarEvent({ ...coffee, html_link: "http://calendar.google.com/calendar/event" }),
  );
  renderAppAt(`/agenda/events/${coffee.event_id}`);
  const dialog = within(await screen.findByRole("dialog", { name: "Coffee" }));
  expect(dialog.queryByRole("link", { name: "Open in Google Calendar" })).toBeNull();
});

test("an unavailable event shows a toast and restores the page without a dead history entry", async () => {
  api.use(http.get("/api/calendar/events/:id", () => problem(404, "Event not found.")));
  const history = renderAppAt("/agenda?month=2027-01");
  await userEvent.click(await screen.findByRole("button", { name: "Coffee, All day" }));
  expect(await screen.findByText("This event is no longer available.")).toBeDefined();
  expect(history.location.href).toBe("/agenda?month=2027-01");
  expect(screen.queryByRole("dialog")).toBeNull();

  await act(async () => history.back());
  await act(async () => history.forward());
  expect(history.location.href).toBe("/agenda?month=2027-01");
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("selecting an overflow event replaces the day dialog and restores focus to the overflow button", async () => {
  const rows = ["Breakfast", "Coffee", "Dentist", "Dinner"].map((title, index) =>
    anOccurrence({
      ...coffee,
      title,
      event_id: `0193b3a0-0000-7000-8000-00000000002${index}`,
    }),
  );
  serveEvents(rows);
  serveDetail(aCalendarEvent(rows[3]));
  renderAppAt("/agenda?month=2026-11");
  const table = await screen.findByRole("table", { name: "November 2026" });
  const more = await within(table).findByRole("button", { name: "+1 more" });
  await userEvent.click(more);
  const day = await screen.findByRole("dialog", { name: "Monday, November 30, 2026" });
  await userEvent.click(within(day).getByRole("button", { name: "Dinner" }));

  const dialog = await screen.findByRole("dialog", { name: "Dinner" });
  expect(dialog.contains(document.activeElement)).toBe(true);
  await userEvent.keyboard("{Escape}");
  await waitFor(() => expect(document.activeElement === more).toBe(true));
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("reloading a widget event link opens the event in its Agenda month", async () => {
  const history = createMemoryHistory({ initialEntries: ["/?q=coffee"] });
  const first = render(<App history={history} />);
  await userEvent.click(await screen.findByRole("button", { name: "Coffee, All day" }));
  await screen.findByRole("dialog", { name: "Coffee" });
  first.unmount();

  render(<App history={history} />);
  const dialog = await screen.findByRole("dialog", { name: "Coffee" });
  expect(screen.getByText("November 2026", { selector: "h3" })).toBeDefined();
  expect(history.location.href).toBe(`/agenda/events/${coffee.event_id}`);

  await userEvent.click(within(dialog).getByRole("button", { name: /Close/ }));
  await waitFor(() => expect(history.location.href).toBe("/agenda?month=2026-11"));
  const month = await screen.findByRole("heading", { name: "November 2026" });
  await waitFor(() => expect(document.activeElement === month).toBe(true));
});

test("a missing direct occurrence closes to the month of its original start", async () => {
  api.use(http.get("/api/calendar/events/:id", () => problem(404, "Event not found.")));
  const history = renderAppAt(`/agenda/events/${coffee.event_id}?occurrence_start=2027-01-02`);

  expect(await screen.findByText("This event is no longer available.")).toBeDefined();
  expect(history.location.href).toBe("/agenda?month=2027-01");
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("a pending Notes Timeline update keeps an open event at its canonical URL", async () => {
  const { promise, resolve } = Promise.withResolvers<void>();
  const diary = aNotebook("1", "Diary");
  api.use(
    http.get("/api/notebooks", () => HttpResponse.json([diary])),
    http.get("/api/notes", async () => {
      await promise;
      return HttpResponse.json([aNote("1", "2026-11-30", "Latest note")]);
    }),
  );
  const history = renderAppAt("/?anchor=2026-11-30");
  await userEvent.click(await screen.findByRole("button", { name: "Coffee, All day" }));
  const dialog = await screen.findByRole("dialog", { name: "Coffee" });

  resolve();
  expect(await screen.findByText("Latest note")).toBeDefined();
  expect(history.location.href).toBe(`/agenda/events/${coffee.event_id}`);
  await userEvent.click(within(dialog).getByRole("button", { name: /Close/ }));
  await waitFor(() => expect(history.location.href).toBe("/"));
});
