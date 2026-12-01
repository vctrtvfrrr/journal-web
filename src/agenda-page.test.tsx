import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { aCalendar, aCalendarConnection, anOccurrence, api, device } from "../test/api";
import { renderAppAt } from "../test/render";
import type { CalendarOccurrenceList } from "./api/generated";

beforeEach(() => {
  setSystemTime(new Date(2026, 10, 30, 13, 20));
  api.use(http.get("/api/devices/current", () => HttpResponse.json(device)));
});

afterEach(() => setSystemTime());

async function agenda() {
  return within(await screen.findByRole("region", { name: "Agenda" }));
}

test("the month page starts on Sunday and reads all six visible weeks", async () => {
  const ranges: string[][] = [];
  api.use(
    http.get("/api/calendar/occurrences", ({ request }) => {
      const { searchParams } = new URL(request.url);
      ranges.push(["from", "to", "time_zone"].map((key) => searchParams.get(key) ?? ""));
      return HttpResponse.json({
        occurrences: [],
        incomplete: false,
      } satisfies CalendarOccurrenceList);
    }),
  );
  renderAppAt("/agenda?month=2026-11");

  const page = await agenda();
  expect(await page.findByRole("heading", { name: "November 2026" })).toBeDefined();
  const table = await page.findByRole("table", { name: "November 2026" });
  const [header, ...weeks] = within(table).getAllByRole("row");
  expect(within(header).getAllByRole("columnheader")[0].textContent).toBe("Sun");
  expect(weeks).toHaveLength(6);
  expect(within(weeks[0]).getAllByRole("cell")[0].textContent).toBe("1");
  expect(within(weeks[5]).getAllByRole("cell")[6].textContent).toBe("12");
  await waitFor(() =>
    expect(ranges).toContainEqual([
      "2026-11-01",
      "2026-12-13",
      Intl.DateTimeFormat().resolvedOptions().timeZone,
    ]),
  );
});

test("the month follows the URL, Next month, Back and Today", async () => {
  const history = renderAppAt("/agenda?month=2026-10");

  const page = await agenda();
  expect(await page.findByRole("heading", { name: "October 2026" })).toBeDefined();
  fireEvent.click(page.getByRole("button", { name: "Next month" }));
  expect(await page.findByRole("heading", { name: "November 2026" })).toBeDefined();
  expect(history.location.search).toBe("?month=2026-11");

  act(() => history.back());
  expect(await page.findByRole("heading", { name: "October 2026" })).toBeDefined();
  expect(history.location.search).toBe("?month=2026-10");

  fireEvent.click(page.getByRole("button", { name: "Previous month" }));
  expect(await page.findByRole("heading", { name: "September 2026" })).toBeDefined();
  expect(history.location.search).toBe("?month=2026-09");

  fireEvent.click(page.getByRole("button", { name: "Today" }));
  expect(await page.findByRole("heading", { name: "November 2026" })).toBeDefined();
  expect(history.location.search).toBe("?month=2026-11");
});

test.each(["2026-13", "2026-1", "bad", "0000-02", "9999-12"])(
  "an invalid or out-of-range month (%s) displays the current month",
  async (month) => {
    renderAppAt(`/agenda?month=${month}`);
    const page = await agenda();
    expect(await page.findByRole("heading", { name: "November 2026" })).toBeDefined();
  },
);

