import { useMutation } from "@tanstack/react-query";
import { z } from "zod";
import type { WeatherCity } from "../../api/generated";
import { searchWeatherCities } from "../../api/generated/sdk.gen";
import { Button } from "../../components/ui/button";
import { cityLabelWithCountry } from "../../lib/weather";

const REVERSE_GEOCODER = "https://api.bigdatacloud.net/data/reverse-geocode-client";
const LOCATION_TIMEOUT_MS = 10_000;
const LOCATION_MAX_AGE_MS = 10 * 60_000;

type Coordinates = { latitude: number; longitude: number };

const place = z.object({ city: z.string().optional(), locality: z.string().optional() });

function browserLocation() {
  return new Promise<Coordinates>((resolve, reject) =>
    navigator.geolocation.getCurrentPosition(
      ({ coords: { latitude, longitude } }) => resolve({ latitude, longitude }),
      reject,
      { timeout: LOCATION_TIMEOUT_MS, maximumAge: LOCATION_MAX_AGE_MS },
    ),
  );
}

async function placeName({ latitude, longitude }: Coordinates) {
  const url = new URL(REVERSE_GEOCODER);
  url.search = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    localityLanguage: "en",
  }).toString();
  const response = await fetch(url);
  if (!response.ok) throw new Error(`The reverse geocoder answered ${response.status}.`);
  const { city, locality } = place.parse(await response.json());
  return city || locality;
}

// Equirectangular approximation: enough to rank namesakes, which lie far apart.
function distanceRank(from: Coordinates, to: Coordinates) {
  const meanLatitude = ((from.latitude + to.latitude) / 2) * (Math.PI / 180);
  const dx = (to.longitude - from.longitude) * Math.cos(meanLatitude);
  const dy = to.latitude - from.latitude;
  return dx * dx + dy * dy;
}

async function suggestCity(): Promise<WeatherCity | null> {
  const location = await browserLocation();
  const name = await placeName(location);
  if (!name) return null;
  const { data: cities } = await searchWeatherCities({ query: { q: name }, throwOnError: true });
  return cities.reduce<WeatherCity | null>(
    (nearest, city) =>
      !nearest || distanceRank(location, city) < distanceRank(location, nearest) ? city : nearest,
    null,
  );
}

export function CitySuggestion({
  onConfirm,
  disabled,
}: {
  onConfirm: (city: WeatherCity) => void;
  disabled: boolean;
}) {
  const suggestion = useMutation({ mutationFn: suggestCity, meta: { showsOwnError: true } });
  if (!navigator.geolocation) return null;
  const city = suggestion.data;

  return (
    <div className="flex flex-wrap items-baseline gap-x-[1ch]">
      <Button
        type="button"
        variant="bracket"
        size="sm"
        aria-label="Suggest a city from my location"
        disabled={suggestion.isPending}
        onClick={() => suggestion.mutate()}
      >
        use my location
      </Button>
      {suggestion.isPending && <span className="text-muted-foreground">Locating...</span>}
      {city && (
        <span>
          Near you: <strong>{cityLabelWithCountry(city)}</strong>{" "}
          <Button
            type="button"
            variant="bracket"
            size="sm"
            aria-label={`Switch to ${cityLabelWithCountry(city)}`}
            disabled={disabled}
            onClick={() => {
              onConfirm(city);
              suggestion.reset();
            }}
          >
            switch
          </Button>
        </span>
      )}
    </div>
  );
}
