import { assert, assertEquals, assertThrows } from "@std/assert";
import { test } from "@cross/test";
import { createTimePoint, fromTimezone, fromTZ, fromTZISO, toTZ } from "../src/helpers/timezone.ts";
import { Cron } from "../src/croner.ts";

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

test("toTZ gives the same time as Intl.DateTimeFormat around offset changes, in any order", () => {
  const HOUR = 3600000;
  const cases: [string, string][] = [
    ["America/New_York", "2026-03-08T07:00:00Z"],
    ["America/New_York", "2026-11-01T06:00:00Z"],
    ["Australia/Lord_Howe", "2026-04-04T15:00:00Z"], // 30 minutes
    ["Africa/Casablanca", "2026-02-15T02:00:00Z"],
    ["Pacific/Apia", "2011-12-30T10:00:00Z"], // Skips a whole day
    ["America/Recife", "2000-10-08T03:00:00Z"], // DST that lasted a week
    ["Asia/Kolkata", "2026-01-01T00:00:00Z"], // No change
  ];
  for (const [tz, change] of cases) {
    const formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
      hour12: false,
    });
    // Ten days around the change, every 20 minutes and a bit, in a shuffled order
    const count = 720;
    for (let i = 0; i < count; i++) {
      const step = (i * 191) % count - count / 2;
      const d = new Date(Date.parse(change) + step * (HOUR / 3) + (i % 3) * 999);
      const parts = Object.fromEntries(
        formatter.formatToParts(d).map((p) => [p.type, Number(p.value)]),
      );
      const { y, m, d: day, h, i: minute, s } = toTZ(d, tz);
      assertEquals(
        [y, m, day, h, minute, s],
        [parts.year, parts.month, parts.day, parts.hour % 24, parts.minute, parts.second],
        `${tz} ${d.toISOString()}`,
      );
    }
  }
});

test("Finding runs in a named timezone formats about one date per day", () => {
  const prototype = Intl.DateTimeFormat.prototype;
  const original = prototype.formatToParts;
  let calls = 0;
  prototype.formatToParts = function (...args: Parameters<typeof original>) {
    calls++;
    return original.apply(this, args);
  };
  try {
    // 100 days, of which one has a DST change
    const runs = new Cron("0 */6 * * *", { timezone: "Europe/Stockholm" })
      .nextRuns(400, "2031-01-01T00:00:00");
    assertEquals(runs.length, 400);
  } finally {
    prototype.formatToParts = original;
  }
  assert(calls < 200, `Expected fewer than 200 calls, got ${calls}`);
});

test("Every spelling of a timezone gives the same times, and is kept as given", () => {
  const names = [
    ["Europe/Stockholm", "europe/stockholm", "EUROPE/Stockholm"],
    ["America/New_York", "america/new_york", "US/Eastern", "us/EASTERN"],
    ["Asia/Kolkata", "Asia/Calcutta", "ASIA/CALCUTTA"],
  ];
  for (const [name, ...others] of names) {
    for (const other of others) {
      // Every hour of ten days, with the DST change in Stockholm or in New York
      for (const start of ["2026-03-24T00:30:00Z", "2026-10-27T00:30:00Z"]) {
        for (let hour = 0; hour < 240; hour++) {
          const d = new Date(Date.parse(start) + hour * 3600000);
          assertEquals(toTZ(d, other), { ...toTZ(d, name), tz: other }, d.toISOString());
        }
      }
    }
  }
  for (const invalid of ["europe/stockholmm", " Europe/Stockholm", "Europe / Stockholm"]) {
    // Also when asked again
    for (let i = 0; i < 2; i++) {
      assertThrows(() => toTZ(new Date(), invalid), RangeError, `Invalid timezone '${invalid}'`);
    }
  }
});

test("Spellings of a timezone share what is kept, and only so many are kept", () => {
  const prototype = Intl.DateTimeFormat.prototype;
  const original = prototype.formatToParts;
  const used: Intl.DateTimeFormat[] = [];
  prototype.formatToParts = function (...args: Parameters<typeof original>) {
    used.push(this);
    return original.apply(this, args);
  };
  const convert = (tz: string, day: number) => toTZ(new Date(Date.UTC(2041, 0, day, 12)), tz);
  try {
    // 1024 spellings of one timezone. The bits of n choose which of the last letters are upper case
    for (let n = 0; n < 1024; n++) {
      const tz = [..."asia/yekaterinburg"].map((c, i) => n >> (17 - i) & 1 ? c.toUpperCase() : c);
      for (let day = 1; day <= 10; day++) convert(tz.join(""), day);
    }
    // One for each new spelling, and the ten days again after starting over
    assert(used.length < 1100, `Expected fewer than 1100 conversions, got ${used.length}`);
    // It did start over, so the first formatter is gone
    convert("asia/yekaterinburg", 100);
    assert(used.at(-1) !== used[0], "The first formatter is still kept");
  } finally {
    prototype.formatToParts = original;
  }
});
