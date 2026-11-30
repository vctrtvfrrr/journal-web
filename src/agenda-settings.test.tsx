import { beforeEach, expect, spyOn, test } from "bun:test";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import type { CalendarAuthorization } from "./api/generated";
import { aCalendarConnection, api, device } from "../test/api";
import { renderAppAt } from "../test/render";

beforeEach(() => {
  api.use(http.get("/api/devices/current", () => HttpResponse.json(device)));
});

async function settings() {
  return within(await screen.findByRole("region", { name: "Agenda settings" }));
}

test("offers to connect Google Calendar in Agenda settings", async () => {
  renderAppAt("/agenda/settings");

  expect(
    await (await settings()).findByRole("button", { name: "Connect Google Calendar" }),
  ).toBeDefined();
});

test("connecting navigates to the authorization URL returned by the API", async () => {
  const authorization = {
    authorization_url: "https://accounts.google.com/o/oauth2/v2/auth?state=example",
  } satisfies CalendarAuthorization;
  api.use(
    http.post("/api/calendar/connection/authorization", () => HttpResponse.json(authorization)),
  );
  const assign = spyOn(window.location, "assign").mockImplementation(() => {});
  try {
    renderAppAt("/agenda/settings");
    await userEvent.click(
      await (await settings()).findByRole("button", { name: "Connect Google Calendar" }),
    );

    await waitFor(() => expect(assign).toHaveBeenCalledWith(authorization.authorization_url));
  } finally {
    assign.mockRestore();
  }
});

function connectedCalendar(overrides: Parameters<typeof aCalendarConnection>[0] = {}) {
  return aCalendarConnection({
    status: "connected",
    account_email: "owner@example.com",
    has_local_snapshot: true,
    last_synced_at: "2026-11-30T15:45:00Z",
    ...overrides,
  });
}

test("shows the connected account, last successful sync and latest sync error", async () => {
  api.use(
    http.get("/api/calendar/connection", () =>
      HttpResponse.json(
        connectedCalendar({
          last_sync_error: "Google Calendar did not respond.",
        }),
      ),
    ),
  );
  renderAppAt("/agenda/settings");

  const page = await settings();
  expect(await page.findByText("owner@example.com")).toBeDefined();
  expect(page.getByRole("time").getAttribute("datetime")).toBe("2026-11-30T15:45:00Z");
  expect(page.getByText("Google Calendar did not respond.")).toBeDefined();
  expect(page.getByRole("button", { name: "Disconnect" })).toBeDefined();
});

