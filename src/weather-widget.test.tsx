import { afterEach, beforeEach, expect, test } from "bun:test";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import type { WeatherDay, WeatherStay } from "./api/generated";
import { aWeatherCity, aWeatherDay, api, device, joinville } from "../test/api";
import { renderAppAt } from "../test/render";
import { setViewportWidth } from "../test/viewport";

const curitiba = aWeatherCity("302", "Curitiba", { region: "Paraná" });
const newYork = aWeatherCity("303", "New York", {
  region: "New York",
  country_code: "US",
  time_zone: "America/New_York",
});

// Local midnight in São Paulo is 03:00 UTC, so hour index N is N:00 local time.
function joinvilleDay(currentHour = 15) {
  return aWeatherDay({
    start: "2026-11-30T03:00:00Z",
    timeZone: "America/Sao_Paulo",
    currentHour,
    city: joinville,
    hour: (weatherHour, index) => {
      if (index === currentHour)
        return {
          ...weatherHour,
          values: {
            ...weatherHour.values!,
            temperature_c: 24.4,
            apparent_temperature_c: 25.2,
            weather_code: 3,
            precipitation_probability_pct: 20,
          },
        };
      if (index === 10)
        return {
          ...weatherHour,
          city: curitiba,
          values: { ...weatherHour.values!, precipitation_mm: 1.2, weather_code: 61 },
        };
      if (index === 18)
        return {
          ...weatherHour,
          values: { ...weatherHour.values!, precipitation_probability_pct: 70 },
        };
      return weatherHour;
    },
  });
}

function serveToday(day: () => WeatherDay) {
  api.use(http.get("/api/weather/days/today", () => HttpResponse.json(day())));
}

function serveStays(stays: WeatherStay[]) {
  api.use(http.get("/api/weather/stays", () => HttpResponse.json(stays)));
}

beforeEach(() => {
  api.use(http.get("/api/devices/current", () => HttpResponse.json(device)));
  serveStays([{ city: joinville, start: "2026-11-01T03:00:00Z", end: null }]);
});

afterEach(() => {
  delete (HTMLLIElement.prototype as { offsetLeft?: number }).offsetLeft;
});

async function hourStrip() {
  return screen.findByRole("list", { name: "Weather by hour" });
}

async function weatherWidget() {
  return (await hourStrip()).parentElement!;
}

function hourItems(strip: HTMLElement) {
  return within(strip).getAllByRole("listitem");
}

test("the day summary and the widget show the same current hour", async () => {
  setViewportWidth(390);
  serveToday(() => joinvilleDay());
  renderAppAt("/");

  const summary = await screen.findByRole("button", {
    name: /^Today at a glance: 24 degrees Celsius, cloudy, 20 percent chance of rain/,
  });
  expect(summary.textContent).toContain("24°C · Cloudy · 20% rain");

  await userEvent.click(summary);
  const widget = within(await weatherWidget());
  expect(widget.getByText("Joinville · 15:00")).toBeDefined();
  expect(widget.getByText("24°C")).toBeDefined();
  expect(widget.getByText("Cloudy")).toBeDefined();
  expect(widget.getByText("Feels like 25°C")).toBeDefined();
  expect(widget.queryByLabelText("Demo content")).toBeNull();
});

test("the strip has every hour of an ordinary day and marks the current one", async () => {
  serveToday(() => ({ ...joinvilleDay(), current_hour: "2026-11-30T18:00:00Z" }));
  renderAppAt("/");

  const items = hourItems(await hourStrip());
  expect(items).toHaveLength(24);
  expect(within(items[0]).getByText("00:00")).toBeDefined();
  expect(within(items[23]).getByText("23:00")).toBeDefined();
  const current = items.filter((item) => item.getAttribute("aria-current") === "time");
  expect(current).toEqual([items[15]]);
  expect(within(items[15]).getByText("Now")).toBeDefined();
});

