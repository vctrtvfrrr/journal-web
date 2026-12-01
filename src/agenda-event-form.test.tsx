import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import {
  aCalendar,
  aCalendarConnection,
  aCalendarEvent,
  anOccurrence,
  api,
  device,
  problem,
} from "../test/api";
import { renderAppAt } from "../test/render";
import type { CalendarEventInput, CalendarOccurrenceList } from "./api/generated";
import { zUuidv7 } from "./api/generated/zod.gen";

const primary = aCalendar();
const work = aCalendar({
  id: "0193b3a0-0000-7000-8000-000000000031",
  name: "Work",
  primary: false,
});
const readOnly = aCalendar({
  id: "0193b3a0-0000-7000-8000-000000000032",
  name: "Holidays",
  writable: false,
  primary: false,
});

beforeEach(() => {
  setSystemTime(new Date(2026, 10, 30, 13, 20));
  const connection = aCalendarConnection({ status: "connected", has_local_snapshot: true });
  api.use(
    http.get("/api/devices/current", () => HttpResponse.json(device)),
    http.get("/api/calendar/connection", () => HttpResponse.json(connection)),
    http.post("/api/calendar/sync", () => HttpResponse.json(connection)),
    http.get("/api/calendars", () => HttpResponse.json([work, readOnly, primary])),
  );
});

afterEach(() => setSystemTime());

async function newEvent() {
  const button = await screen.findByRole("button", { name: "New event" });
  await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));
  await userEvent.click(button);
  return within(await screen.findByRole("dialog", { name: "New event" }));
}

function fieldValue(form: ReturnType<typeof within>, name: string) {
  return (form.getByLabelText(name) as HTMLInputElement).value;
}

test("New event suggests the next full hour in the primary calendar and lists writable calendars", async () => {
  renderAppAt("/agenda");

  const form = await newEvent();
  expect(fieldValue(form, "Start date")).toBe("2026-11-30");
  expect(fieldValue(form, "Start time")).toBe("14:00");
  expect(fieldValue(form, "End date")).toBe("2026-11-30");
  expect(fieldValue(form, "End time")).toBe("15:00");
  expect(fieldValue(form, "Calendar")).toBe(primary.id);
  expect(form.getAllByRole("option").map((option) => option.textContent)).toEqual([
    "Work",
    "Personal",
  ]);
  await userEvent.click(form.getByRole("button", { name: "Save" }));
  expect(await form.findByText("Enter a title.", { exact: false })).toBeDefined();
});

test("New event leaves time empty and required when no full hour remains today", async () => {
  setSystemTime(new Date(2026, 10, 30, 23, 20));
  let requests = 0;
  api.use(
    http.post("/api/calendar/events", () => {
      requests++;
      return HttpResponse.error();
    }),
  );
  renderAppAt("/agenda");

  const form = await newEvent();
  expect(fieldValue(form, "Start time")).toBe("");
  expect(fieldValue(form, "End time")).toBe("");
  fireEvent.change(form.getByLabelText("Title"), { target: { value: "Late call" } });
  await userEvent.click(form.getByRole("button", { name: "Save" }));
  expect(await form.findByText("Start time is required.", { exact: false })).toBeDefined();
  expect(form.getByLabelText("Start time").getAttribute("aria-invalid")).toBe("true");
  expect(requests).toBe(0);
});

test.each([
  ["2026-03-08", "02:30", "This time doesn't exist in America/New_York on that day."],
  [
    "2026-11-01",
    "01:30",
    "This time happens twice in America/New_York on that day. Pick another time.",
  ],
])(
  "an unavailable local time on %s is a field error and sends no request",
  async (date, time, message) => {
    const originalZone = process.env.TZ;
    process.env.TZ = "America/New_York";
    try {
      let requests = 0;
      api.use(
        http.post("/api/calendar/events", () => {
          requests++;
          return HttpResponse.error();
        }),
      );
      renderAppAt("/agenda");

      const form = await newEvent();
      fireEvent.change(form.getByLabelText("Title"), { target: { value: "Early call" } });
      fireEvent.change(form.getByLabelText("Start date"), { target: { value: date } });
      fireEvent.change(form.getByLabelText("Start time"), { target: { value: time } });
      fireEvent.change(form.getByLabelText("End date"), { target: { value: date } });
      fireEvent.change(form.getByLabelText("End time"), { target: { value: "04:00" } });
      await userEvent.click(form.getByRole("button", { name: "Save" }));

      expect(await form.findByText(message, { exact: false })).toBeDefined();
      expect(form.getByLabelText("Start time").getAttribute("aria-invalid")).toBe("true");
      expect(requests).toBe(0);
    } finally {
      if (originalZone === undefined) delete process.env.TZ;
      else process.env.TZ = originalZone;
    }
  },
);

