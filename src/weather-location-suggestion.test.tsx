import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import type {
  ChangeWeatherCityData,
  ChangeWeatherCityResponse,
  ListWeatherStaysResponse,
  SearchWeatherCitiesResponse,
  WeatherCity,
  WeatherStay,
} from "./api/generated";
import { api, aWeatherCity, device } from "../test/api";
import { renderAppAt } from "../test/render";

const REVERSE_GEOCODER = "https://api.bigdatacloud.net/data/reverse-geocode-client";

const curitiba = aWeatherCity("1", "Curitiba", { region: "Paraná" });
const saoJoseSc = aWeatherCity("3", "São José", { latitude: -27.61, longitude: -48.63 });
const saoJoseRs = aWeatherCity("4", "São José", {
  region: "Rio Grande do Sul",
  latitude: -29.53,
  longitude: -51.1,
});
const nearSaoJoseRs = { latitude: -29.5, longitude: -51.0 };

const inCuritiba: WeatherStay = { city: curitiba, start: "2026-11-16T12:00:00Z", end: null };

let changes: ChangeWeatherCityData["body"][];
let geocoderRequests: URL[];
let searches: string[];

type Position = { latitude: number; longitude: number };
type PositionError = { code: 1 | 2 | 3; message: string };

function stubGeolocation(outcome: Position | PositionError) {
  const getCurrentPosition = (
    success: (position: { coords: Position }) => void,
    failure: (error: PositionError) => void,
  ) => {
    setTimeout(() => ("code" in outcome ? failure(outcome) : success({ coords: outcome })));
  };
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: { getCurrentPosition },
  });
}

function reverseGeocoderAnswers(city: string) {
  api.use(
    http.get(REVERSE_GEOCODER, ({ request }) => {
      geocoderRequests.push(new URL(request.url));
      return HttpResponse.json({
        latitude: nearSaoJoseRs.latitude,
        longitude: nearSaoJoseRs.longitude,
        countryCode: "BR",
        principalSubdivision: "Rio Grande do Sul",
        city,
        locality: city,
      });
    }),
  );
}

beforeEach(() => {
  setSystemTime(new Date("2026-11-30T18:40:00Z"));
  changes = [];
  geocoderRequests = [];
  searches = [];
  let stays: WeatherStay[] = [inCuritiba];
  api.use(
    http.get("/api/devices/current", () => HttpResponse.json(device)),
    http.get("/api/weather/stays", () =>
      HttpResponse.json(stays satisfies ListWeatherStaysResponse),
    ),
    http.get("/api/weather/cities", ({ request }) => {
      const q = new URL(request.url).searchParams.get("q") ?? "";
      searches.push(q);
      const cities: WeatherCity[] = [curitiba, saoJoseSc, saoJoseRs].filter(
        (city) => city.name === q,
      );
      return HttpResponse.json(cities satisfies SearchWeatherCitiesResponse);
    }),
    http.post("/api/weather/city-change", async ({ request }) => {
      const body = (await request.json()) as ChangeWeatherCityData["body"];
      changes.push(body);
      stays = [
        { ...inCuritiba, end: "2026-11-30T19:00:00Z" },
        { city: saoJoseRs, start: "2026-11-30T19:00:00Z", end: null },
      ];
      return HttpResponse.json(stays satisfies ChangeWeatherCityResponse);
    }),
  );
});

afterEach(() => {
  setSystemTime();
  Reflect.deleteProperty(navigator, "geolocation");
});

async function currentCitySection() {
  const panel = within(await screen.findByRole("region", { name: "Weather settings" }));
  return within(await panel.findByRole("region", { name: "Current city" }));
}

async function askForSuggestion() {
  const section = await currentCitySection();
  await userEvent.click(section.getByRole("button", { name: "Suggest a city from my location" }));
  return section;
}

async function expectNoSuggestion(section: Awaited<ReturnType<typeof currentCitySection>>) {
  await waitFor(() => expect(section.queryByText(/Locating/)).toBeNull());
  expect(section.queryByText(/Near you/)).toBeNull();
  expect(section.queryByRole("button", { name: /^Switch to/ })).toBeNull();
}

test("the suggestion is the namesake nearest to the browser location", async () => {
  stubGeolocation(nearSaoJoseRs);
  reverseGeocoderAnswers("São José");
  renderAppAt("/weather/settings");

  const section = await askForSuggestion();

  expect((await section.findByText(/Near you/)).textContent).toContain(
    "São José, Rio Grande do Sul, Brazil",
  );
  expect(searches).toEqual(["São José"]);
  const [geocoded] = geocoderRequests;
  expect(geocoded?.searchParams.get("latitude")).toBe(String(nearSaoJoseRs.latitude));
  expect(geocoded?.searchParams.get("longitude")).toBe(String(nearSaoJoseRs.longitude));
});

test("the suggestion changes the city only when the owner confirms it", async () => {
  stubGeolocation(nearSaoJoseRs);
  reverseGeocoderAnswers("São José");
  renderAppAt("/weather/settings");

  const section = await askForSuggestion();
  const confirm = await section.findByRole("button", {
    name: "Switch to São José, Rio Grande do Sul, Brazil",
  });
  expect(changes).toEqual([]);

  await userEvent.click(confirm);

  expect(await section.findByText(/Changes to São José, Rio Grande do Sul at/)).toBeDefined();
  expect(changes).toEqual([{ city_id: saoJoseRs.id }]);
  expect(section.queryByText(/Near you/)).toBeNull();
});

test.each([
  ["the permission is denied", { code: 1, message: "User denied Geolocation" }],
  ["the location times out", { code: 3, message: "Timeout expired" }],
] as const)("no suggestion appears when %s", async (_, error) => {
  stubGeolocation(error);
  reverseGeocoderAnswers("São José");
  renderAppAt("/weather/settings");

  const section = await askForSuggestion();

  await expectNoSuggestion(section);
  expect(geocoderRequests).toEqual([]);
  expect(screen.queryByRole("alert")).toBeNull();
});

test("no suggestion appears when the reverse geocoder fails", async () => {
  stubGeolocation(nearSaoJoseRs);
  api.use(http.get(REVERSE_GEOCODER, () => new HttpResponse(null, { status: 500 })));
  renderAppAt("/weather/settings");

  const section = await askForSuggestion();

  await expectNoSuggestion(section);
  expect(searches).toEqual([]);
  expect(screen.queryByRole("alert")).toBeNull();
});

test("no suggestion appears when the city search finds nothing", async () => {
  stubGeolocation(nearSaoJoseRs);
  reverseGeocoderAnswers("Nowhere");
  renderAppAt("/weather/settings");

  const section = await askForSuggestion();

  await expectNoSuggestion(section);
  expect(searches).toEqual(["Nowhere"]);
});

test("without browser geolocation, the panel does not offer a suggestion", async () => {
  Object.defineProperty(navigator, "geolocation", { configurable: true, value: undefined });
  renderAppAt("/weather/settings");

  const section = await currentCitySection();
  await section.findByRole("status", { name: "Current city" });
  expect(section.queryByRole("button", { name: "Suggest a city from my location" })).toBeNull();
});
