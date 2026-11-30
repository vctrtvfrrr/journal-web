import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import type {
  ChangeWeatherCityData,
  ChangeWeatherCityResponse,
  ListWeatherStaysResponse,
  SearchWeatherCitiesResponse,
  WeatherStay,
} from "./api/generated";
import { api, aWeatherCity, device, problem } from "../test/api";
import { renderAppAt } from "../test/render";

const curitiba = aWeatherCity("1", "Curitiba", { region: "Paraná" });
const joinville = aWeatherCity("2", "Joinville");
const saoJoseSc = aWeatherCity("3", "São José");
const saoJoseRs = aWeatherCity("4", "São José", { region: "Rio Grande do Sul" });

const inCuritibaSinceMonday: WeatherStay = {
  city: curitiba,
  start: "2026-11-16T12:00:00Z",
  end: null,
};
const toJoinvilleAtFour: WeatherStay[] = [
  { ...inCuritibaSinceMonday, end: "2026-11-30T19:00:00Z" },
  { city: joinville, start: "2026-11-30T19:00:00Z", end: null },
];

let stays: WeatherStay[];
let changes: ChangeWeatherCityData["body"][];

beforeEach(() => {
  setSystemTime(new Date("2026-11-30T18:40:00Z"));
  stays = [];
  changes = [];
  api.use(
    http.get("/api/devices/current", () => HttpResponse.json(device)),
    http.get("/api/weather/stays", () =>
      HttpResponse.json(stays satisfies ListWeatherStaysResponse),
    ),
    http.get("/api/weather/cities", ({ request }) => {
      const q = new URL(request.url).searchParams.get("q") ?? "";
      const cities = [curitiba, joinville, saoJoseSc, saoJoseRs].filter((city) =>
        city.name.toLowerCase().startsWith(q.toLowerCase()),
      );
      return HttpResponse.json(cities satisfies SearchWeatherCitiesResponse);
    }),
    http.post("/api/weather/city-change", async ({ request }) => {
      const body = (await request.json()) as ChangeWeatherCityData["body"];
      changes.push(body);
      stays =
        body.city_id === curitiba.id
          ? [inCuritibaSinceMonday]
          : [
              { ...inCuritibaSinceMonday, end: "2026-11-30T19:00:00Z" },
              {
                city: body.city_id === joinville.id ? joinville : saoJoseRs,
                start: "2026-11-30T19:00:00Z",
                end: null,
              },
            ];
      return HttpResponse.json(stays satisfies ChangeWeatherCityResponse);
    }),
  );
});

afterEach(() => setSystemTime());

async function settingsPanel() {
  return within(await screen.findByRole("region", { name: "Weather settings" }));
}

test("the gear in the Weather widget header opens the settings panel", async () => {
  stays = [inCuritibaSinceMonday];
  const history = renderAppAt("/");

  const left = within(await screen.findByRole("complementary", { name: "Left sidebar" }));
  await userEvent.click(left.getByRole("link", { name: "Weather settings" }));

  await settingsPanel();
  expect(history.location.pathname).toBe("/weather/settings");
});

test("the gear on the Weather page opens the settings panel", async () => {
  stays = [inCuritibaSinceMonday];
  const history = renderAppAt("/weather");

  const page = within(await screen.findByRole("region", { name: "Weather" }));
  await userEvent.click(page.getByRole("link", { name: "Weather settings" }));

  await settingsPanel();
  expect(history.location.pathname).toBe("/weather/settings");
});

test("without a city, the widget only links to the settings panel", async () => {
  const history = renderAppAt("/");

  const left = within(await screen.findByRole("complementary", { name: "Left sidebar" }));
  const setUp = await left.findByRole("link", { name: "Set up Weather" });
  expect(left.queryByText(/°/)).toBeNull();

  await userEvent.click(setUp);
  await settingsPanel();
  expect(history.location.pathname).toBe("/weather/settings");
});

test("with a city, the widget does not ask to set up Weather", async () => {
  stays = [inCuritibaSinceMonday];
  renderAppAt("/");

  const left = within(await screen.findByRole("complementary", { name: "Left sidebar" }));
  expect(await left.findByRole("list", { name: "Weather by hour" })).toBeDefined();
  expect(left.queryByRole("link", { name: "Set up Weather" })).toBeNull();
});

test("the panel shows the current city and since when it applies", async () => {
  stays = [inCuritibaSinceMonday];
  renderAppAt("/weather/settings");

  const panel = await settingsPanel();
  const current = await panel.findByRole("status", { name: "Current city" });
  expect(current.textContent).toContain("Curitiba, Paraná, Brazil");
  expect(current.textContent).toContain("since Mon, Nov 16, 09:00");
});

test("without a city, the panel says the first city applies from the next hour", async () => {
  renderAppAt("/weather/settings");

  const panel = await settingsPanel();
  expect(await panel.findByText(/No city yet/)).toBeDefined();
});

test("search results show the city, region and country to tell namesakes apart", async () => {
  stays = [inCuritibaSinceMonday];
  renderAppAt("/weather/settings");

  const panel = await settingsPanel();
  await userEvent.type(panel.getByRole("searchbox", { name: "Search a city" }), "São");

  const results = within(await panel.findByRole("list", { name: "Cities" }));
  expect(results.getAllByRole("button").map((button) => button.textContent)).toEqual([
    "São José, Santa Catarina, Brazil",
    "São José, Rio Grande do Sul, Brazil",
  ]);
});

test("choosing a city schedules the change for the next hour", async () => {
  stays = [inCuritibaSinceMonday];
  renderAppAt("/weather/settings");

  const panel = await settingsPanel();
  await userEvent.type(panel.getByRole("searchbox", { name: "Search a city" }), "São");
  // Polling the whole panel for a named button scans the ~720 grid buttons on every check, which
  // starves the search debounce on slow runners. Wait for the results list instead.
  const results = within(await panel.findByRole("list", { name: "Cities" }));
  await userEvent.click(
    results.getByRole("button", { name: "São José, Rio Grande do Sul, Brazil" }),
  );

  expect(await panel.findByText(/Changes to São José, Rio Grande do Sul at 16:00/)).toBeDefined();
  expect(changes).toEqual([{ city_id: saoJoseRs.id }]);
  expect(panel.queryByRole("list", { name: "Cities" })).toBeNull();
});

test("cancelling a pending change chooses the current city again", async () => {
  stays = toJoinvilleAtFour;
  renderAppAt("/weather/settings");

  const panel = await settingsPanel();
  expect(await panel.findByText(/Changes to Joinville, Santa Catarina at 16:00/)).toBeDefined();
  await userEvent.click(panel.getByRole("button", { name: "Cancel the change to Joinville" }));

  await waitFor(() => expect(panel.queryByText(/Changes to/)).toBeNull());
  expect(changes).toEqual([{ city_id: curitiba.id }]);
});

test("the search says when the weather provider is unavailable", async () => {
  api.use(
    http.get("/api/weather/cities", () =>
      problem(503, "The API cannot reach the weather provider."),
    ),
  );
  renderAppAt("/weather/settings");

  const panel = await settingsPanel();
  await userEvent.type(panel.getByRole("searchbox", { name: "Search a city" }), "Join");

  expect((await panel.findByRole("alert")).textContent).toContain(
    "City search is unavailable right now. Try again in a few minutes.",
  );
});
