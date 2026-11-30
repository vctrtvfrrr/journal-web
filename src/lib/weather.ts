import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { WeatherCity, WeatherStay } from "../api/generated";
import {
  changeWeatherCityMutation,
  correctWeatherCityMutation,
} from "../api/generated/@tanstack/react-query.gen";
import { listWeatherStays } from "../api/generated/sdk.gen";

const currentStaysKey = ["weather", "current-stays"] as const;
const cityTimelineKey = ["weather", "city-timeline"] as const;
const weatherOperations = new Set(["listWeatherStays", "getWeatherDay"]);

export type CurrentStays = { current?: WeatherStay; pending?: WeatherStay };

function splitAtNow(stays: WeatherStay[]): CurrentStays {
  const now = Date.now();
  return {
    current: stays.find((stay) => Date.parse(stay.start) <= now),
    pending: stays.find((stay) => Date.parse(stay.start) > now),
  };
}

export function useCurrentStays() {
  return useQuery({
    queryKey: currentStaysKey,
    queryFn: async ({ signal }) => {
      const { data } = await listWeatherStays({
        query: { from: new Date().toISOString() },
        signal,
        throwOnError: true,
      });
      return data;
    },
    select: splitAtNow,
    meta: { handledByRoute: true },
  });
}

export function useCityTimeline() {
  return useQuery({
    queryKey: cityTimelineKey,
    queryFn: async ({ signal }) => {
      const { data } = await listWeatherStays({ signal, throwOnError: true });
      return data;
    },
    meta: { handledByRoute: true },
  });
}

function invalidateWeather(queryClient: QueryClient) {
  return queryClient.invalidateQueries({
    predicate: ({ queryKey: [head] }) =>
      head === currentStaysKey[0] ||
      (typeof head === "object" && weatherOperations.has(String((head as { _id?: unknown })._id))),
  });
}

export function useChangeWeatherCity() {
  const queryClient = useQueryClient();
  return useMutation({
    ...changeWeatherCityMutation(),
    meta: { showsOwnError: true },
    onSuccess: (stays) => {
      queryClient.setQueryData(currentStaysKey, stays);
      return invalidateWeather(queryClient);
    },
  });
}

export function useCorrectWeatherCity() {
  const queryClient = useQueryClient();
  return useMutation({
    ...correctWeatherCityMutation(),
    meta: { showsOwnError: true },
    onSuccess: () => invalidateWeather(queryClient),
  });
}

const countryNames = new Intl.DisplayNames("en-US", { type: "region" });

export function cityLabel(city: WeatherCity) {
  return [city.name, city.region].filter(Boolean).join(", ");
}

export function cityPlace(city: WeatherCity) {
  return [city.region, countryNames.of(city.country_code) ?? city.country_code]
    .filter(Boolean)
    .join(", ");
}

export function cityLabelWithCountry(city: WeatherCity) {
  return `${city.name}, ${cityPlace(city)}`;
}

export function formatHour(instant: string, timeZone: string) {
  return new Date(instant).toLocaleTimeString("en-US", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
}

const dayAndHourFormats = new Map<string, Intl.DateTimeFormat>();

export function formatDayAndHour(instant: string | number, timeZone: string) {
  let format = dayAndHourFormats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-US", {
      timeZone,
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    dayAndHourFormats.set(timeZone, format);
  }
  return format.format(new Date(instant));
}
