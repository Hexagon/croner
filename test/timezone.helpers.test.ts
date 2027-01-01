import { assertEquals, assertThrows } from "@std/assert";
import { test } from "@cross/test";
import { createTimePoint, fromTimezone, fromTZ, fromTZISO, toTZ } from "../src/helpers/timezone.ts";

// Note: These tests target the timezone helper functions directly, independent of Cron

test("toTZ converts Date to components in target tz (EST)", () => {
  const d = new Date("2025-01-15T12:34:56Z"); // UTC
  const tp = toTZ(d, "America/New_York"); // EST (UTC-5)

  assertEquals(tp.tz, "America/New_York");
  assertEquals(tp.y, 2025);
  assertEquals(tp.m, 1);
  assertEquals(tp.d, 15);
  assertEquals(tp.h, 7);
  assertEquals(tp.i, 34);
  assertEquals(tp.s, 56);
});

test("toTZ respects DST (EDT)", () => {
  const d = new Date("2025-07-01T12:00:00Z"); // UTC
  const tp = toTZ(d, "America/New_York"); // EDT (UTC-4)

  // 12:00Z -> 08:00 local
  assertEquals([tp.y, tp.m, tp.d, tp.h, tp.i, tp.s], [2025, 7, 1, 8, 0, 0]);
});

test("fromTZ converts local time in tz to UTC Date (EST)", () => {
  // 2025-01-15 07:34:56 in New York (EST) = 2025-01-15T12:34:56Z
  const tp = createTimePoint(2025, 1, 15, 7, 34, 56, "America/New_York");
  const d = fromTZ(tp);

  assertEquals(d.toISOString(), "2025-01-15T12:34:56.000Z");
});

test("fromTZ handles DST overlap (fall back) by choosing first occurrence", () => {
  // America/New_York: 2025-11-02 01:30 happens twice; first occurrence is EDT = 2025-11-02T05:30:00Z
  const tp = createTimePoint(2025, 11, 2, 1, 30, 0, "America/New_York");
  const d = fromTZ(tp);

  assertEquals(d.toISOString(), "2025-11-02T05:30:00.000Z");
});

test("fromTZ handles DST gap (spring forward) by moving to after gap unless throwOnInvalid", () => {
  // America/New_York: 2025-03-09 02:30 does not exist; should move to 03:30 EDT
  const tp = createTimePoint(2025, 3, 9, 2, 30, 0, "America/New_York");
  const adjusted = fromTZ(tp);
  assertEquals(adjusted.toISOString(), "2025-03-09T07:30:00.000Z");

  // With throwOnInvalid = true, it should throw
  assertThrows(() => fromTZ(tp, true));
});

test("fromTZISO parses non-UTC ISO string with provided tz", () => {
  // Local ISO without Z/offset, interpret as local for the provided tz
  const d = fromTZISO("2025-01-15T07:34:56", "America/New_York");
  assertEquals(d.toISOString(), "2025-01-15T12:34:56.000Z");
});

test("fromTZISO treats Z/offset ISO strings as absolute UTC", () => {
  // Z-designator: stays as UTC
  const d1 = fromTZISO("2025-01-15T12:34:56Z");
  assertEquals(d1.toISOString(), "2025-01-15T12:34:56.000Z");

  // With explicit positive offset, should convert to UTC
  const d2 = fromTZISO("2025-01-15T12:34:56+02:00");
  assertEquals(d2.toISOString(), "2025-01-15T10:34:56.000Z");

  // With explicit negative offset, should convert to UTC
  const d3 = fromTZISO("2025-01-15T12:34:56-03:00");
  assertEquals(d3.toISOString(), "2025-01-15T15:34:56.000Z");
});

test("fromTZISO reads an expanded year without an offset as local time in the provided tz", () => {
  // +002026 is 2026. Its hyphens are part of the date, not a UTC offset, so without Z or an
  // offset the string is wall clock time in the provided timezone, like 2026-01-15 is. Two
  // zones, so the test fails on any host timezone if it is read as an exact instant instead
  assertEquals(
    fromTZISO("+002026-01-15T07:34:56", "America/New_York").toISOString(),
    "2026-01-15T12:34:56.000Z",
  );
  assertEquals(
    fromTZISO("+002026-01-15T12:34:56", "Asia/Tokyo").toISOString(),
    "2026-01-15T03:34:56.000Z",
  );
  assertEquals(
    fromTZISO("+002026-01-15", "Asia/Tokyo").toISOString(),
    "2026-01-14T15:00:00.000Z",
  );
  // Z and an offset still make it an exact instant
  assertEquals(
    fromTZISO("+002026-01-15T12:34:56Z", "Asia/Tokyo").toISOString(),
    "2026-01-15T12:34:56.000Z",
  );
  assertEquals(
    fromTZISO("+002026-01-15T12:34:56+02:00", "Asia/Tokyo").toISOString(),
    "2026-01-15T10:34:56.000Z",
  );
  assertEquals(
    fromTZISO("+002026-01-15T12:34:56-03:00").toISOString(),
    "2026-01-15T15:34:56.000Z",
  );
});

