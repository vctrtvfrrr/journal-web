import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { fireEvent, screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import {
  aCalendarConnection,
  aWeatherDay,
  anOccurrence,
  api,
  device,
  joinville,
} from "../test/api";
import { renderAppAt } from "../test/render";
import { setViewportWidth } from "../test/viewport";
import type { CalendarOccurrence, CalendarOccurrenceList } from "./api/generated";

beforeEach(() => {
  setViewportWidth(390);
  setSystemTime(new Date(2026, 10, 30, 13, 20));
  api.use(
    http.get("/api/devices/current", () => HttpResponse.json(device)),
    http.get("/api/weather/days/today", () => HttpResponse.json(aWeatherDay({ city: joinville }))),
  );
});

afterEach(() => setSystemTime());

function timedOccurrence(title: string, day: number, hour: number, minute = 0) {
  return anOccurrence({
    title,
    period: {
      all_day: false,
      start: new Date(2026, 10, day, hour, minute).toISOString(),
      end: new Date(2026, 10, day, hour + 1, minute).toISOString(),
      time_zone: "UTC",
    },
  });
}

function serveAgenda(occurrences: CalendarOccurrence[]) {
  api.use(
    http.get("/api/calendar/connection", () =>
      HttpResponse.json(aCalendarConnection({ status: "connected", has_local_snapshot: true })),
    ),
    http.get("/api/calendar/occurrences", ({ request }) => {
      const range = new URL(request.url).searchParams;
      if (
        range.get("from") !== "2026-11-30" ||
        range.get("to") !== "2026-12-02" ||
        range.get("time_zone") !== Intl.DateTimeFormat().resolvedOptions().timeZone
      ) {
        return HttpResponse.json({
          occurrences: [],
          incomplete: false,
        } satisfies CalendarOccurrenceList);
      }
      return HttpResponse.json({ occurrences, incomplete: false } satisfies CalendarOccurrenceList);
    }),
  );
}

test("shows the next timed event today while the Agenda widget is closed", async () => {
  serveAgenda([
    timedOccurrence("Coffee", 30, 10),
    timedOccurrence("Dental checkup", 30, 14, 30),
    timedOccurrence("Call", 30, 17),
    timedOccurrence("Quarter planning", 31, 9),
  ]);
  renderAppAt("/");

  const summary = await screen.findByRole("button", {
    name: "Today at a glance: 20 degrees Celsius, cloudy, 10 percent chance of rain, Dental checkup at 14:30",
  });
  expect(summary.textContent).toContain("20°C · Cloudy · 10% rain · 14:30 Dental checkup");
  expect(screen.queryByRole("button", { expanded: true, name: "Agenda" })).toBeNull();
});

test("shows tomorrow's first timed event after today's last event starts", async () => {
  serveAgenda([
    timedOccurrence("Dentist", 30, 14, 30),
    timedOccurrence("Quarter planning", 31, 9),
    timedOccurrence("Lunch", 31, 12),
  ]);
  renderAppAt("/");

  await screen.findByRole("button", { name: /Dentist at 14:30/ });
  setSystemTime(new Date(2026, 10, 30, 14, 30));
  fireEvent(window, new Event("visibilitychange"));

  const summary = await screen.findByRole("button", {
    name: /Quarter planning tomorrow at 09:00$/,
  });
  expect(summary.textContent).toContain("Tomorrow 09:00 Quarter planning");
});

test("shows only the weather after the Google connection is removed", async () => {
  serveAgenda([timedOccurrence("Dentist", 30, 14, 30)]);
  renderAppAt("/");

  await screen.findByRole("button", { name: /Dentist at 14:30/ });
  api.use(http.get("/api/calendar/connection", () => HttpResponse.json(aCalendarConnection())));
  fireEvent(window, new Event("visibilitychange"));

  const summary = await screen.findByRole("button", {
    name: "Today at a glance: 20 degrees Celsius, cloudy, 10 percent chance of rain",
  });
  expect(summary.textContent).toContain("20°C · Cloudy · 10% rain");
  expect(summary.textContent).not.toContain("Dentist");
});

test("skips an all-day event when choosing tomorrow's timed event", async () => {
  setSystemTime(new Date(2026, 10, 30, 9));
  serveAgenda([
    anOccurrence({
      title: "Birthday",
      period: { all_day: true, start: "2026-12-01", end: "2026-12-02" },
    }),
    timedOccurrence("Dentist", 31, 9),
  ]);
  renderAppAt("/");

  expect(await screen.findByRole("button", { name: /Dentist tomorrow at 09:00$/ })).toBeDefined();
});

test("shows only the weather without upcoming events or a demo badge", async () => {
  serveAgenda([]);
  renderAppAt("/");

  const summary = await screen.findByRole("button", {
    name: "Today at a glance: 20 degrees Celsius, cloudy, 10 percent chance of rain",
  });
  expect(within(summary).queryAllByLabelText("Demo content")).toHaveLength(0);
});
