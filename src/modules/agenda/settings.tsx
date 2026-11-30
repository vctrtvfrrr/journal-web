import { useLocation } from "@tanstack/react-router";
import { useState } from "react";
import type { CalendarConnection } from "../../api/generated";
import { ConfirmDialog } from "../../components/confirm-dialog";
import { ErrorText } from "../../components/field";
import { LoadError } from "../../components/load-error";
import { Alert, AlertDescription } from "../../components/ui/alert";
import { Button } from "../../components/ui/button";
import { useCalendarConnection, useConnectGoogle, useDisconnectGoogle } from "../../lib/agenda";
import { describeError } from "../../lib/problem";
import { ModulePage } from "../module-page";
import { Section } from "../section";
import { CalendarSyncTime, googleCalendarNotConfigured } from "./agenda-status";

export function Settings() {
  const connection = useCalendarConnection();
  return (
    <ModulePage title="Agenda settings" demo={false}>
      <GoogleReturnMessage />
      {connection.isPending && <p role="status">Loading Google Calendar connection...</p>}
      {connection.isError && (
        <LoadError error={connection.error} onRetry={() => void connection.refetch()} />
      )}
      {connection.data && <GoogleConnection connection={connection.data} />}
    </ModulePage>
  );
}

const googleReturnMessages = new Map([
  ["connected", "Google Calendar connected."],
  ["denied", "Google Calendar access was not granted."],
  ["failed", "Couldn't connect Google Calendar. Try again and grant every permission."],
  ["account_mismatch", "This is a different Google account. Disconnect the current one first."],
]);

function GoogleReturnMessage() {
  const result = useLocation({
    select: ({ searchStr }) => new URLSearchParams(searchStr).get("google"),
  });
  if (!result) return null;
  const message = googleReturnMessages.get(result);
  if (!message) return null;
  if (result === "connected") return <p role="status">{message}</p>;
  return (
    <Alert variant="destructive">
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  );
}

function GoogleConnection({ connection }: { connection: CalendarConnection }) {
  const connect = useConnectGoogle();
  const disconnect = useDisconnectGoogle();
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const { status, account_email, last_synced_at, last_sync_error } = connection;
  const hasConnection = status === "connected" || status === "revoked";

  return (
    <Section title="Google Calendar">
      {status === "connected" && <p>Connected</p>}
      {status === "revoked" && <p>Google Calendar access was revoked.</p>}
      {status === "not_connected" && <p>Google Calendar is disconnected.</p>}
      {status === "not_configured" && <p>{googleCalendarNotConfigured}</p>}
      {hasConnection && (
        <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-[2ch] gap-y-1">
          <dt className="text-muted-foreground">Account</dt>
          <dd className="wrap-anywhere">{account_email ?? "Unavailable"}</dd>
          <dt className="text-muted-foreground">Last sync</dt>
          <dd>{last_synced_at ? <CalendarSyncTime instant={last_synced_at} /> : "Never"}</dd>
          {last_sync_error && (
            <>
              <dt className="text-muted-foreground">Last sync error</dt>
              <dd className="wrap-anywhere">{last_sync_error}</dd>
            </>
          )}
        </dl>
      )}
      <div className="flex flex-wrap gap-2">
        {status !== "connected" && (
          <Button
            type="button"
            disabled={status === "not_configured" || connect.isPending || disconnect.isPending}
            onClick={() => connect.mutate({})}
          >
            {status === "revoked" ? "Reconnect Google Calendar" : "Connect Google Calendar"}
          </Button>
        )}
        {hasConnection && (
          <ConfirmDialog
            open={confirmDisconnect}
            onOpenChange={setConfirmDisconnect}
            trigger={
              <Button type="button" variant="outline" disabled={connect.isPending}>
                Disconnect
              </Button>
            }
            title="Disconnect Google Calendar"
            description="Disconnect Google Calendar and remove the synced events from Journal?"
            confirmLabel="Disconnect"
            status={disconnect}
            onConfirm={() =>
              disconnect.mutate({}, { onSuccess: () => setConfirmDisconnect(false) })
            }
          />
        )}
      </div>
      {connect.isError && <ErrorText>{describeError(connect.error)}</ErrorText>}
    </Section>
  );
}