test("fromTZISO keeps milliseconds", () => {
  assertEquals(fromTZISO("2025-01-15T12:34:56.789Z").toISOString(), "2025-01-15T12:34:56.789Z");
  assertEquals(
    fromTZISO("2025-01-15T12:34:56.789+02:00").toISOString(),
    "2025-01-15T10:34:56.789Z",
  );
  assertEquals(
    fromTZISO("2025-01-15T07:34:56.789", "America/New_York").toISOString(),
    "2025-01-15T12:34:56.789Z",
  );
  assertEquals(
    fromTZISO("2025-01-15T12:34:56.789", "Etc/UTC").toISOString(),
    "2025-01-15T12:34:56.789Z",
  );
  // In a DST gap, the time is moved forward and keeps its milliseconds
  assertEquals(
    fromTZISO("2025-03-09T02:30:00.250", "America/New_York").toISOString(),
    "2025-03-09T07:30:00.250Z",
  );
});

test("fromTZISO throws on a day past the end of its month", () => {
  // Not rolled over into the next month (2026-02-30 is not 2026-03-02)
  assertThrows(() => fromTZISO("2026-02-30T09:00:00", "Etc/UTC"));
  assertThrows(() => fromTZISO("2026-02-29T09:00:00", "Etc/UTC"));
  assertThrows(() => fromTZISO("2026-04-31T00:00:00", "America/New_York"));
  assertThrows(() => fromTZISO("2026-04-31T00:00:00"));
  assertThrows(() => fromTZISO("2026-02-30T09:00:00Z"));
  assertThrows(() => fromTZISO("2026-02-30T09:00:00+02:00"));
  assertThrows(() => fromTZISO("2026-02-30", "Etc/UTC"));
  assertThrows(() => fromTZISO("2026-06-31 12:00:00", "Etc/UTC"));
  assertThrows(() => fromTZISO("2100-02-29T00:00:00Z"));
  assertThrows(() => fromTZISO("0100-02-29T00:00:00Z"));
  assertThrows(() => fromTZISO("+002026-02-30T09:00:00Z"));
  assertThrows(() => fromTZISO("-000001-02-29T00:00:00Z"));
  assertThrows(() => fromTZISO(" 2026-04-31 00:00:00", "Etc/UTC"));
  assertThrows(() => fromTZISO("\t 2026-04-31"));
  // Last days of months and leap days are still valid
  assertEquals(fromTZISO("2024-02-29T09:00:00Z").toISOString(), "2024-02-29T09:00:00.000Z");
  assertEquals(fromTZISO("2000-02-29T09:00:00Z").toISOString(), "2000-02-29T09:00:00.000Z");
  assertEquals(fromTZISO("0000-02-29T00:00:00Z").toISOString(), "0000-02-29T00:00:00.000Z");
  assertEquals(fromTZISO("-000004-02-29T00:00:00Z").toISOString(), "-000004-02-29T00:00:00.000Z");
  assertEquals(
    fromTZISO("2026-02-28T09:00:00", "Etc/UTC").toISOString(),
    "2026-02-28T09:00:00.000Z",
  );
  assertEquals(
    fromTZISO("2026-04-30T23:59:59", "Etc/UTC").toISOString(),
    "2026-04-30T23:59:59.000Z",
  );
  assertEquals(fromTZISO("2026-12-31", "Etc/UTC").toISOString(), "2026-12-31T00:00:00.000Z");
  // A string without a day is not checked
  assertEquals(fromTZISO("2026-02T09:00:00Z").toISOString(), "2026-02-01T09:00:00.000Z");
});

test("fromTimezone wrapper produces same result as fromTZ", () => {
  const a = fromTimezone(2025, 1, 15, 7, 34, 56, "America/New_York");
  const b = fromTZ(createTimePoint(2025, 1, 15, 7, 34, 56, "America/New_York"));
  assertEquals(a.toISOString(), b.toISOString());
});

test("createTimePoint returns expected structure", () => {
  const tp = createTimePoint(2025, 2, 3, 4, 5, 6, "Etc/UTC");
  assertEquals(tp, { y: 2025, m: 2, d: 3, h: 4, i: 5, s: 6, tz: "Etc/UTC" });
});

test("fromTZISO preserves wall-clock time for ISO strings with surrounding whitespace", () => {
  // 02:30 on 2026-03-08 is in the spring-forward gap of America/New_York, and 02:30 on
  // 2026-10-04 is in the gap of Australia/Adelaide (both CI host timezones). Both exist in
  // Asia/Tokyo.
  assertEquals(
    fromTZISO(" 2026-03-08 02:30:00 ", "Asia/Tokyo").toISOString(),
    fromTZISO("2026-03-08 02:30:00", "Asia/Tokyo").toISOString(),
  );
  assertEquals(
    fromTZISO("\t2026-10-04 02:30:00\n", "Asia/Tokyo").toISOString(),
    fromTZISO("2026-10-04 02:30:00", "Asia/Tokyo").toISOString(),
  );
  assertEquals(
    fromTZISO(" 2026-01-15 ", "Etc/UTC").toISOString(),
    fromTZISO("2026-01-15", "Etc/UTC").toISOString(),
  );
  assertThrows(() => fromTZISO(" 2026-04-31 ", "Etc/UTC"));
});