test("the revoked notice stays above the grid and events appear on every day they occupy", async () => {
  const timed = anOccurrence({
    title: "Overnight maintenance",
    period: {
      all_day: false,
      start: new Date(2026, 10, 29, 22).toISOString(),
      end: new Date(2026, 11, 1, 0).toISOString(),
      time_zone: "UTC",
    },
  });
  const allDay = anOccurrence({
    event_id: "0193b3a0-0000-7000-8000-000000000023",
    title: "Conference",
    period: { all_day: true, start: "2026-11-30", end: "2026-12-02" },
  });
  api.use(
    http.get("/api/calendar/connection", () =>
      HttpResponse.json(aCalendarConnection({ status: "revoked", has_local_snapshot: true })),
    ),
    http.get("/api/calendars", () => HttpResponse.json([aCalendar({ color: "#123abc" })])),
    http.get("/api/calendar/occurrences", () =>
      HttpResponse.json({
        occurrences: [timed, allDay],
        incomplete: true,
      } satisfies CalendarOccurrenceList),
    ),
  );
  renderAppAt("/agenda");

  const page = await agenda();
  const notice = await page.findByText(/Google Calendar access was revoked/);
  expect(await page.findByText(/Some recurring events couldn't be shown/)).toBeDefined();
  const table = page.getByRole("table", { name: "November 2026" });
  expect(notice.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  const grid = within(table);
  const sunday = within(grid.getByRole("cell", { name: "Sunday, November 29, 2026" }));
  const monday = within(grid.getByRole("cell", { name: "Monday, November 30, 2026" }));
  const tuesday = within(grid.getByRole("cell", { name: "Tuesday, December 1, 2026" }));
  const wednesday = within(grid.getByRole("cell", { name: "Wednesday, December 2, 2026" }));
  const overnight = await sunday.findByRole("button", { name: "22:00 Overnight maintenance" });
  await waitFor(() => expect(overnight.style.getPropertyValue("--calendar-color")).toBe("#123abc"));
  expect(monday.getAllByRole("button").map((button) => button.textContent)).toEqual([
    "Conference",
    "22:00 Overnight maintenance",
  ]);
  expect(tuesday.getByRole("button", { name: "Conference" })).toBeDefined();
  expect(tuesday.queryByRole("button", { name: /Overnight maintenance/ })).toBeNull();
  expect(wednesday.queryByRole("button")).toBeNull();
});

test("+2 more opens the complete day and Close returns focus to the day", async () => {
  const occurrences = ["Coffee", "Stand-up", "Planning", "Dentist", "Dinner"].map((title, index) =>
    anOccurrence({
      event_id: `0193b3a0-0000-7000-8000-00000000003${index}`,
      title,
      period: {
        all_day: false,
        start: new Date(2026, 10, 30, 9 + index).toISOString(),
        end: new Date(2026, 10, 30, 10 + index).toISOString(),
        time_zone: "UTC",
      },
    }),
  );
  api.use(
    http.get("/api/calendar/connection", () =>
      HttpResponse.json(aCalendarConnection({ status: "revoked", has_local_snapshot: true })),
    ),
    http.get("/api/calendar/occurrences", () =>
      HttpResponse.json({ occurrences, incomplete: false } satisfies CalendarOccurrenceList),
    ),
  );
  renderAppAt("/agenda");

  const page = await agenda();
  const grid = within(page.getByRole("table", { name: "November 2026" }));
  const day = within(grid.getByRole("cell", { name: "Monday, November 30, 2026" }));
  const more = await day.findByRole("button", { name: "+2 more" });
  expect(day.queryByRole("button", { name: /Dentist|Dinner/ })).toBeNull();
  fireEvent.click(more);
  const dialog = await screen.findByRole("dialog", { name: "Monday, November 30, 2026" });
  const list = within(dialog).getByRole("list");
  expect(
    within(list)
      .getAllByRole("listitem")
      .map((item) => item.textContent),
  ).toEqual(["09:00 Coffee", "10:00 Stand-up", "11:00 Planning", "12:00 Dentist", "13:00 Dinner"]);
  fireEvent.click(within(dialog).getByRole("button", { name: /Close/ }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(more));
});

test("a background refresh keeps the open day dialog when fewer events remain", async () => {
  const period = { all_day: true, start: "2026-11-30", end: "2026-12-01" } as const;
  const occurrences = ["Coffee", "Stand-up", "Planning", "Dentist"].map((title, index) =>
    anOccurrence({
      event_id: `0193b3a0-0000-7000-8000-00000000003${index}`,
      title,
      period,
    }),
  );
  let refreshed = false;
  api.use(
    http.get("/api/calendar/connection", () =>
      HttpResponse.json(
        aCalendarConnection({
          status: "connected",
          has_local_snapshot: true,
          sync_in_progress: !refreshed,
        }),
      ),
    ),
    http.post("/api/calendar/sync", () => HttpResponse.json(aCalendarConnection())),
    http.get("/api/calendar/occurrences", () =>
      HttpResponse.json({
        occurrences: refreshed ? [{ ...occurrences[0], title: "Updated coffee" }] : occurrences,
        incomplete: false,
      }),
    ),
  );
  renderAppAt("/agenda");

  const page = await agenda();
  const grid = within(page.getByRole("table", { name: "November 2026" }));
  const cell = grid.getByRole("cell", { name: "Monday, November 30, 2026" });
  fireEvent.click(await within(cell).findByRole("button", { name: "+1 more" }));
  const dialog = await screen.findByRole("dialog", { name: "Monday, November 30, 2026" });
  refreshed = true;
  expect(
    await within(dialog).findByRole("button", { name: "Updated coffee" }, { timeout: 4_000 }),
  ).toBeDefined();
  expect(dialog.isConnected).toBe(true);
  fireEvent.click(within(dialog).getByRole("button", { name: /Close/ }));
  await waitFor(() => expect(document.activeElement === cell).toBe(true));
  expect(within(cell).queryByRole("button", { name: /more/ }) === null).toBe(true);
});

test("changing months shows loading until the new range is available", async () => {
  const december = Promise.withResolvers<void>();
  const period = { all_day: true, start: "2026-12-01", end: "2026-12-02" } as const;
  api.use(
    http.get("/api/calendar/connection", () =>
      HttpResponse.json(aCalendarConnection({ status: "revoked", has_local_snapshot: true })),
    ),
    http.get("/api/calendar/occurrences", async ({ request }) => {
      const { searchParams } = new URL(request.url);
      if (searchParams.get("from") === "2026-11-29") {
        await december.promise;
        return HttpResponse.json({
          occurrences: [anOccurrence({ period, title: "Quarter planning" })],
          incomplete: false,
        } satisfies CalendarOccurrenceList);
      }
      return HttpResponse.json({
        occurrences: [anOccurrence({ period, title: "Planning draft" })],
        incomplete: true,
      } satisfies CalendarOccurrenceList);
    }),
  );
  renderAppAt("/agenda?month=2026-11");

  const page = await agenda();
  expect(await page.findByRole("button", { name: "Planning draft" })).toBeDefined();
  try {
    fireEvent.click(page.getByRole("button", { name: "Next month" }));
    expect(await page.findByRole("heading", { name: "December 2026" })).toBeDefined();
    expect(await page.findByText("Loading events...")).toBeDefined();
    expect(page.queryByRole("button", { name: "Planning draft" })).toBeNull();
    expect(page.queryByText(/Some recurring events couldn't be shown/)).toBeNull();
  } finally {
    december.resolve();
  }
  expect(await page.findByRole("button", { name: "Quarter planning" })).toBeDefined();
});
