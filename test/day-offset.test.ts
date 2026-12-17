import { assertEquals, assertThrows } from "@std/assert";
import { test } from "@cross/test";
import { Cron } from "../src/croner.ts";

test("dayOffset should default to 0 if not specified", function () {
  const scheduler = new Cron("0 0 12 * * *", { utcOffset: 0 });
  const now = new Date("2025-01-15T00:00:00.000Z");
  const next = scheduler.nextRun(now);
  assertEquals(next?.toISOString(), "2025-01-15T12:00:00.000Z");
});

test("dayOffset -1 should schedule one day before pattern match", function () {
  // Every Wednesday, so that the run day shows the offset
  const scheduler = new Cron("0 0 12 * * WED", { dayOffset: -1, utcOffset: 0 });
  const now = new Date("2025-01-13T00:00:00.000Z");
  const next = scheduler.nextRun(now);
  // Pattern matches at 2025-01-15T12:00:00.000Z, offset by -1 day = 2025-01-14T12:00:00.000Z
  assertEquals(next?.toISOString(), "2025-01-14T12:00:00.000Z");
});

test("dayOffset +1 should schedule one day after pattern match", function () {
  // Every Wednesday, so that the run day shows the offset
  const scheduler = new Cron("0 0 12 * * WED", { dayOffset: 1, utcOffset: 0 });
  const now = new Date("2025-01-13T00:00:00.000Z");
  const next = scheduler.nextRun(now);
  // Pattern matches at 2025-01-15T12:00:00.000Z, offset by +1 day = 2025-01-16T12:00:00.000Z
  assertEquals(next?.toISOString(), "2025-01-16T12:00:00.000Z");
});

test("dayOffset -2 should schedule two days before pattern match", function () {
  // Every Wednesday, so that the run day shows the offset
  const scheduler = new Cron("0 0 12 * * WED", { dayOffset: -2, utcOffset: 0 });
  const now = new Date("2025-01-13T00:00:00.000Z");
  const next = scheduler.nextRun(now);
  // Pattern matches at 2025-01-15T12:00:00.000Z, offset by -2 days = 2025-01-13T12:00:00.000Z
  assertEquals(next?.toISOString(), "2025-01-13T12:00:00.000Z");
});

test("dayOffset with first Saturday of month (issue #276 example)", function () {
  // Event on first Saturday at 8 AM
  const scheduler = new Cron("0 8 * * 6#1", { dayOffset: -1, legacyMode: false, utcOffset: 0 });
  const now = new Date("2025-01-01T00:00:00.000Z");
  const next = scheduler.nextRun(now);

  // First Saturday of January 2025 is the 4th
  // Pattern matches at 2025-01-04T08:00:00.000Z, offset by -1 day = 2025-01-03T08:00:00.000Z (Friday)
  assertEquals(next?.toISOString(), "2025-01-03T08:00:00.000Z");
  assertEquals(next?.getUTCDay(), 5); // Friday is day 5
});

test("dayOffset should work across month boundaries (backward)", function () {
  const scheduler = new Cron("0 0 12 1 * *", { dayOffset: -1, utcOffset: 0 }); // First day of month at noon
  const now = new Date("2024-12-31T00:00:00.000Z");
  const next = scheduler.nextRun(now);
  // Pattern matches at 2025-01-01T12:00:00.000Z, offset by -1 day = 2024-12-31T12:00:00.000Z
  assertEquals(next?.toISOString(), "2024-12-31T12:00:00.000Z");
});

test("dayOffset should work across month boundaries (forward)", function () {
  const scheduler = new Cron("0 0 12 31 1 *", { dayOffset: 1, utcOffset: 0 }); // January 31st at noon
  const now = new Date("2025-01-01T00:00:00.000Z");
  const next = scheduler.nextRun(now);
  // Pattern matches at 2025-01-31T12:00:00.000Z, offset by +1 day = 2025-02-01T12:00:00.000Z
  assertEquals(next?.toISOString(), "2025-02-01T12:00:00.000Z");
});

