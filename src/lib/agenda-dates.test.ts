import { expect, test } from "bun:test";
import {
  formatTimeRange,
  monthGrid,
  monthOf,
  nextFullHour,
  occurrenceDays,
  shiftMonth,
  todayIn,
  wallClock,
  zonedInstant,
} from "./agenda-dates";

test("the 42-day month grid starts on the Sunday at or before the first", () => {
  const november = monthGrid("2026-11");
  expect(november).toHaveLength(42);
  expect(november[0]).toBe("2026-11-01");
  expect(november[41]).toBe("2026-12-12");
  expect(monthGrid("2027-02")[0]).toBe("2027-01-31");
  expect(shiftMonth(monthOf("2027-01-02"), -2)).toBe("2026-11");
});

test("wall times distinguish a gap and a repeated hour", () => {
  expect(zonedInstant("2026-03-08", "02:30", "America/New_York")).toEqual({
    problem: "gap",
  });
  expect(zonedInstant("2026-11-01", "01:30", "America/New_York")).toEqual({
    problem: "ambiguous",
  });
  expect(zonedInstant("2026-04-05", "01:45", "Australia/Lord_Howe")).toEqual({
    problem: "ambiguous",
  });
});

test("an ordinary wall time maps to one instant in its time zone", () => {
  expect(zonedInstant("2026-11-30", "14:30", "America/Sao_Paulo")).toEqual({
    instant: "2026-11-30T17:30:00.000Z",
  });
  expect(wallClock("2026-11-30T17:30:00.000Z", "America/Sao_Paulo")).toEqual({
    date: "2026-11-30",
    time: "14:30",
  });
  expect(todayIn("America/Sao_Paulo", new Date("2026-12-01T01:00:00Z"))).toBe("2026-11-30");
});

test("an all-day period keeps its civil dates and excludes the end", () => {
  const period = { all_day: true, start: "2026-11-30", end: "2026-12-02" } as const;
  expect(occurrenceDays(period, "America/Sao_Paulo")).toEqual(["2026-11-30", "2026-12-01"]);
  expect(formatTimeRange(period, "America/Sao_Paulo")).toBe("All day");
});

test("a timed period spans every local day up to its exclusive end", () => {
  const zone = "America/Sao_Paulo";
  const period = {
    all_day: false,
    start: "2026-12-01T01:00:00Z",
    end: "2026-12-01T03:00:00Z",
    time_zone: "UTC",
  } as const;
  expect(occurrenceDays(period, zone)).toEqual(["2026-11-30"]);
  expect(occurrenceDays({ ...period, end: "2026-12-01T04:00:00Z" }, zone)).toEqual([
    "2026-11-30",
    "2026-12-01",
  ]);
  expect(formatTimeRange(period, zone)).toBe("22:00–00:00");
});

test("the next full hour must still be on the current day", () => {
  const zone = "America/Sao_Paulo";
  expect(nextFullHour(new Date("2026-11-30T16:20:00Z"), zone)).toBe("14:00");
  expect(nextFullHour(new Date("2026-12-01T02:10:00Z"), zone)).toBeUndefined();
});
