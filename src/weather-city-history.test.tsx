import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import type {
  CorrectWeatherCityData,
  CorrectWeatherCityResponse,
  ListWeatherStaysResponse,
  SearchWeatherCitiesResponse,
  ValidationProblem,
  WeatherCity,
  WeatherStay,
} from "./api/generated";
import { api, aWeatherCity, aWeatherDay, device } from "../test/api";
import { renderAppAt } from "../test/render";

const curitiba = aWeatherCity("1", "Curitiba", { region: "Paraná" });
const joinville = aWeatherCity("2", "Joinville");
const lisbon = aWeatherCity("3", "Lisbon", { region: "Lisbon", country_code: "PT" });

// Mon, Nov 30, 2026, 15:40 in São Paulo.
const NOW = new Date("2026-11-30T18:40:00Z");

let stays: WeatherStay[];
let corrections: CorrectWeatherCityData["body"][];
let dayCity: WeatherCity;

function overlapping(from: string | null) {
  return stays.filter(
    (stay) => from === null || stay.end === null || Date.parse(stay.end) > Date.parse(from),
  );
}

beforeEach(() => {
  setSystemTime(NOW);
  stays = [
    { city: curitiba, start: "2026-10-01T03:00:00Z", end: "2026-10-28T12:00:00Z" },
    { city: joinville, start: "2026-10-28T12:00:00Z", end: "2026-11-03T12:00:00Z" },
    { city: curitiba, start: "2026-11-03T12:00:00Z", end: null },
  ];
  corrections = [];
  dayCity = curitiba;
  api.use(
    http.get("/api/devices/current", () => HttpResponse.json(device)),
    http.get("/api/weather/stays", ({ request }) =>
      HttpResponse.json(
        overlapping(
          new URL(request.url).searchParams.get("from"),
        ) satisfies ListWeatherStaysResponse,
      ),
    ),
    http.get("/api/weather/days/today", () =>
      HttpResponse.json(
        aWeatherDay({
          start: "2026-11-30T03:00:00Z",
          timeZone: "America/Sao_Paulo",
          currentHour: 15,
          city: dayCity,
        }),
      ),
    ),
    http.get("/api/weather/cities", () =>
      HttpResponse.json([lisbon] satisfies SearchWeatherCitiesResponse),
    ),
    http.post("/api/weather/city-corrections", async ({ request }) => {
      const body = (await request.json()) as CorrectWeatherCityData["body"];
      corrections.push(body);
      const city = [curitiba, joinville, lisbon].find(({ id }) => id === body.city_id)!;
      stays = [
        { city: curitiba, start: "2026-10-01T03:00:00Z", end: body.start },
        { city, start: body.start, end: null },
      ];
      dayCity = city;
      return HttpResponse.json([stays[1]!] satisfies CorrectWeatherCityResponse);
    }),
  );
});

afterEach(() => setSystemTime());

async function history() {
  const panel = within(await screen.findByRole("region", { name: "Weather settings" }));
  return within(await panel.findByRole("region", { name: "City history" }));
}

function cell(section: Awaited<ReturnType<typeof history>>, hour: string) {
  return section.getByRole("button", { name: new RegExp(`^${hour}, `) });
}

test("the arrows move between months, up to the current month", async () => {
  renderAppAt("/weather/settings");
  const section = await history();

  const month = await section.findByRole("status", { name: "Month" });
  expect(month.textContent).toBe("November 2026");
  const next = section.getByRole("button", { name: "Next month" });
  expect(next).toHaveProperty("disabled", true);

  await userEvent.click(section.getByRole("button", { name: "Previous month" }));
  expect(month.textContent).toBe("October 2026");
  expect(cell(section, "Sat, Oct 31, 23:00")).toBeDefined();

  await userEvent.click(next);
  expect(month.textContent).toBe("November 2026");
});

test("the arrows stop at January 2017, whose first hour is selectable", async () => {
  setSystemTime(new Date("2017-03-15T12:00:00Z"));
  renderAppAt("/weather/settings");
  const section = await history();

  const month = await section.findByRole("status", { name: "Month" });
  expect(month.textContent).toBe("March 2017");
  const previous = section.getByRole("button", { name: "Previous month" });
  await userEvent.click(previous);
  await userEvent.click(previous);

  expect(month.textContent).toBe("January 2017");
  expect(previous).toHaveProperty("disabled", true);
  expect(cell(section, "Sun, Jan 1, 00:00")).toHaveProperty("disabled", false);
});

test("the grid shows each hour's city, newest day first", async () => {
  renderAppAt("/weather/settings");
  const section = await history();

  await section.findByRole("status", { name: "Month" });
  expect(cell(section, "Mon, Nov 30, 15:00").getAttribute("aria-label")).toContain("Curitiba");
  expect(cell(section, "Mon, Nov 2, 08:00").getAttribute("aria-label")).toContain("Joinville");
  const cells = section.getAllByRole("button", { name: /, (Curitiba|Joinville)$/ });
  expect(cells[0]!.getAttribute("aria-label")).toStartWith("Mon, Nov 30, 00:00");
  expect(cells.at(-1)!.getAttribute("aria-label")).toStartWith("Sun, Nov 1, 23:00");
  expect(
    within(section.getByRole("list", { name: "Cities this month" }))
      .getAllByRole("listitem")
      .map((item) => item.textContent),
  ).toEqual(["Joinville, Santa Catarina", "Curitiba, Paraná"]);
});