test("dayOffset should work across year boundaries (backward)", function () {
  const scheduler = new Cron("0 0 12 1 1 *", { dayOffset: -1, utcOffset: 0 }); // January 1st at noon
  const now = new Date("2024-12-31T00:00:00.000Z");
  const next = scheduler.nextRun(now);
  // Pattern matches at 2025-01-01T12:00:00.000Z, offset by -1 day = 2024-12-31T12:00:00.000Z
  assertEquals(next?.toISOString(), "2024-12-31T12:00:00.000Z");
});

test("dayOffset should work across year boundaries (forward)", function () {
  const scheduler = new Cron("0 0 12 31 12 *", { dayOffset: 1, utcOffset: 0 }); // December 31st at noon
  const now = new Date("2025-12-01T00:00:00.000Z");
  const next = scheduler.nextRun(now);
  // Pattern matches at 2025-12-31T12:00:00.000Z, offset by +1 day = 2026-01-01T12:00:00.000Z
  assertEquals(next?.toISOString(), "2026-01-01T12:00:00.000Z");
});

test("dayOffset with multiple runs should maintain offset", function () {
  const scheduler = new Cron("0 0 12 * * WED", { dayOffset: -1, utcOffset: 0 });
  const now = new Date("2025-01-13T00:00:00.000Z");
  const runs = scheduler.nextRuns(3, now);

  assertEquals(runs.length, 3);
  // Pattern matches at noon each Wednesday, offset by -1 day to Tuesday
  assertEquals(runs[0]?.toISOString(), "2025-01-14T12:00:00.000Z");
  assertEquals(runs[1]?.toISOString(), "2025-01-21T12:00:00.000Z");
  assertEquals(runs[2]?.toISOString(), "2025-01-28T12:00:00.000Z");
});

test("dayOffset should work with weekly patterns", function () {
  const scheduler = new Cron("0 0 12 * * 1", { dayOffset: -1, utcOffset: 0 }); // Every Monday at noon
  const now = new Date("2025-01-01T00:00:00.000Z"); // Wednesday
  const next = scheduler.nextRun(now);

  // Next Monday is 2025-01-06, offset by -1 day = 2025-01-05 (Sunday)
  assertEquals(next?.toISOString(), "2025-01-05T12:00:00.000Z");
  assertEquals(next?.getUTCDay(), 0); // Sunday is day 0
});

test("dayOffset should work with last day of month", function () {
  const scheduler = new Cron("0 0 12 L * *", { dayOffset: -1, utcOffset: 0 }); // Last day of month at noon
  const now = new Date("2025-01-01T00:00:00.000Z");
  const next = scheduler.nextRun(now);

  // Last day of January is 31st, offset by -1 day = 30th
  assertEquals(next?.toISOString(), "2025-01-30T12:00:00.000Z");
});

test("dayOffset with 0 should not change the schedule", function () {
  const scheduler = new Cron("0 0 12 15 * *", { dayOffset: 0, utcOffset: 0 });
  const now = new Date("2025-01-01T00:00:00.000Z");
  const next = scheduler.nextRun(now);

  assertEquals(next?.toISOString(), "2025-01-15T12:00:00.000Z");
});

test("dayOffset should throw on invalid (NaN) value", function () {
  assertThrows(
    () => {
      new Cron("0 0 12 * * *", { dayOffset: NaN });
    },
    Error,
    "Invalid value passed for dayOffset",
  );
});

test("dayOffset should work with timezone option", function () {
  const scheduler = new Cron("0 0 12 * * WED", {
    dayOffset: -1,
    timezone: "America/New_York",
  });
  const now = new Date("2025-01-13T05:00:00.000Z"); // Monday 00:00 EST
  const next = scheduler.nextRun(now);

  // Pattern matches at 2025-01-15 12:00 EST (17:00 UTC), offset by -1 day = 2025-01-14 12:00 EST (17:00 UTC)
  assertEquals(next?.toISOString(), "2025-01-14T17:00:00.000Z");
});

