import { beforeEach, expect, test } from "bun:test";
import { fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import type { WeatherDay, WeatherHour, WeatherValues } from "../src/api/generated";
import { aWeatherCity, aWeatherDay, api, device } from "../test/api";
import { renderAppAt } from "../test/render";

const curitiba = aWeatherCity("1", "Curitiba");
const joinville = aWeatherCity("2", "Joinville");
const lisbon = aWeatherCity("3", "Lisbon", { time_zone: "Europe/Lisbon" });

const observed = (temperature_c = 20) =>
  ({ status: "observed", values: weatherValues({ temperature_c }) }) as const;
const forecast = (temperature_c = 20) =>
  ({
    status: "forecast",
    values: weatherValues({ temperature_c, precipitation_probability_pct: 40 }),
  }) as const;

type HourAt = (index: number) => Pick<WeatherHour, "city" | "status" | "values">;

function weatherValues(overrides: Partial<WeatherValues> = {}): WeatherValues {
  return {
    temperature_c: 20,
    apparent_temperature_c: 20,
    weather_code: 0,
    precipitation_mm: 0,
    precipitation_probability_pct: null,
    wind_speed_kmh: 10,
    relative_humidity_pct: 70,
    ...overrides,
  };
}

function saoPauloDay(date: string, hourAt: HourAt, currentHour: number | null = null) {
  return aWeatherDay({
    date,
    start: `${date}T03:00:00Z`,
    timeZone: "America/Sao_Paulo",
    currentHour,
    hour: (weatherHour, index) => ({ ...weatherHour, ...hourAt(index) }),
  });
}

function serveDays(days: Record<string, WeatherDay>, requested: string[] = []) {
  api.use(
    http.get("/api/weather/days/:date", ({ params }) => {
      const date = String(params.date);
      requested.push(date);
      return HttpResponse.json(days[date]);
    }),
  );
  return requested;
}

beforeEach(() => {
  api.use(http.get("/api/devices/current", () => HttpResponse.json(device)));
});

async function openPage() {
  renderAppAt("/weather");
  return within(await screen.findByRole("region", { name: "Weather" }));
}

const chart = async (page: ReturnType<typeof within>) =>
  within(await page.findByRole("tabpanel")).getByRole("img", { name: /^Hourly/ });
const slider = (page: ReturnType<typeof within>) => page.getByRole("slider", { name: "Hour" });
const reading = (page: ReturnType<typeof within>) =>
  page.getByRole("status", { name: "Selected hour" }).textContent;

test("is not a demo and opens on today", async () => {
  const requested = serveDays({
    today: saoPauloDay("2026-11-29", () => ({ city: curitiba, ...observed() }), 15),
  });

  const page = await openPage();

  expect(await page.findByText("Today, Sun, Nov 29")).toBeDefined();
  expect(page.queryByLabelText("Demo content")).toBeNull();
  expect(requested).toEqual(["today"]);
  expect(page.getByRole("button", { name: "Next day" }).hasAttribute("disabled")).toBe(true);
});

test("browsing by date loads the chosen day", async () => {
  const requested = serveDays({
    today: saoPauloDay("2026-11-29", () => ({ city: curitiba, ...observed() }), 15),
    "2026-11-28": saoPauloDay("2026-11-28", () => ({ city: curitiba, ...observed() })),
    "2026-11-29": saoPauloDay("2026-11-29", () => ({ city: curitiba, ...observed() }), 15),
    "2026-10-05": saoPauloDay("2026-10-05", () => ({ city: joinville, ...observed() })),
  });
  const page = await openPage();
  await page.findByText("Today, Sun, Nov 29");

  await userEvent.click(page.getByRole("button", { name: "Previous day" }));
  expect(await page.findByText("Sat, Nov 28")).toBeDefined();

  await userEvent.click(page.getByRole("button", { name: "Next day" }));
  expect(await page.findByText("Today, Sun, Nov 29")).toBeDefined();

  fireEvent.change(page.getByLabelText("Date"), { target: { value: "2026-10-05" } });
  expect(await page.findByText("Mon, Oct 5")).toBeDefined();
  expect(requested).toEqual(["today", "2026-11-28", "2026-11-29", "2026-10-05"]);
});

test("draws Observed Weather as a solid line and the Forecast as a dashed line", async () => {
  serveDays({
    today: saoPauloDay(
      "2026-11-29",
      (index) => ({ city: curitiba, ...(index < 15 ? observed(index) : forecast(index)) }),
      15,
    ),
  });
  const page = await openPage();

  const lines = (await chart(page)).querySelectorAll("[data-series]");
  expect([...lines].map((line) => line.getAttribute("data-series"))).toEqual([
    "observed",
    "forecast",
  ]);
  expect(lines[0]!.hasAttribute("stroke-dasharray")).toBe(false);
  expect(lines[1]!.hasAttribute("stroke-dasharray")).toBe(true);
  expect(page.getByText("Observed")).toBeDefined();
  expect(page.getByText("Forecast")).toBeDefined();
});

test("names the city of each Stay and marks each boundary with a dashed line", async () => {
  serveDays({
    today: saoPauloDay("2026-11-29", (index) => ({
      city: index < 10 ? curitiba : index < 15 ? joinville : curitiba,
      ...observed(),
    })),
  });
  const page = await openPage();

  const graph = await chart(page);
  expect([...graph.querySelectorAll("[data-stay]")].map((label) => label.textContent)).toEqual([
    "Curitiba",
    "Joinville",
    "Curitiba",
  ]);
  const boundaries = graph.querySelectorAll("[data-boundary]");
  expect(boundaries).toHaveLength(2);
  for (const boundary of boundaries) expect(boundary.hasAttribute("stroke-dasharray")).toBe(true);
});

test("pending hours and hours without a city draw no line", async () => {
  serveDays({
    today: saoPauloDay("2026-11-29", (index) =>
      index < 6
        ? { city: null, status: null, values: null }
        : index < 9
          ? { city: curitiba, status: "pending", values: null }
          : { city: curitiba, ...observed() },
    ),
  });
  const page = await openPage();

  const graph = await chart(page);
  expect(graph.querySelectorAll("[data-point]")).toHaveLength(15);
  expect([...graph.querySelectorAll("[data-stay]")].map((label) => label.textContent)).toEqual([
    "No city",
    "Curitiba",
  ]);

  fireEvent.change(slider(page), { target: { value: "7" } });
  expect(reading(page)).toContain("Updating…");
  fireEvent.change(slider(page), { target: { value: "2" } });
  expect(reading(page)).toContain("No city");
});

test("labels hours in a city in another time zone with its offset", async () => {
  serveDays({
    today: saoPauloDay("2026-11-29", (index) => ({
      city: index < 20 ? curitiba : lisbon,
      ...observed(),
    })),
  });
  const page = await openPage();
  await page.findByRole("tabpanel");

  fireEvent.change(slider(page), { target: { value: "19" } });
  expect(reading(page)).toContain("19:00 · Curitiba");
  fireEvent.change(slider(page), { target: { value: "20" } });
  expect(reading(page)).toMatch(/^23:00 GMT(\+0)? · Lisbon/);
});

test("shows all 25 hours of a day whose clocks fall back", async () => {
  const newYork = aWeatherCity("4", "New York", { time_zone: "America/New_York" });
  serveDays({
    today: aWeatherDay({
      date: "2026-11-01",
      start: "2026-11-01T04:00:00Z",
      timeZone: "America/New_York",
      hourCount: 25,
      currentHour: null,
      hour: (weatherHour) => ({ ...weatherHour, city: newYork, ...observed() }),
    }),
  });
  const page = await openPage();
  await page.findByRole("tabpanel");

  expect(slider(page).getAttribute("max")).toBe("24");
  fireEvent.change(slider(page), { target: { value: "1" } });
  expect(reading(page)).toContain("01:00 GMT-4");
  fireEvent.change(slider(page), { target: { value: "2" } });
  expect(reading(page)).toContain("01:00 GMT-5");
});

test("shows all 22 hours of a day of travel east", async () => {
  const newYork = aWeatherCity("4", "New York", { time_zone: "America/New_York" });
  serveDays({
    today: aWeatherDay({
      date: "2026-11-29",
      start: "2026-11-29T05:00:00Z",
      timeZone: "America/New_York",
      hourCount: 22,
      currentHour: null,
      hour: (weatherHour, index) => ({
        ...weatherHour,
        city: index < 5 ? newYork : joinville,
        ...observed(),
      }),
    }),
  });
  const page = await openPage();
  await page.findByRole("tabpanel");

  expect(slider(page).getAttribute("max")).toBe("21");
  fireEvent.change(slider(page), { target: { value: "21" } });
  expect(reading(page)).toContain("23:00 GMT-3 · Joinville");
});

test("shows a day before the first Stay in the time zone of the day", async () => {
  serveDays({
    today: saoPauloDay("2026-11-20", () => ({ city: null, status: null, values: null })),
  });
  const page = await openPage();
  await page.findByRole("tabpanel");

  fireEvent.change(slider(page), { target: { value: "0" } });
  expect(reading(page)).toMatch(/^00:00 · No city/);
  fireEvent.change(slider(page), { target: { value: "23" } });
  expect(reading(page)).toMatch(/^23:00 · No city/);
});

test("the hour slider reads city, hour, status and value for the selected metric", async () => {
  serveDays({
    today: saoPauloDay(
      "2026-11-29",
      (index) => ({
        city: curitiba,
        status: index < 15 ? "observed" : "forecast",
        values: weatherValues({
          temperature_c: index,
          precipitation_mm: 1.5,
          precipitation_probability_pct: index < 15 ? null : 40,
          wind_speed_kmh: 12,
          relative_humidity_pct: 80,
        }),
      }),
      14,
    ),
  });
  const page = await openPage();
  await page.findByRole("tabpanel");

  expect(reading(page)).toBe("14:00 · Curitiba · Observed14 °C");

  fireEvent.change(slider(page), { target: { value: "15" } });
  expect(slider(page).getAttribute("aria-valuetext")).toBe("15:00, Curitiba");
  expect(reading(page)).toBe("15:00 · Curitiba · Forecast15 °C");

  await userEvent.click(page.getByRole("tab", { name: "Rain" }));
  expect(reading(page)).toBe("15:00 · Curitiba · Forecast1.5 mm · 40%");
  await userEvent.click(page.getByRole("tab", { name: "Wind" }));
  expect(reading(page)).toBe("15:00 · Curitiba · Forecast12 km/h");
  await userEvent.click(page.getByRole("tab", { name: "Humidity" }));
  expect(reading(page)).toBe("15:00 · Curitiba · Forecast80%");
  expect((await chart(page)).getAttribute("aria-label")).toBe("Hourly humidity");
});

test("has no city changes list and no write actions", async () => {
  serveDays({ today: saoPauloDay("2026-11-29", () => ({ city: curitiba, ...observed() })) });
  const page = await openPage();
  await page.findByRole("tabpanel");

  expect(page.queryByText(/city changes/i)).toBeNull();
  expect(page.queryByRole("form")).toBeNull();
  expect(page.queryByRole("textbox")).toBeNull();
});
