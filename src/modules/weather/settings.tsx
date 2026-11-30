import type { WeatherCity } from "../../api/generated";
import { ErrorText } from "../../components/field";
import { LoadError } from "../../components/load-error";
import { Button } from "../../components/ui/button";
import { describeError } from "../../lib/problem";
import {
  cityLabel,
  cityLabelWithCountry,
  formatDayAndHour,
  formatHour,
  useChangeWeatherCity,
  useCurrentStays,
  type CurrentStays,
} from "../../lib/weather";
import { ModulePage } from "../module-page";
import { Section } from "../section";
import { CityHistory } from "./city-history";
import { CitySearch } from "./city-search";
import { CitySuggestion } from "./city-suggestion";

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
      {stays.data && <CityHistory {...stays.data} />}
    </ModulePage>
  );
}
