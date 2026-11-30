import { Link } from "@tanstack/react-router";
import { LoadError } from "../../components/load-error";
import { useCurrentStays } from "../../lib/weather";
import * as demo from "../demo/weather";
import { TodayWeather } from "./widget";

export { Settings } from "./settings";
export const Page = demo.Page;

export function Widget() {
  const stays = useCurrentStays();
  if (stays.isPending) return <p className="text-muted-foreground">Loading...</p>;
  if (stays.isError) return <LoadError error={stays.error} onRetry={() => void stays.refetch()} />;
  const { current, pending } = stays.data;
  if (!current && !pending)
    return (
      <Link
        to="/weather/settings"
        search={(previous) => previous}
        className="text-accent-ink underline decoration-dashed underline-offset-4 hover:decoration-solid"
      >
        Set up Weather
      </Link>
    );
  return <TodayWeather />;
}