test("a grid day suggests 9 AM and a new all-day Event appears in the grade and opens", async () => {
  const requests: CalendarEventInput[] = [];
  let created: ReturnType<typeof aCalendarEvent> | undefined;
  api.use(
    http.post("/api/calendar/events", async ({ request }) => {
      const body = (await request.json()) as CalendarEventInput;
      requests.push(body);
      created = aCalendarEvent({
        title: body.title,
        calendar_id: body.calendar_id,
        period: body.period,
      });
      return HttpResponse.json(created, { status: 201 });
    }),
    http.get("/api/calendar/events/:id", () => HttpResponse.json(created)),
    http.get("/api/calendar/occurrences", () =>
      HttpResponse.json({
        incomplete: false,
        occurrences: created ? [anOccurrence(created)] : [],
      } satisfies CalendarOccurrenceList),
    ),
  );
  const history = renderAppAt("/agenda?month=2026-12");
  const day = await screen.findByRole("button", {
    name: "Create event on Thursday, December 3, 2026",
  });
  await userEvent.click(day);
  const form = within(await screen.findByRole("dialog", { name: "New event" }));
  expect(fieldValue(form, "Start date")).toBe("2026-12-03");
  expect(fieldValue(form, "Start time")).toBe("09:00");
  expect(fieldValue(form, "End date")).toBe("2026-12-03");
  expect(fieldValue(form, "End time")).toBe("10:00");
  await userEvent.selectOptions(form.getByLabelText("Calendar"), work.id);
  fireEvent.change(form.getByLabelText("Title"), { target: { value: "Planning day" } });
  await userEvent.click(form.getByRole("checkbox", { name: "All day" }));
  expect(form.queryByLabelText("End time")).toBeNull();
  await userEvent.click(form.getByRole("button", { name: "Save" }));

  const detail = await screen.findByRole("dialog", { name: "Planning day" });
  expect(history.location.href).toBe(`/agenda/events/${created?.event_id}`);
  expect(requests).toEqual([
    expect.objectContaining({
      calendar_id: work.id,
      title: "Planning day",
      period: { all_day: true, start: "2026-12-03", end: "2026-12-04" },
    }),
  ]);
  await userEvent.click(within(detail).getByRole("button", { name: /Close/ }));
  expect(
    await within(screen.getByRole("cell", { name: "Thursday, December 3, 2026" })).findByRole(
      "button",
      { name: "Planning day" },
    ),
  ).toBeDefined();
  expect(
    within(screen.getByRole("cell", { name: "Friday, December 4, 2026" })).queryByRole("button", {
      name: "Planning day",
    }),
  ).toBeNull();
});

test("only read-only calendars disable both creation entry points", async () => {
  api.use(http.get("/api/calendars", () => HttpResponse.json([readOnly])));
  renderAppAt("/agenda");

  const button = await screen.findByRole("button", { name: "New event" });
  expect(await screen.findByText("No calendar allows new events.")).toBeDefined();
  expect((button as HTMLButtonElement).disabled).toBe(true);
  expect(screen.queryByRole("button", { name: /Create event on/ })).toBeNull();
});

test.each(["503", "network"])(
  "retrying a %s failure keeps its UUIDv7 and a new Event gets a new key",
  async (failure) => {
    const requests: CalendarEventInput[] = [];
    const detail = "Google Calendar is unavailable. The change may have been applied.";
    const event = aCalendarEvent({ title: "Team call" });
    api.use(
      http.post("/api/calendar/events", async ({ request }) => {
        requests.push((await request.json()) as CalendarEventInput);
        if (requests.length === 1)
          return failure === "503" ? problem(503, detail) : HttpResponse.error();
        return HttpResponse.json(event, { status: requests.length === 2 ? 200 : 201 });
      }),
      http.get("/api/calendar/events/:id", () => HttpResponse.json(event)),
    );
    renderAppAt("/agenda");

    const first = await newEvent();
    fireEvent.change(first.getByLabelText("Title"), { target: { value: event.title } });
    await userEvent.click(first.getByRole("button", { name: "Save" }));
    const alert = await first.findByRole("alert");
    if (failure === "503") expect(alert.textContent).toContain(detail);
    expect(fieldValue(first, "Title")).toBe(event.title);
    expect(requests).toHaveLength(1);
    expect(zUuidv7.safeParse(requests[0].idempotency_key).success).toBe(true);

    await userEvent.click(first.getByRole("button", { name: "Save" }));
    const saved = await screen.findByRole("dialog", { name: event.title });
    expect(requests).toHaveLength(2);
    expect(requests[1]).toEqual(requests[0]);
    await userEvent.click(within(saved).getByRole("button", { name: /Close/ }));

    const second = await newEvent();
    fireEvent.change(second.getByLabelText("Title"), { target: { value: event.title } });
    await userEvent.click(second.getByRole("button", { name: "Save" }));
    await screen.findByRole("dialog", { name: event.title });
    expect(requests).toHaveLength(3);
    expect(requests[2].idempotency_key).not.toBe(requests[0].idempotency_key);
  },
);