test("dayOffset large positive value should work", function () {
  const scheduler = new Cron("0 0 12 1 * *", { dayOffset: 10, utcOffset: 0 }); // First day of month at noon, offset by 10 days
  const now = new Date("2025-01-01T00:00:00.000Z");
  const next = scheduler.nextRun(now);

  // Pattern matches at 2025-01-01T12:00:00.000Z, offset by +10 days = 2025-01-11T12:00:00.000Z
  assertEquals(next?.toISOString(), "2025-01-11T12:00:00.000Z");
});

test("dayOffset large negative value should work", function () {
  const scheduler = new Cron("0 0 12 15 * *", { dayOffset: -10, utcOffset: 0 }); // 15th of month at noon, offset by -10 days
  const now = new Date("2025-01-01T00:00:00.000Z");
  const next = scheduler.nextRun(now);

  // Pattern matches at 2025-01-15T12:00:00.000Z, offset by -10 days = 2025-01-05T12:00:00.000Z
  assertEquals(next?.toISOString(), "2025-01-05T12:00:00.000Z");
});

test("dayOffset should work across DST Spring Forward transition (America/New_York)", function () {
  // America/New_York: DST begins March 9, 2025 at 2:00 AM -> 3:00 AM
  // Pattern: Daily at 2:30 AM (which doesn't exist on March 9)
  const scheduler = new Cron("0 30 2 * * *", { dayOffset: -1, timezone: "America/New_York" });

  // Start from March 7, 2025
  const march7 = new Date("2025-03-07T00:00:00Z");
  const runs = scheduler.nextRuns(3, march7);

  // March 8 pattern match, runs March 7 at 2:30 AM EST (07:30 UTC)
  assertEquals(runs[0]?.toISOString(), "2025-03-07T07:30:00.000Z");

  // March 9 pattern match, runs March 8 at 2:30 AM EST (07:30 UTC). The gap is on the day of
  // the match, not on the day of the run.
  assertEquals(runs[1]?.toISOString(), "2025-03-08T07:30:00.000Z");

  // March 10 pattern match, runs March 9 at 2:30 AM, which doesn't exist: at the end of the gap,
  // 3:00 AM EDT (07:00 UTC)
  assertEquals(runs[2]?.toISOString(), "2025-03-09T07:00:00.000Z");
});

test("dayOffset should work across DST Fall Back transition (America/New_York)", function () {
  // America/New_York: DST ends November 2, 2025 at 2:00 AM -> 1:00 AM
  // Pattern: Daily at 1:30 AM (which occurs twice on November 2)
  const scheduler = new Cron("0 30 1 * * *", { dayOffset: -1, timezone: "America/New_York" });

  // Start from October 31, 2025
  const oct31 = new Date("2025-10-31T00:00:00Z");
  const runs = scheduler.nextRuns(3, oct31);

  // November 1 pattern at 1:30 AM EDT (05:30 UTC), offset -1 day = October 31 at 05:30 UTC
  assertEquals(runs[0]?.toISOString(), "2025-10-31T05:30:00.000Z");

  // November 2 pattern match, runs November 1 at 1:30 AM EDT (05:30 UTC)
  assertEquals(runs[1]?.toISOString(), "2025-11-01T05:30:00.000Z");

  // November 3 pattern match, runs November 2 at 1:30 AM, which occurs twice: a fixed-time job
  // runs on the first occurrence, EDT (05:30 UTC)
  assertEquals(runs[2]?.toISOString(), "2025-11-02T05:30:00.000Z");
});

