import { useQuery } from "@tanstack/react-query";
import { useEffect, useId, useState } from "react";
import type { WeatherCity } from "../../api/generated";
import { searchWeatherCitiesOptions } from "../../api/generated/@tanstack/react-query.gen";
import { ErrorText } from "../../components/field";
import { Input } from "../../components/ui/input";
import { describeError, isProblem } from "../../lib/problem";
import { cityLabelWithCountry, cityPlace } from "../../lib/weather";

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

export function CitySearch({
  onPick,
  disabled,
  label = "Search a city",
}: {
  onPick: (city: WeatherCity) => void;
  disabled: boolean;
  label?: string;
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
        {label}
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
