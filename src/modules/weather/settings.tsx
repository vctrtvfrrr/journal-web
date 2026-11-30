import { useQuery } from "@tanstack/react-query";
import { useEffect, useId, useState, type ReactNode } from "react";
import type { WeatherCity } from "../../api/generated";
import { searchWeatherCitiesOptions } from "../../api/generated/@tanstack/react-query.gen";
import { ErrorText } from "../../components/field";
import { LoadError } from "../../components/load-error";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { describeError, isProblem } from "../../lib/problem";
import {
  cityLabel,
  cityLabelWithCountry,
  cityPlace,
  formatDayAndHour,
  formatHour,
  useChangeWeatherCity,
  useCurrentStays,
  type CurrentStays,
} from "../../lib/weather";
import { ModulePage } from "../module-page";
import { CitySuggestion } from "./city-suggestion";

const SEARCH_DELAY_MS = 300;
const MIN_QUERY_LENGTH = 2;
const MAX_QUERY_LENGTH = 100;

function useDebouncedValue<T>(value: T, delayMs: number) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

function describeSearchError(error: unknown) {
  if (isProblem(error) && error.status === 503)
    return "City search is unavailable right now. Try again in a few minutes.";
  return describeError(error);
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      className="grid content-start gap-2 border border-border p-[1ch]"
    >
      <h3 id={headingId} className="text-xs font-bold text-accent-ink uppercase">
        {title}
      </h3>
      {children}
    </section>
  );
}

function CitySearch({
  onPick,
  disabled,
}: {
  onPick: (city: WeatherCity) => void;
  disabled: boolean;
}) {
  const inputId = useId();
  const [query, setQuery] = useState("");
  const q = useDebouncedValue(query.trim(), SEARCH_DELAY_MS);
  const search = useQuery({
    ...searchWeatherCitiesOptions({ query: { q } }),
    enabled: q.length >= MIN_QUERY_LENGTH,
    meta: { handledByRoute: true },
  });
  const searching = query.trim().length >= MIN_QUERY_LENGTH;

  return (
    <div className="grid gap-1">
      <label htmlFor={inputId} className="sr-only">
        Search a city
      </label>
      <Input
        id={inputId}
        type="search"
        value={query}
        maxLength={MAX_QUERY_LENGTH}
        placeholder="Search a city..."
        autoComplete="off"
        onChange={(event) => setQuery(event.target.value)}
      />
      {searching && search.isError && (
        <p role="alert">
          <ErrorText>{describeSearchError(search.error)}</ErrorText>
        </p>
      )}
      {searching && search.data?.length === 0 && (
        <p className="text-muted-foreground">No city matches "{q}".</p>
      )}
      {searching && search.data && search.data.length > 0 && (
        <ul aria-label="Cities" className="grid border border-border-strong">
          {search.data.map((city) => (
            <li key={city.id} className="border-b border-dashed border-border last:border-b-0">
              <button
                type="button"
                aria-label={cityLabelWithCountry(city)}
                disabled={disabled}
                className="w-full px-[1ch] py-1 text-left hover:bg-accent hover:text-accent-foreground disabled:opacity-40"
                onClick={() => {
                  onPick(city);
                  setQuery("");
                }}
              >
                {city.name}
                <span className="text-muted-foreground">, {cityPlace(city)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function CurrentCity({ current, pending }: CurrentStays) {
  const change = useChangeWeatherCity();
  const changeTo = (city: WeatherCity) => change.mutate({ body: { city_id: city.id } });
  const timeZone = current?.city.time_zone ?? pending?.city.time_zone;

  return (
    <Section title="Current city">
      <p role="status" aria-label="Current city">
        {current ? (
          <>
            <strong>{cityLabelWithCountry(current.city)}</strong>{" "}
            <span className="text-muted-foreground">
              since {formatDayAndHour(current.start, current.city.time_zone)}
            </span>
          </>
        ) : (
          <span className="text-muted-foreground">
            No city yet. The first city applies from the next full hour.
          </span>
        )}
      </p>
      {pending && timeZone && (
        <p className="flex flex-wrap items-baseline gap-x-[1ch] border-l-2 border-accent pl-[1ch]">
          <span>
            Changes to {cityLabel(pending.city)} at {formatHour(pending.start, timeZone)}.
          </span>
          {current && (
            <Button
              type="button"
              variant="bracket"
              size="sm"
              aria-label={`Cancel the change to ${pending.city.name}`}
              disabled={change.isPending}
              onClick={() => changeTo(current.city)}
            >
              cancel
            </Button>
          )}
        </p>
      )}
      <CitySuggestion onConfirm={changeTo} disabled={change.isPending} />
      <CitySearch onPick={changeTo} disabled={change.isPending} />
      {change.isError && <ErrorText>{describeError(change.error)}</ErrorText>}
      <p className="text-xs text-muted-foreground">
        A new city applies from the next full hour, so the hour in progress keeps its city.
      </p>
    </Section>
  );
}

export function Settings() {
  const stays = useCurrentStays();
  return (
    <ModulePage title="Weather settings" demo={false}>
      {stays.isPending && <p role="status">Loading the current city...</p>}
      {stays.isError && <LoadError error={stays.error} onRetry={() => void stays.refetch()} />}
      {stays.data && <CurrentCity {...stays.data} />}
    </ModulePage>
  );
}