test("dayOffset should work across DST Spring Forward with positive offset", function () {
  // Europe/London: DST begins March 30, 2025 at 1:00 AM GMT -> 2:00 AM BST
  const scheduler = new Cron("0 0 1 * * *", { dayOffset: 1, timezone: "Europe/London" });

  // Start from March 28, 2025, after the run from the March 27 pattern match
  const march28 = new Date("2025-03-28T12:00:00Z");
  const runs = scheduler.nextRuns(3, march28);

  // March 28 pattern at 1:00 AM GMT (01:00 UTC), offset +1 day = March 29 at 01:00 UTC
  assertEquals(runs[0]?.toISOString(), "2025-03-29T01:00:00.000Z");

  // March 29 pattern match, runs March 30 at 1:00 AM, which doesn't exist: at the end of the
  // gap, 2:00 AM BST (01:00 UTC)
  assertEquals(runs[1]?.toISOString(), "2025-03-30T01:00:00.000Z");

  // March 30 pattern match, runs March 31 at 1:00 AM BST (00:00 UTC)
  assertEquals(runs[2]?.toISOString(), "2025-03-31T00:00:00.000Z");
});

test("dayOffset should work across DST Fall Back with positive offset", function () {
  // Europe/London: DST ends October 26, 2025 at 2:00 AM BST -> 1:00 AM GMT
  const scheduler = new Cron("0 0 1 * * *", { dayOffset: 1, timezone: "Europe/London" });

  // Start from October 25, 2025, after the run from the October 24 pattern match
  const oct25 = new Date("2025-10-25T00:00:00Z");
  const runs = scheduler.nextRuns(3, oct25);

  // October 25 pattern match, runs October 26 at 1:00 AM, which occurs twice: on the first
  // occurrence, BST (00:00 UTC)
  assertEquals(runs[0]?.toISOString(), "2025-10-26T00:00:00.000Z");

  // October 26 pattern match, runs October 27 at 1:00 AM GMT (01:00 UTC)
  assertEquals(runs[1]?.toISOString(), "2025-10-27T01:00:00.000Z");

  // October 27 pattern match, runs October 28 at 1:00 AM GMT (01:00 UTC)
  assertEquals(runs[2]?.toISOString(), "2025-10-28T01:00:00.000Z");
});

test("dayOffset multiple days across DST transition", function () {
  // Test a -3 day offset that crosses DST Spring Forward
  // America/Los_Angeles: DST begins March 9, 2025 at 2:00 AM -> 3:00 AM
  const scheduler = new Cron("0 0 15 * * *", { dayOffset: -3, timezone: "America/Los_Angeles" });

  // Start from March 8, 2025
  const march8 = new Date("2025-03-08T00:00:00Z");
  const next = scheduler.nextRun(march8);

  // March 11 pattern match, runs March 8 at the same wall clock time, 3:00 PM PST (23:00 UTC)
  assertEquals(next?.toISOString(), "2025-03-08T23:00:00.000Z");
});

test("dayOffset should maintain consistency across multiple DST transitions", function () {
  // Pattern: Every day at 2:00 AM with -1 day offset
  const scheduler = new Cron("0 0 2 * * *", { dayOffset: -1, timezone: "America/New_York" });

  // Get runs spanning both DST transitions in 2025
  const feb = new Date("2025-02-28T00:00:00Z");
  const runs = scheduler.nextRuns(15, feb);

  // Check that runs maintain daily spacing (24 hours in most cases, 23 or 25 during DST)
  for (let i = 1; i < runs.length; i++) {
    const diffHours = (runs[i].getTime() - runs[i - 1].getTime()) / (60 * 60 * 1000);
    // Allow for DST transitions causing 23 or 25 hour differences
    const isValidSpacing = diffHours === 24 || diffHours === 23 || diffHours === 25;
    assertEquals(
      isValidSpacing,
      true,
      `Run ${i} spacing should be 23-25 hours, got ${diffHours}`,
    );
  }
});

test("isRunning agrees with the scheduler when dayOffset moves the last run past the pattern", () => {
  const RealDate = Date;
  const now = RealDate.parse("2027-01-01T00:00:00.000Z");
  globalThis.Date = new Proxy(RealDate, {
    construct(target, args, newTarget) {
      return Reflect.construct(target, args.length === 0 ? [now] : args, newTarget);
    },
    get(target, property, receiver) {
      return property === "now" ? () => now : Reflect.get(target, property, receiver);
    },
  });

  // Last pattern match is 2026-12-31 12:00, which dayOffset moves to 2027-01-01 12:00
  const job = new Cron("0 0 12 31 12 * 2026", { timezone: "UTC", dayOffset: 1 }, () => {});
  try {
    assertEquals(job.isRunning(), true);
  } finally {
    job.stop();
    globalThis.Date = RealDate;
  }
});