test("the strip has 25 hours on a day with a repeated hour, without offsets", async () => {
  serveToday(() =>
    aWeatherDay({
      date: "2026-11-01",
      start: "2026-11-01T04:00:00Z",
      timeZone: "America/New_York",
      hourCount: 25,
      currentHour: 3,
      city: newYork,
    }),
  );
  renderAppAt("/");

  const items = hourItems(await hourStrip());
  expect(items).toHaveLength(25);
  expect(within(items[1]).getByText("01:00")).toBeDefined();
  expect(within(items[2]).getByText("01:00")).toBeDefined();
  expect(within(items[24]).getByText("23:00")).toBeDefined();
  expect((await weatherWidget()).textContent).not.toContain("GMT");
});

test("the widget shows every hour of a day of travel west, without offsets", async () => {
  // Joinville until 10:00 UTC, then New York: the day runs to New York's midnight, 26 hours.
  serveToday(() =>
    aWeatherDay({
      date: "2026-11-29",
      start: "2026-11-29T03:00:00Z",
      timeZone: "America/Sao_Paulo",
      hourCount: 26,
      currentHour: 12,
      city: joinville,
      hour: (weatherHour, index) => (index < 7 ? weatherHour : { ...weatherHour, city: newYork }),
    }),
  );
  renderAppAt("/");

  const items = hourItems(await hourStrip());
  expect(items).toHaveLength(26);
  expect(within(items[6]).getByText("06:00")).toBeDefined();
  expect(within(items[7]).getByText("05:00")).toBeDefined();
  expect(within(items[25]).getByText("23:00")).toBeDefined();
  const widget = await weatherWidget();
  expect(within(widget).getByText("New York · 10:00")).toBeDefined();
  expect(widget.textContent).not.toContain("GMT");
});

test("past hours show rain in mm and the coming hours the chance of rain", async () => {
  serveToday(() => joinvilleDay());
  renderAppAt("/");

  const items = hourItems(await hourStrip());
  expect(within(items[10]).getByText("1.2 mm")).toBeDefined();
  expect(items[10].getAttribute("aria-label")).toContain("Curitiba");
  expect(within(items[15]).getByText("20%")).toBeDefined();
  expect(within(items[18]).getByText("70%")).toBeDefined();
});

test("a pending hour shows Updating… and an hour without a city shows No city", async () => {
  serveToday(() =>
    aWeatherDay({
      start: "2026-11-30T03:00:00Z",
      timeZone: "America/Sao_Paulo",
      currentHour: 15,
      city: joinville,
      hour: (weatherHour, index) => {
        if (index < 2) return { ...weatherHour, city: null, status: null, values: null };
        if (index === 15) return { ...weatherHour, status: "pending", values: null };
        return weatherHour;
      },
    }),
  );
  renderAppAt("/");

  const items = hourItems(await hourStrip());
  expect(within(items[0]).getByText("No city")).toBeDefined();
  expect(within(items[15]).getByText("Updating…")).toBeDefined();
  const widget = within(await weatherWidget());
  expect(widget.getByText("Joinville · 15:00")).toBeDefined();
  expect(widget.getAllByText("Updating…")).toHaveLength(2);
});

test("the current hour shows No city before the first city takes effect", async () => {
  serveStays([{ city: joinville, start: "2999-01-01T00:00:00Z", end: null }]);
  serveToday(() => aWeatherDay({ currentHour: 9 }));
  renderAppAt("/");

  const widget = within(await weatherWidget());
  expect(await widget.findByText("No city · 09:00")).toBeDefined();
});

test("the strip opens at the current hour and a background refresh keeps its scroll", async () => {
  const width = 60;
  Object.defineProperty(HTMLLIElement.prototype, "offsetLeft", {
    configurable: true,
    get(this: HTMLLIElement) {
      return Array.from(this.parentElement?.children ?? []).indexOf(this) * width;
    },
  });
  let currentHour = 15;
  serveToday(() => joinvilleDay(currentHour));
  renderAppAt("/");

  const strip = await hourStrip();
  expect(strip.scrollLeft).toBe(15 * width);

  strip.scrollLeft = 2 * width;
  currentHour = 16;
  window.dispatchEvent(new Event("visibilitychange"));

  await waitFor(() => expect(within(hourItems(strip)[16]).getByText("Now")).toBeDefined());
  expect(strip.scrollLeft).toBe(2 * width);
});