test("disconnects Google Calendar only after confirmation", async () => {
  let disconnects = 0;
  api.use(
    http.get("/api/calendar/connection", () =>
      HttpResponse.json(disconnects ? aCalendarConnection() : connectedCalendar()),
    ),
    http.delete("/api/calendar/connection", () => {
      disconnects++;
      return new HttpResponse(null, { status: 204 });
    }),
  );
  renderAppAt("/agenda/settings");
  const page = await settings();
  await userEvent.click(await page.findByRole("button", { name: "Disconnect" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Disconnect Google Calendar" }));
  await userEvent.click(dialog.getByRole("button", { name: "cancel" }));
  expect(disconnects).toBe(0);
  await userEvent.click(page.getByRole("button", { name: "Disconnect" }));
  const reopened = within(
    await screen.findByRole("dialog", { name: "Disconnect Google Calendar" }),
  );
  await userEvent.click(reopened.getByRole("button", { name: "Disconnect" }));

  expect(await page.findByRole("button", { name: "Connect Google Calendar" })).toBeDefined();
  expect(disconnects).toBe(1);
});

test.each([
  ["connected", "Google Calendar connected.", "status"],
  ["denied", "Google Calendar access was not granted.", "alert"],
  ["failed", "Couldn't connect Google Calendar. Try again and grant every permission.", "alert"],
  [
    "account_mismatch",
    "This is a different Google account. Disconnect the current one first.",
    "alert",
  ],
])("shows the result of the %s Google Calendar return", async (result, message, role) => {
  renderAppAt(`/agenda/settings?google=${result}`);

  const page = await settings();
  await page.findByText(message);
  expect(page.getAllByRole(role).some((element) => element.textContent === message)).toBe(true);
});

test("a revoked connection can reconnect or remove its local copy", async () => {
  api.use(
    http.get("/api/calendar/connection", () =>
      HttpResponse.json(connectedCalendar({ status: "revoked" })),
    ),
  );
  renderAppAt("/agenda/settings");

  const page = await settings();
  expect(await page.findByRole("button", { name: "Reconnect Google Calendar" })).toBeDefined();
  expect(page.getByText("owner@example.com")).toBeDefined();
  expect(page.getByRole("button", { name: "Disconnect" })).toBeDefined();
});

test("an unconfigured integration explains why the owner cannot connect", async () => {
  api.use(
    http.get("/api/calendar/connection", () =>
      HttpResponse.json(aCalendarConnection({ status: "not_configured" })),
    ),
  );
  renderAppAt("/agenda/settings");

  const page = await settings();
  expect(await page.findByText("Google Calendar isn't configured on this server.")).toBeDefined();
  const connect = page.getByRole<HTMLButtonElement>("button", { name: "Connect Google Calendar" });
  expect(connect.disabled).toBe(true);
});

async function agendaSurfaces() {
  const page = within(await screen.findByRole("region", { name: "Agenda" }));
  const sidebar = within(screen.getByRole("complementary", { name: "Left sidebar" }));
  return [page, sidebar];
}

test("the Agenda page and widget have no demo badge and link to the connection settings", async () => {
  renderAppAt("/agenda");

  for (const surface of await agendaSurfaces()) {
    const connect = await surface.findByRole("link", { name: "Connect Google Calendar" });
    expect(connect.getAttribute("href")).toBe("/agenda/settings");
    expect(surface.queryByLabelText("Demo content")).toBeNull();
  }
});

test("the Agenda page and widget announce the initial import", async () => {
  const importing = connectedCalendar({
    sync_in_progress: true,
    has_local_snapshot: false,
    last_synced_at: null,
  });
  api.use(
    http.get("/api/calendar/connection", () => HttpResponse.json(importing)),
    http.post("/api/calendar/sync", () => HttpResponse.json(importing, { status: 202 })),
  );
  renderAppAt("/agenda");

  for (const surface of await agendaSurfaces()) {
    const status = await surface.findByText("Importing your calendars…");
    expect(status.getAttribute("role")).toBe("status");
  }
});

test("the Agenda page and widget offer to retry a failed initial import", async () => {
  const failed = connectedCalendar({
    has_local_snapshot: false,
    last_synced_at: null,
    last_sync_error: "Google Calendar did not respond.",
  });
  const importing = connectedCalendar({
    has_local_snapshot: false,
    last_synced_at: null,
    sync_in_progress: true,
  });
  let connection = failed;
  let requested = false;
  let canRetry = false;
  api.use(
    http.get("/api/calendar/connection", () => HttpResponse.json(connection)),
    http.post("/api/calendar/sync", () => {
      requested = true;
      if (!canRetry) return HttpResponse.json(failed);
      connection = importing;
      return HttpResponse.json(importing, { status: 202 });
    }),
  );
  renderAppAt("/agenda");

  const [page, widget] = await agendaSurfaces();
  expect(await page.findByText("Couldn't import your calendars.")).toBeDefined();
  expect(await widget.findByText("Couldn't import your calendars.")).toBeDefined();
  await waitFor(() => expect(requested).toBe(true));
  canRetry = true;
  await userEvent.click(page.getByRole("button", { name: "Retry" }));
  expect(await page.findByText("Importing your calendars…")).toBeDefined();
  expect(await widget.findByText("Importing your calendars…")).toBeDefined();
});

test("the Agenda page and widget explain that revoked access leaves the last snapshot visible", async () => {
  api.use(
    http.get("/api/calendar/connection", () =>
      HttpResponse.json(connectedCalendar({ status: "revoked" })),
    ),
  );
  renderAppAt("/agenda");

  for (const surface of await agendaSurfaces()) {
    const notice = within(await surface.findByRole("alert"));
    expect(notice.getByText(/Google Calendar access was revoked/)).toBeDefined();
    expect(notice.getByRole("time").getAttribute("datetime")).toBe("2026-11-30T15:45:00Z");
    const reconnect = notice.getByRole("link", { name: "Reconnect Google Calendar" });
    expect(reconnect.getAttribute("href")).toBe("/agenda/settings");
  }
});

test("the Agenda page and widget explain when the server integration is unconfigured", async () => {
  api.use(
    http.get("/api/calendar/connection", () =>
      HttpResponse.json(aCalendarConnection({ status: "not_configured" })),
    ),
  );
  renderAppAt("/agenda");

  for (const surface of await agendaSurfaces()) {
    expect(
      await surface.findByText("Google Calendar isn't configured on this server."),
    ).toBeDefined();
    expect(surface.queryByRole("link", { name: "Connect Google Calendar" })).toBeNull();
  }
});