test("future hours are disabled and the current hour is selectable", async () => {
  renderAppAt("/weather/settings");
  const section = await history();

  await section.findByRole("status", { name: "Month" });
  expect(cell(section, "Mon, Nov 30, 16:00")).toHaveProperty("disabled", true);
  const current = cell(section, "Mon, Nov 30, 15:00");
  expect(current).toHaveProperty("disabled", false);

  await userEvent.click(current);
  await userEvent.click(current);
  await userEvent.click(
    section.getByRole("button", { name: "Correct to Joinville, Santa Catarina" }),
  );

  await waitFor(() => expect(corrections).toHaveLength(1));
  expect(corrections[0]).toEqual({
    city_id: joinville.id,
    start: "2026-11-30T18:00:00.000Z",
    end: "2026-11-30T19:00:00.000Z",
  });
});

test("a selection across months sends the UTC range from its first to its last hour", async () => {
  renderAppAt("/weather/settings");
  const section = await history();

  await section.findByRole("status", { name: "Month" });
  await userEvent.click(cell(section, "Mon, Nov 2, 10:00"));
  await userEvent.click(section.getByRole("button", { name: "Previous month" }));
  await userEvent.click(cell(section, "Wed, Oct 28, 22:00"));

  const correction = within(section.getByRole("group", { name: "Correction" }));
  expect(correction.getByLabelText("Selected hours").textContent).toContain("(109 h)");
  await userEvent.type(
    correction.getByRole("searchbox", { name: "Search the city of the selected hours" }),
    "Lis",
  );
  await userEvent.click(
    await correction.findByRole("button", { name: "Lisbon, Lisbon, Portugal" }),
  );

  await waitFor(() => expect(corrections).toHaveLength(1));
  expect(corrections[0]).toEqual({
    city_id: lisbon.id,
    start: "2026-10-29T01:00:00.000Z",
    end: "2026-11-02T14:00:00.000Z",
  });
});

function rejectWith(status: 400 | 422, detail: string) {
  api.use(
    http.post("/api/weather/city-corrections", () =>
      HttpResponse.json(
        {
          type: "about:blank",
          title: "Error",
          status,
          detail: "The correction cannot be applied.",
          errors: [{ pointer: "#/end", detail }],
        } satisfies ValidationProblem,
        { status, headers: { "content-type": "application/problem+json" } },
      ),
    ),
  );
}

for (const [status, detail] of [
  [400, "end must be a full hour."],
  [422, "end is after the end of the current hour."],
] as const) {
  test(`a ${status} shows next to the selection and keeps it`, async () => {
    rejectWith(status, detail);
    renderAppAt("/weather/settings");
    const section = await history();

    await section.findByRole("status", { name: "Month" });
    await userEvent.click(cell(section, "Mon, Nov 30, 10:00"));
    await userEvent.click(cell(section, "Mon, Nov 30, 12:00"));
    await userEvent.click(
      section.getByRole("button", { name: "Correct to Joinville, Santa Catarina" }),
    );

    const correction = within(section.getByRole("group", { name: "Correction" }));
    const alert = await correction.findByRole("alert");
    expect(alert.textContent).toContain("The correction cannot be applied.");
    expect(alert.textContent).toContain(detail);
    expect(correction.getByLabelText("Selected hours").textContent).toContain("(3 h)");
    expect(cell(section, "Mon, Nov 30, 11:00").getAttribute("aria-pressed")).toBe("true");
  });
}

test("after a correction, the grid, the widget and the details page show the new city", async () => {
  const appHistory = renderAppAt("/weather/settings");
  const section = await history();
  const left = within(await screen.findByRole("complementary", { name: "Left sidebar" }));
  expect(await left.findByText(/Curitiba/)).toBeDefined();

  await section.findByRole("status", { name: "Month" });
  await userEvent.click(cell(section, "Mon, Nov 30, 15:00"));
  await userEvent.click(cell(section, "Mon, Nov 30, 15:00"));
  await userEvent.click(
    section.getByRole("button", { name: "Correct to Joinville, Santa Catarina" }),
  );

  await waitFor(() =>
    expect(cell(section, "Mon, Nov 30, 15:00").getAttribute("aria-label")).toEndWith("Joinville"),
  );
  expect(await left.findByText(/Joinville/)).toBeDefined();
  expect(section.queryByRole("group", { name: "Correction" })).toBeNull();

  appHistory.push("/weather");
  const page = within(await screen.findByRole("region", { name: "Weather" }));
  expect(await page.findAllByText(/Joinville/)).not.toHaveLength(0);
});