test("dayOffset: run times are searched by the actual run time, never before the reference", function () {
  // First of the month at noon, run one day before: the last day of the previous month
  const job = new Cron("0 0 12 1 * *", { dayOffset: -1, utcOffset: 0 });
  const reference = new Date("2025-01-15T00:00:00.000Z");

  // The January 1 match runs December 31, which has passed, so the next run is January 31
  assertEquals(job.nextRun(reference)?.toISOString(), "2025-01-31T12:00:00.000Z");
  assertEquals(
    job.msToNext(reference),
    Date.parse("2025-01-31T12:00:00.000Z") - reference.getTime(),
  );
  assertEquals(job.enumerate(reference).next().value?.toISOString(), "2025-01-31T12:00:00.000Z");
  assertEquals(
    job.previousRuns(2, reference).map((d) => d.toISOString()),
    ["2024-12-31T12:00:00.000Z", "2024-11-30T12:00:00.000Z"],
  );
});

test("dayOffset: startAt and stopAt limit the actual run time", function () {
  const job = new Cron("0 0 12 1 * *", {
    dayOffset: -1,
    utcOffset: 0,
    startAt: "2025-01-31T12:00:00Z",
    stopAt: "2025-03-31T12:00:00Z",
  });
  assertEquals(
    job.nextRuns(5, new Date("2025-01-01T00:00:00Z")).map((d) => d.toISOString()),
    ["2025-01-31T12:00:00.000Z", "2025-02-28T12:00:00.000Z"],
  );
});

// Issue #499: dayOffset moves runs by calendar days, at the same wall clock time, and the DST
// rules apply on the day the job runs
const stockholm = (d: Date) =>
  d.toLocaleString("sv-SE", { timeZone: "Europe/Stockholm", timeZoneName: "short" });

test("dayOffset: same wall clock time on the run day across spring forward (#499)", function () {
  const job = new Cron("0 0 * * *", { timezone: "Europe/Stockholm", dayOffset: -1 });
  assertEquals(job.nextRuns(3, new Date("2025-03-28T11:00:00Z")).map(stockholm), [
    "2025-03-29 0:00:00 CET",
    "2025-03-30 0:00:00 CET",
    "2025-03-31 0:00:00 CEST",
  ]);
  assertEquals(job.previousRuns(3, new Date("2025-03-31T12:00:00Z")).map(stockholm), [
    "2025-03-31 0:00:00 CEST",
    "2025-03-30 0:00:00 CET",
    "2025-03-29 0:00:00 CET",
  ]);
});

test("dayOffset: same wall clock time on the run day across fall back (#499)", function () {
  const job = new Cron("0 0 * * *", { timezone: "Europe/Stockholm", dayOffset: -1 });
  assertEquals(job.nextRuns(2, new Date("2025-10-25T10:00:00Z")).map(stockholm), [
    "2025-10-26 0:00:00 CEST",
    "2025-10-27 0:00:00 CET",
  ]);
});

test("dayOffset: a fixed-time job in a gap on the run day runs at the end of the gap (#499)", function () {
  const job = new Cron("30 2 * * *", { timezone: "Europe/Stockholm", dayOffset: -1 });
  const runs = ["2025-03-29 2:30:00 CET", "2025-03-30 3:00:00 CEST", "2025-03-31 2:30:00 CEST"];
  assertEquals(job.nextRuns(3, new Date("2025-03-28T11:00:00Z")).map(stockholm), runs);
  assertEquals(
    job.previousRuns(3, new Date("2025-04-01T00:00:00Z")).map(stockholm),
    runs.slice().reverse(),
  );
});

