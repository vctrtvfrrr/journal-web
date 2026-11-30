import { Link } from "@tanstack/react-router";
import type { CalendarConnection } from "../../api/generated";
import { ErrorText } from "../../components/field";
import { Alert, AlertDescription } from "../../components/ui/alert";
import { Button } from "../../components/ui/button";
import { useSyncCalendars } from "../../lib/agenda";
import { describeError } from "../../lib/problem";

export const googleCalendarNotConfigured = "Google Calendar isn't configured on this server.";
const incompleteNotice =
  "Some recurring events couldn't be shown. Open Google Calendar to see them.";

const syncTimeFormat = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
});

export function CalendarSyncTime({ instant }: { instant: string }) {
  return <time dateTime={instant}>{syncTimeFormat.format(new Date(instant))}</time>;
}

function SettingsLink({ children }: { children: string }) {
  return (
    <Link
      to="/agenda/settings"
      search={(previous) => previous}
      className="text-accent-ink underline decoration-dashed underline-offset-4 hover:decoration-solid"
    >
      {children}
    </Link>
  );
}

function RetryImport() {
  const sync = useSyncCalendars();
  return (
    <Alert variant="destructive">
      <AlertDescription>
        <p>Couldn't import your calendars.</p>
        <div>
          <Button
            type="button"
            variant="bracket"
            size="sm"
            disabled={sync.isPending}
            onClick={() => sync.mutate({})}
          >
            Retry
          </Button>
        </div>
        {sync.isError && <ErrorText>{describeError(sync.error)}</ErrorText>}
      </AlertDescription>
    </Alert>
  );
}

export function AgendaStatus({
  connection,
  incomplete = false,
}: {
  connection: CalendarConnection;
  incomplete?: boolean;
}) {
  const { status, sync_in_progress, has_local_snapshot, last_synced_at, last_sync_error } =
    connection;
  if (status === "not_configured")
    return <p className="text-muted-foreground">{googleCalendarNotConfigured}</p>;
  if (status === "not_connected") return <SettingsLink>Connect Google Calendar</SettingsLink>;
  if (status === "revoked")
    return (
      <Alert variant="warning">
        <AlertDescription>
          <p>
            Google Calendar access was revoked.
            {has_local_snapshot &&
              (last_synced_at ? (
                <>
                  {" "}
                  Showing events from <CalendarSyncTime instant={last_synced_at} />.
                </>
              ) : (
                " Showing the last imported events."
              ))}
          </p>
          {incomplete && <p>{incompleteNotice}</p>}
          <div>
            <SettingsLink>Reconnect Google Calendar</SettingsLink>
          </div>
        </AlertDescription>
      </Alert>
    );
  if (!has_local_snapshot && sync_in_progress)
    return <p role="status">Importing your calendars…</p>;
  if (!has_local_snapshot && last_sync_error) return <RetryImport />;
  if (incomplete)
    return (
      <Alert variant="warning">
        <AlertDescription>{incompleteNotice}</AlertDescription>
      </Alert>
    );
  return null;
}
