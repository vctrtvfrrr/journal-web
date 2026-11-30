import { LoadError } from "../../components/load-error";
import { useCalendarConnection } from "../../lib/agenda";
import { ModulePage } from "../module-page";
import { AgendaStatus } from "./agenda-status";

export { Settings } from "./settings";
export { Widget } from "./widget";

function ConnectionStatus() {
  const connection = useCalendarConnection();
  if (connection.isPending) return <p role="status">Loading Google Calendar connection...</p>;
  if (connection.isError)
    return <LoadError error={connection.error} onRetry={() => void connection.refetch()} />;
  return <AgendaStatus connection={connection.data} />;
}

export function Page() {
  return (
    <ModulePage title="Agenda" demo={false} settingsHref="/agenda/settings">
      <ConnectionStatus />
    </ModulePage>
  );
}