test("dayOffset: a fixed-time job on a repeated time on the run day runs once (#499)", function () {
  const job = new Cron("30 2 * * *", { timezone: "Europe/Stockholm", dayOffset: 1 });
  assertEquals(job.nextRuns(3, new Date("2025-10-25T00:00:00Z")).map(stockholm), [
    "2025-10-25 2:30:00 CEST",
    "2025-10-26 2:30:00 CEST",
    "2025-10-27 2:30:00 CET",
  ]);
});

test("dayOffset: an interval job runs on both occurrences of a repeated time on the run day (#499)", function () {
  const job = new Cron("*/30 2 * * *", { timezone: "Europe/Stockholm", dayOffset: 1 });
  const runs = [
    "2025-10-26 2:00:00 CEST",
    "2025-10-26 2:30:00 CEST",
    "2025-10-26 2:00:00 CET",
    "2025-10-26 2:30:00 CET",
  ];
  assertEquals(job.nextRuns(4, new Date("2025-10-25T23:00:00Z")).map(stockholm), runs);
  assertEquals(
    job.previousRuns(4, new Date("2025-10-26T02:00:00Z")).map(stockholm),
    runs.slice().reverse(),
  );
});

test("dayOffset: an interval job skips times in a gap on the run day (#499)", function () {
  const job = new Cron("*/30 2 * * *", { timezone: "Europe/Stockholm", dayOffset: 1 });
  assertEquals(job.nextRuns(3, new Date("2025-03-29T01:00:00Z")).map(stockholm), [
    "2025-03-29 2:30:00 CET",
    "2025-03-31 2:00:00 CEST",
    "2025-03-31 2:30:00 CEST",
  ]);
});

test("dayOffset: match() still tests the pattern itself (#499)", function () {
  const job = new Cron("0 0 * * *", { timezone: "Europe/Stockholm", dayOffset: -1 });
  assertEquals(job.match(new Date("2025-03-29T23:00:00Z")), true); // 2025-03-30 00:00 CET
  assertEquals(job.match(new Date("2025-03-29T22:00:00Z")), false); // 2025-03-29 23:00 CET
});

test("dayOffset: a one-off date moves calendar days at the same wall clock time (#499)", function () {
  const job = new Cron("2025-03-28T12:00:00", { timezone: "Europe/Stockholm", dayOffset: 3 });
  assertEquals(
    job.nextRun(new Date("2025-03-01T00:00:00Z")) &&
      stockholm(job.nextRun(new Date("2025-03-01T00:00:00Z"))!),
    "2025-03-31 12:00:00 CEST",
  );
  assertEquals(job.previousRuns(1, new Date("2025-04-01T00:00:00Z")).map(stockholm), [
    "2025-03-31 12:00:00 CEST",
  ]);

  // A time that doesn't exist on the run day runs at the end of the gap
  const gap = new Cron("2025-03-29T02:30:00", { timezone: "Europe/Stockholm", dayOffset: 1 });
  assertEquals(gap.previousRuns(1, new Date("2025-04-01T00:00:00Z")).map(stockholm), [
    "2025-03-30 3:00:00 CEST",
  ]);
});

test("dayOffset: startAt and stopAt limit the actual run time across DST (#499)", function () {
  const job = new Cron("0 0 * * *", {
    timezone: "Europe/Stockholm",
    dayOffset: -1,
    startAt: "2025-03-30T00:00:00",
    stopAt: "2025-04-01T00:00:00",
  });
  assertEquals(job.nextRuns(5, new Date("2025-03-01T00:00:00Z")).map(stockholm), [
    "2025-03-30 0:00:00 CET",
    "2025-03-31 0:00:00 CEST",
  ]);
});

test("dayOffset: utcOffset moves calendar days at the same offset (#499)", function () {
  const job = new Cron("0 0 12 1 3 *", { utcOffset: 60, dayOffset: -1 });
  // Pattern match on March 1 2024 (leap year), runs February 29 at 12:00 +01:00
  assertEquals(
    job.nextRun(new Date("2024-01-01T00:00:00Z"))?.toISOString(),
    "2024-02-29T11:00:00.000Z",
  );
});
