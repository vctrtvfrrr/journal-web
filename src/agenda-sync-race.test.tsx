import { expect, test } from "bun:test";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { aCalendarConnection, api, device } from "../test/api";
import { renderAppAt } from "../test/render";

test("an earlier sync response cannot overwrite a completed disconnect", async () => {
  const connected = aCalendarConnection({
    status: "connected",
    account_email: "owner@example.com",
  });
  const syncStarted = Promise.withResolvers<void>();
  const syncMayReply = Promise.withResolvers<void>();
  const disconnectReadStarted = Promise.withResolvers<void>();
  const disconnectReadMayReply = Promise.withResolvers<void>();
  let disconnected = false;
  api.use(
    http.get("/api/devices/current", () => HttpResponse.json(device)),
    http.get("/api/calendar/connection", async () => {
      if (!disconnected) return HttpResponse.json(connected);
      disconnectReadStarted.resolve();
      await disconnectReadMayReply.promise;
      return HttpResponse.json(aCalendarConnection());
    }),
    http.post("/api/calendar/sync", async () => {
      syncStarted.resolve();
      await syncMayReply.promise;
      return HttpResponse.json(connected);
    }),
    http.delete("/api/calendar/connection", () => {
      disconnected = true;
      return new HttpResponse(null, { status: 204 });
    }),
  );

  renderAppAt("/agenda/settings");
  const page = within(await screen.findByRole("region", { name: "Agenda settings" }));
  try {
    await syncStarted.promise;
    await userEvent.click(await page.findByRole("button", { name: "Disconnect" }));
    const confirm = within(
      await screen.findByRole("dialog", { name: "Disconnect Google Calendar" }),
    );
    await userEvent.click(confirm.getByRole("button", { name: "Disconnect" }));
    await disconnectReadStarted.promise;
    syncMayReply.resolve();
    await Bun.sleep(75);
  } finally {
    syncMayReply.resolve();
    disconnectReadMayReply.resolve();
  }

  expect(await page.findByRole("button", { name: "Connect Google Calendar" })).toBeDefined();
});