test("creating today's Event from a distant month brings the Event into view", async () => {
  const event = aCalendarEvent({
    title: "Today's call",
    period: {
      all_day: false,
      start: new Date(2026, 10, 30, 14).toISOString(),
      end: new Date(2026, 10, 30, 15).toISOString(),
      time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    },
  });
  let created = false;
  api.use(
    http.post("/api/calendar/events", () => {
      created = true;
      return HttpResponse.json(event, { status: 201 });
    }),
    http.get("/api/calendar/events/:id", () => HttpResponse.json(event)),
    http.get("/api/calendar/occurrences", () =>
      HttpResponse.json({
        occurrences: created ? [anOccurrence(event)] : [],
        incomplete: false,
      } satisfies CalendarOccurrenceList),
    ),
  );
  renderAppAt("/agenda?month=2027-02");
  const form = await newEvent();
  fireEvent.change(form.getByLabelText("Title"), { target: { value: event.title } });
  await userEvent.click(form.getByRole("button", { name: "Save" }));
  const dialog = await screen.findByRole("dialog", { name: event.title });
  await userEvent.click(within(dialog).getByRole("button", { name: /Close/ }));

  const table = await screen.findByRole("table", { name: "November 2026" });
  expect(await within(table).findByRole("button", { name: "14:00 Today's call" })).toBeDefined();
});

test("an end time before the start is rejected beside End time", async () => {
  let requests = 0;
  api.use(
    http.post("/api/calendar/events", () => {
      requests++;
      return HttpResponse.error();
    }),
  );
  renderAppAt("/agenda");

  const form = await newEvent();
  fireEvent.change(form.getByLabelText("Title"), { target: { value: "Early call" } });
  fireEvent.change(form.getByLabelText("End time"), { target: { value: "13:00" } });
  await userEvent.click(form.getByRole("button", { name: "Save" }));

  expect(await form.findByText("End must be after start.", { exact: false })).toBeDefined();
  expect(form.getByLabelText("End time").getAttribute("aria-invalid")).toBe("true");
  expect(requests).toBe(0);
});

test("a double-click sends one request, and changing the failed draft uses a new key", async () => {
  const requests: CalendarEventInput[] = [];
  const respond = Promise.withResolvers<void>();
  const event = aCalendarEvent({ title: "Later call" });
  api.use(
    http.post("/api/calendar/events", async ({ request }) => {
      requests.push((await request.json()) as CalendarEventInput);
      if (requests.length === 1) {
        await respond.promise;
        return problem(503, "Google Calendar is unavailable.");
      }
      return HttpResponse.json(event, { status: 201 });
    }),
    http.get("/api/calendar/events/:id", () => HttpResponse.json(event)),
  );
  renderAppAt("/agenda");

  const form = await newEvent();
  fireEvent.change(form.getByLabelText("Title"), { target: { value: "Team call" } });
  await userEvent.dblClick(form.getByRole("button", { name: "Save" }));
  try {
    await waitFor(() => expect(requests).toHaveLength(1));
    expect((form.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
  } finally {
    respond.resolve();
  }
  await form.findByRole("alert");
  fireEvent.change(form.getByLabelText("Title"), { target: { value: event.title } });
  await userEvent.click(form.getByRole("button", { name: "Save" }));
  await screen.findByRole("dialog", { name: event.title });
  expect(requests).toHaveLength(2);
  expect(requests[1].idempotency_key).not.toBe(requests[0].idempotency_key);
});

test("switching a default timed Event that ends at midnight to all-day keeps it on one day", async () => {
  setSystemTime(new Date(2026, 10, 30, 22, 20));
  renderAppAt("/agenda");
  const form = await newEvent();
  expect(fieldValue(form, "Start time")).toBe("23:00");
  expect(fieldValue(form, "End date")).toBe("2026-12-01");
  expect(fieldValue(form, "End time")).toBe("00:00");

  const allDay = form.getByRole("checkbox", { name: "All day" });
  await userEvent.click(allDay);
  expect(fieldValue(form, "End date")).toBe("2026-11-30");
  await userEvent.click(allDay);
  expect(fieldValue(form, "End date")).toBe("2026-12-01");
  expect(fieldValue(form, "End time")).toBe("00:00");
});
