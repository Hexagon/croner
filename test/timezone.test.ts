import { assertEquals, assertThrows } from "@std/assert";
import { test } from "@cross/test";
import { Cron } from "../src/croner.ts";

test("DST/Timezone", function () {
  let dayOne = new Date("2021-10-31T20:00:00"), // Last day of DST
    scheduler = new Cron("0 0 12 * * *", { timezone: "Etc/UTC", startAt: dayOne }),
    nextRun = scheduler.nextRun(); // Next run in local time

  // Do comparison
  assertEquals(nextRun?.getUTCHours(), 12);
});

test("Zero UTC offset", function () {
  let dayOne = new Date("2021-10-31T20:00:00"),
    scheduler = new Cron("0 0 12 * * *", { utcOffset: 0, startAt: dayOne }),
    nextRun = scheduler.nextRun(); // Next run in local time

  // Do comparison
  assertEquals(nextRun?.getUTCHours(), 12);
});

test("Neagtive UTC offset", function () {
  let dayOne = new Date("2021-10-31T20:00:00"),
    scheduler = new Cron("0 0 13 * * *", { utcOffset: -120, startAt: dayOne }),
    nextRun = scheduler.nextRun(); // Next run in local time

  // Do comparison
  assertEquals(nextRun?.getUTCHours(), 15);
});

test("Positive UTC offset", function () {
  let dayOne = new Date("2021-10-31T20:00:00"),
    scheduler = new Cron("0 0 13 * * *", { utcOffset: 480, startAt: dayOne }),
    nextRun = scheduler.nextRun(); // Next run in local time

  // Do comparison
  assertEquals(nextRun?.getUTCHours(), 5);
});

test("getTime should return expected difference with different timezones (now)", function () {
  let timeStockholm = new Cron("* * * * * *", { timezone: "Europe/Stockholm" }).nextRun()
      ?.getTime(),
    timeNewYork = new Cron("* * * * * *", { timezone: "America/New_York" }).nextRun()?.getTime();

  // The time right now should be the same in utc whether in new york or stockholm. Allow a 4 second difference.
  assertEquals(true, timeStockholm && timeStockholm >= (timeNewYork || 0) - 4000);
  assertEquals(true, timeStockholm && timeStockholm <= (timeNewYork || 0) + 4000);
});
test("getTime should return expected difference with different timezones (next 31st october)", function () {
  let refTime = new Date();
  refTime.setFullYear(2021);
  refTime.setMonth(8);

  let timeStockholm = new Cron("0 0 12 30 10 *", { timezone: "Europe/Stockholm" }).nextRun(refTime)
      ?.getTime(),
    timeNewYork = new Cron("0 0 12 30 10 *", { timezone: "America/New_York" }).nextRun(refTime)
      ?.getTime(),
    diff = ((timeNewYork || 0) - (timeStockholm || 0)) / 1000 / 3600;

  // The time when next sunday 1st november occur should be with 6 hours difference (seen from utc)
  assertEquals(diff, 6);
});

test("Should return expected time, date and weekday different timezones", function () {
  let refTime = new Date();
  refTime.setUTCFullYear(2022);
  refTime.setUTCDate(8);
  refTime.setUTCMonth(1);
  refTime.setUTCHours(12);

  let timeStockholm = new Cron("0 0 23 8 2 2", { timezone: "Europe/Stockholm" }).nextRun(refTime),
    timeNewYork = new Cron("0 0 23 8 2 2", { timezone: "America/New_York" }).nextRun(refTime);

  assertEquals(timeStockholm?.getUTCMonth(), 1);
  assertEquals(timeStockholm?.getUTCDate(), 8);
  assertEquals(timeStockholm?.getUTCHours(), 22);
  assertEquals(timeStockholm?.getUTCFullYear(), 2022);

  assertEquals(timeNewYork?.getUTCMonth(), 1);
  assertEquals(timeNewYork?.getUTCDate(), 9);
  assertEquals(timeNewYork?.getUTCHours(), 4);
  assertEquals(timeNewYork?.getUTCFullYear(), 2022);
});

test("getTime should return expected difference with different timezones (next 1st november)", function () {
  const reference = new Date("2026-01-01T00:00:00Z");
  let timeStockholm = new Cron("0 0 12 1 11 *", { timezone: "Europe/Stockholm" }).nextRun(reference)
      ?.getTime(),
    timeNewYork = new Cron("0 0 12 1 11 *", { timezone: "America/New_York" }).nextRun(reference)
      ?.getTime(),
    diff = ((timeNewYork || 0) - (timeStockholm || 0)) / 1000 / 3600;

  // November 1, 2026 has a 6-hour difference between Stockholm and New York.
  // Stockholm is UTC+1 (CET), New York is UTC-5 (EST after the November 1 transition).
  // 12:00 CET (11:00 UTC) vs 12:00 EST (17:00 UTC) = 6 hours
  assertEquals(diff, 6);
});

test("0 0 0 * * * with 365 iterations should return 365 days from now in America/New_York", function () {
  let startAt = new Date(Date.parse("2023-01-01T12:00:00.000Z")),
    scheduler = new Cron("0 0 0 * * *", { timezone: "America/New_York", startAt }),
    nextRun,
    prevRun = new Date(startAt.getTime()),
    iterations = 365,
    compareDay = new Date(startAt.getTime());

  compareDay.setUTCDate(compareDay.getUTCDate() + iterations);

  while (iterations-- > 0) {
    //@ts-ignore
    nextRun = scheduler.nextRun(prevRun), prevRun = nextRun;
  }

  // Set seconds, minutes and hours to 00:00:00 UTC, independent of the local timezone
  compareDay.setUTCMilliseconds(0);
  compareDay.setUTCSeconds(0);
  compareDay.setUTCMinutes(0);
  compareDay.setUTCHours(0);

  // Do comparison
  //@ts-ignore
  assertEquals(Math.abs(nextRun?.getTime() - compareDay.getTime()) < 13 * 60 * 60 * 1000, true);
});

test("0 30 2 * * * with 365 iterations should return 365 days from now in America/New_York", function () {
  let startAt = new Date(Date.parse("2023-01-01T12:00:00.000Z")),
    scheduler = new Cron("0 30 2 * * *", { timezone: "America/New_York", startAt }),
    nextRun,
    prevRun = new Date(startAt.getTime()),
    iterations = 365,
    compareDay = new Date(startAt.getTime());

  compareDay.setUTCDate(compareDay.getUTCDate() + iterations);

  while (iterations-- > 0) {
    //@ts-ignore
    nextRun = scheduler.nextRun(prevRun), prevRun = nextRun;
  }

  // Set seconds, minutes and hours to 00:00:00 UTC, independent of the local timezone
  compareDay.setUTCMilliseconds(0);
  compareDay.setUTCSeconds(0);
  compareDay.setUTCMinutes(0);
  compareDay.setUTCHours(0);

  // Do comparison
  //@ts-ignore
  assertEquals(Math.abs(nextRun?.getTime() - compareDay.getTime()) < 13 * 60 * 60 * 1000, true);
});

test("0 30 1 * * * with 365 iterations should return 365 days from now in America/New_York", function () {
  let startAt = new Date(Date.parse("2023-01-01T12:00:00.000Z")),
    scheduler = new Cron("0 30 1 * * *", { timezone: "America/New_York", startAt }),
    nextRun,
    prevRun = new Date(startAt.getTime()),
    iterations = 365,
    compareDay = new Date(startAt.getTime());

  compareDay.setUTCDate(compareDay.getUTCDate() + iterations);

  while (iterations-- > 0) {
    //@ts-ignore
    nextRun = scheduler.nextRun(prevRun), prevRun = nextRun;
  }

  // Set seconds, minutes and hours to 00:00:00 UTC, independent of the local timezone
  compareDay.setUTCMilliseconds(0);
  compareDay.setUTCSeconds(0);
  compareDay.setUTCMinutes(0);
  compareDay.setUTCHours(0);

  // Do comparison
  //@ts-ignore
  assertEquals(Math.abs(nextRun?.getTime() - compareDay.getTime()) < 13 * 60 * 60 * 1000, true);
});

test("0 30 2 * * * with 365 iterations should return 366 days from now in Europe/Berlin", function () {
  let startAt = new Date(Date.parse("2023-02-15T12:00:00.000Z")),
    scheduler = new Cron("0 30 2 * * *", { timezone: "Europe/Berlin", startAt }),
    prevRun = new Date(startAt.getTime()),
    nextRun,
    iterations = 365,
    compareDay = new Date(startAt.getTime());

  compareDay.setUTCDate(compareDay.getUTCDate() + iterations);

  while (iterations-- > 0) {
    nextRun = scheduler.nextRun(prevRun);
    //@ts-ignore
    prevRun = nextRun;
  }

  // Set seconds, minutes and hours to 00:00:00 UTC, independent of the local timezone
  compareDay.setUTCMilliseconds(0);
  compareDay.setUTCSeconds(0);
  compareDay.setUTCMinutes(0);
  compareDay.setUTCHours(0);

  // Do comparison
  //@ts-ignore
  assertEquals(Math.abs(nextRun?.getTime() - compareDay.getTime()) < 13 * 60 * 60 * 1000, true);
});

test("UTC timezone should not skip hours during local DST transitions (issue #284)", function () {
  // This test specifically addresses the bug where using UTC timezone on a system
  // with a local timezone that has DST transitions causes the next run calculation
  // to skip an hour. For example, with Australia/Sydney as local timezone, a UTC
  // cron job would skip from 02:00:00 GMT to 04:00:00 GMT on October 5, 2025
  // (when Sydney has a DST transition at 2 AM).

  const testjob = new Cron("0 0 * * * *", {
    paused: true,
    timezone: "UTC",
  });

  // Test the specific case from the bug report
  let nextRunDate = testjob.nextRun("2025-10-05T02:00:00Z");
  assertEquals(nextRunDate?.getTime(), 1759633200000); // Should be 03:00:00 GMT, not 04:00:00 GMT
  assertEquals(nextRunDate?.toUTCString(), "Sun, 05 Oct 2025 03:00:00 GMT");

  // Test multiple consecutive hours to ensure no hour is skipped
  const iterations = [
    {
      from: "2025-10-05T00:00:00Z",
      expected: 1759626000000,
      expectedStr: "Sun, 05 Oct 2025 01:00:00 GMT",
    },
    {
      from: "2025-10-05T01:00:00Z",
      expected: 1759629600000,
      expectedStr: "Sun, 05 Oct 2025 02:00:00 GMT",
    },
    {
      from: "2025-10-05T02:00:00Z",
      expected: 1759633200000,
      expectedStr: "Sun, 05 Oct 2025 03:00:00 GMT",
    },
    {
      from: "2025-10-05T03:00:00Z",
      expected: 1759636800000,
      expectedStr: "Sun, 05 Oct 2025 04:00:00 GMT",
    },
    {
      from: "2025-10-05T04:00:00Z",
      expected: 1759640400000,
      expectedStr: "Sun, 05 Oct 2025 05:00:00 GMT",
    },
  ];

  for (const iteration of iterations) {
    const next = testjob.nextRun(iteration.from);
    assertEquals(next?.getTime(), iteration.expected, `Failed for ${iteration.from}`);
    assertEquals(
      next?.toUTCString(),
      iteration.expectedStr,
      `Failed UTC string for ${iteration.from}`,
    );
  }

  // Cleanup - tests use paused: true so no timers are running
  testjob.stop();
});

test("DST Gap (Spring Forward) - fixed-time job runs when the clock has jumped forward", function () {
  // Croner deviates from OCPS 1.4 Section 4.3.1 (skip), and follows croner-rust and Vixie cron:
  // a fixed-time job in a DST gap runs at the first valid time after the gap, on the same day

  // America/New_York: March 9, 2025 at 2:00 AM EST -> 3:00 AM EDT
  // Times 2:00-2:59 AM don't exist
  const nyJob = new Cron("0 30 2 * * *", { paused: true, timezone: "America/New_York" });

  // When asking for next run on March 9 (before DST transition)
  const march9Next = nyJob.nextRun("2025-03-09T06:00:00Z"); // 1 AM EST on March 9

  // 2:30 AM doesn't exist, so it runs at 3:00 AM EDT = 2025-03-09T07:00:00.000Z
  assertEquals(march9Next?.toISOString(), "2025-03-09T07:00:00.000Z");

  // Verify it's 3 AM in local time
  const localHour = march9Next?.toLocaleString("en-US", {
    timeZone: "America/New_York",
    hour: "2-digit",
    hour12: false,
  });
  assertEquals(localHour, "03");
  nyJob.stop();
});

test("DST Gap (Spring Forward) - fixed-time job is skipped when the gap ends at midnight", function () {
  // America/Nuuk: March 30, 2024 at 23:00 -02:00 -> 00:00 -01:00 (March 31)
  // 23:30 doesn't exist and no valid time is left on March 30, so that day has no run (#466)
  const job = new Cron("30 23 * * *", { paused: true, timezone: "America/Nuuk" });
  const runs = job.nextRuns(3, "2024-03-30T01:00:00Z").map((d) => d.toISOString());
  assertEquals(runs, [
    "2024-03-30T01:30:00.000Z", // March 29 23:30 -02:00
    "2024-04-01T00:30:00.000Z", // March 31 23:30 -01:00
    "2024-04-02T00:30:00.000Z", // April 1 23:30 -01:00
  ]);
  job.stop();
});

test("OCPS 1.4 compliance: DST Overlap (Fall Back) - job should run once at first occurrence", function () {
  // OCPS 1.4 Section 4.3.1: When a scheduled time occurs twice due to DST overlap,
  // the job SHOULD run only once, at the first occurrence

  // America/New_York: November 2, 2025 at 2:00 AM EDT -> 1:00 AM EST
  // Times 1:00-1:59 AM occur twice (once in EDT, once in EST)
  const nyJob = new Cron("0 30 1 * * *", { paused: true, timezone: "America/New_York" });

  // First occurrence: 1:30 AM EDT = 2025-11-02T05:30:00.000Z
  const nov2First = nyJob.nextRun("2025-11-02T04:00:00Z"); // Midnight EST on Nov 2
  assertEquals(nov2First?.toISOString(), "2025-11-02T05:30:00.000Z");

  // After first occurrence, should skip to next day (not run again at 1:30 AM EST)
  const nov2After = nyJob.nextRun("2025-11-02T05:31:00Z"); // Just after first occurrence
  assertEquals(nov2After?.toISOString(), "2025-11-03T06:30:00.000Z"); // Next day at 1:30 AM EST

  // A fixed-time job never runs on the second occurrence, also when asked from within it
  const nov2Second = nyJob.nextRun("2025-11-02T06:00:00Z"); // During second occurrence window
  assertEquals(nov2Second?.toISOString(), "2025-11-03T06:30:00.000Z");
  nyJob.stop();
});

test("OCPS 1.4 compliance: Europe/London DST transitions", function () {
  // Spring Forward: March 30, 2025 at 1:00 AM GMT -> 2:00 AM BST
  const londonSpring = new Cron("0 30 1 * * *", { paused: true, timezone: "Europe/London" });

  const march30 = londonSpring.nextRun("2025-03-30T00:00:00Z");

  // 1:30 AM doesn't exist, so it runs at 2:00 AM BST = 2025-03-30T01:00:00.000Z
  assertEquals(march30?.toISOString(), "2025-03-30T01:00:00.000Z");
  londonSpring.stop();

  // Fall Back: October 26, 2025 at 2:00 AM BST -> 1:00 AM GMT
  const londonFall = new Cron("0 30 1 * * *", { paused: true, timezone: "Europe/London" });

  const oct26First = londonFall.nextRun("2025-10-26T00:00:00Z");

  // Should run at first occurrence: 1:30 AM BST = 2025-10-26T00:30:00.000Z
  assertEquals(oct26First?.toISOString(), "2025-10-26T00:30:00.000Z");

  // After first occurrence, should skip to next day
  const oct26After = londonFall.nextRun("2025-10-26T00:31:00Z");
  assertEquals(oct26After?.toISOString(), "2025-10-27T01:30:00.000Z");
  londonFall.stop();
});

test("Issue #286: Starting from DST gap should not cause rapid-fire execution", function () {
  // Issue #286: Croner was running every millisecond during DST fall back
  // America/Los_Angeles: November 2, 2025 at 2:00 AM PDT -> 1:00 AM PST

  const laJob = new Cron("* * * * *", { paused: true, timezone: "America/Los_Angeles" });

  // Test starting from within the DST overlap period (during first 1:00 AM)
  const start1 = "2025-11-02T08:00:00Z"; // 1:00 AM PDT (first occurrence)
  const next1 = laJob.nextRun(start1);
  const next2 = laJob.nextRun(new Date(next1!.getTime() + 1000).toISOString());

  // Runs should be 1 minute apart, not milliseconds apart
  const diffMs = next2!.getTime() - next1!.getTime();
  const diffMinutes = diffMs / (60 * 1000);

  // Check that the difference is approximately 1 minute (allowing small tolerance)
  assertEquals(
    Math.abs(diffMinutes - 1) < 0.01,
    true,
    `Expected ~1 minute between runs, got ${diffMinutes.toFixed(3)} minutes`,
  );

  // Test starting from the second occurrence (1:00 AM PST)
  const start2 = "2025-11-02T09:00:00Z"; // 1:00 AM PST (second occurrence)
  const next3 = laJob.nextRun(start2);
  const next4 = laJob.nextRun(new Date(next3!.getTime() + 1000).toISOString());

  const diffMs2 = next4!.getTime() - next3!.getTime();
  const diffMinutes2 = diffMs2 / (60 * 1000);

  assertEquals(
    Math.abs(diffMinutes2 - 1) < 0.01,
    true,
    `Expected ~1 minute between runs, got ${diffMinutes2.toFixed(3)} minutes`,
  );

  // Test spanning the DST transition
  const start3 = "2025-11-02T08:58:00Z"; // 1:58 AM PDT, just before transition
  const runs: Date[] = [];
  let current = start3;

  for (let i = 0; i < 5; i++) {
    const next = laJob.nextRun(current);
    if (next) {
      runs.push(next);
      current = new Date(next.getTime() + 1000).toISOString();
    }
  }

  // Verify we got 5 runs
  assertEquals(runs.length, 5, "Should get 5 runs");

  // First run should be 1:59 AM PDT (1 minute from start)
  assertEquals(runs[0].toISOString(), "2025-11-02T08:59:00.000Z");

  // Second run should be the very next UTC minute (09:00Z),
  // which locally corresponds to 1:00 AM PST after the fall-back from PDT.
  assertEquals(runs[1].toISOString(), "2025-11-02T09:00:00.000Z");

  // Subsequent runs should be 1 minute apart
  for (let i = 2; i < runs.length; i++) {
    const diff = (runs[i].getTime() - runs[i - 1].getTime()) / (60 * 1000);
    assertEquals(
      Math.abs(diff - 1) < 0.01,
      true,
      `Run ${i} should be ~1 minute after run ${i - 1}, got ${diff.toFixed(3)} minutes`,
    );
  }
  laJob.stop();
});

test("DST fall-back should not cause scheduling gap with per-second cron", function () {
  // Europe/Vienna: October 26, 2025 at 3:00 AM CEST -> 2:00 AM CET
  // A per-second cron should not have a gap at the transition
  const job = new Cron("* * * * * *", { paused: true, timezone: "Europe/Vienna" });

  // Start just before DST transition: 2:59:58 CEST = 00:59:58 UTC
  let current: string | Date = "2025-10-26T00:59:58.000Z";
  const runs: Date[] = [];

  for (let i = 0; i < 7; i++) {
    const next = job.nextRun(current);
    if (next) {
      runs.push(next);
      current = new Date(next.getTime());
    }
  }

  assertEquals(runs.length, 7, "Should get 7 runs");

  // Every run should be exactly 1 second apart
  for (let i = 1; i < runs.length; i++) {
    const diff = runs[i].getTime() - runs[i - 1].getTime();
    assertEquals(
      diff,
      1000,
      `Run ${i + 1} should be 1s after run ${i}, got ${diff}ms (${runs[i - 1].toISOString()} -> ${
        runs[i].toISOString()
      })`,
    );
  }

  // Verify the transition happened correctly:
  // Run 1: 2:59:59 CEST (00:59:59 UTC)
  assertEquals(runs[0].toISOString(), "2025-10-26T00:59:59.000Z");
  // Run 2: 2:00:00 CET second occurrence (01:00:00 UTC) - enters the overlap period
  assertEquals(runs[1].toISOString(), "2025-10-26T01:00:00.000Z");

  job.stop();
});

test("DST fall-back should not skip 30-minute overlap with per-second cron", function () {
  const job = new Cron("* * * * * *", { paused: true, timezone: "Australia/Lord_Howe" });
  const next = job.nextRun(new Date("2026-04-04T14:59:59.000Z"));

  assertEquals(next?.toISOString(), "2026-04-04T15:00:00.000Z");
});

test("DST fall-back should not cause scheduling gap with per-minute cron", function () {
  // Europe/Vienna: October 26, 2025 at 3:00 AM CEST -> 2:00 AM CET
  const job = new Cron("* * * * *", { paused: true, timezone: "Europe/Vienna" });

  // Start at 2:58:00 CEST = 00:58:00 UTC
  let current: string | Date = "2025-10-26T00:58:00.000Z";
  const runs: Date[] = [];

  for (let i = 0; i < 5; i++) {
    const next = job.nextRun(current);
    if (next) {
      runs.push(next);
      current = new Date(next.getTime());
    }
  }

  assertEquals(runs.length, 5, "Should get 5 runs");

  // All runs should be exactly 60 seconds apart
  for (let i = 1; i < runs.length; i++) {
    const diff = runs[i].getTime() - runs[i - 1].getTime();
    assertEquals(
      diff,
      60000,
      `Run ${i + 1} should be 60s after run ${i}, got ${diff}ms`,
    );
  }

  // Run 1: 2:59:00 CEST (00:59:00 UTC)
  assertEquals(runs[0].toISOString(), "2025-10-26T00:59:00.000Z");
  // Run 2: 2:00:00 CET second occurrence (01:00:00 UTC)
  assertEquals(runs[1].toISOString(), "2025-10-26T01:00:00.000Z");

  job.stop();
});

test("DST fall-back msToNext should not return large values at transition", function () {
  // Europe/Vienna: October 26, 2025 at 3:00 AM CEST -> 2:00 AM CET
  const job = new Cron("* * * * * *", { paused: true, timezone: "Europe/Vienna" });

  // At the exact transition point: 2:59:59 CEST = 00:59:59 UTC
  const ms = job.msToNext(new Date("2025-10-26T00:59:59.000Z"));
  assertEquals(ms, 1000, "msToNext should be 1000ms at DST transition");

  // During the second occurrence: 2:00:30 CET = 01:00:30 UTC
  const ms2 = job.msToNext(new Date("2025-10-26T01:00:30.000Z"));
  assertEquals(ms2, 1000, "msToNext should be 1000ms during second occurrence");

  job.stop();
});

test("msToNext with an ISO string should read it in the job timezone", function () {
  // Two zones, so the test fails on any host timezone if the string is read as local time
  const tokyo = new Cron("* * * * *", { paused: true, timezone: "Asia/Tokyo" });
  const newYork = new Cron("* * * * *", { paused: true, timezone: "America/New_York" });
  const offset = new Cron("* * * * *", { paused: true, utcOffset: 540 });
  const utcOffsetZero = new Cron("0 0 3 * * *", { paused: true, utcOffset: 0 });

  assertEquals(tokyo.msToNext("2026-01-01T00:00:00"), 60000);
  assertEquals(newYork.msToNext("2026-01-01T00:00:00"), 60000);
  assertEquals(offset.msToNext("2026-01-01T00:00:00"), 60000);
  assertEquals(utcOffsetZero.msToNext("2026-03-08T01:59:59Z"), 3601000);
});

test("An ISO string should keep its time when the host timezone skips it (DST gap)", function () {
  // The first two strings are in the spring forward gap of a host timezone CI runs in
  // (America/New_York, Australia/Adelaide), the third in the gap of most European timezones.
  // All three exist in the job timezone
  for (const str of ["2025-03-09T02:30:00", "2025-10-05T02:30:00", "2025-03-30T02:30:00"]) {
    const utc = new Date(str + "Z");
    const tokyo = new Date(utc.getTime() - 9 * 3600000);

    assertEquals(
      new Cron(str, { timezone: "Asia/Tokyo" }).getOnce()?.toISOString(),
      tokyo.toISOString(),
    );
    assertEquals(new Cron(str, { utcOffset: 0 }).getOnce()?.toISOString(), utc.toISOString());
    assertEquals(new Cron("0 30 2 * * *", { timezone: "Etc/UTC" }).match(str), true);
    assertEquals(
      new Cron("0 * * * * *", { timezone: "Etc/UTC" }).nextRun(str)?.toISOString(),
      new Date(utc.getTime() + 60000).toISOString(),
    );
  }
});

test("A space or a lowercase t between date and time should keep the time in a host DST gap", function () {
  // 02:30 on 2026-03-08 is in the spring forward gap of America/New_York, 02:30 on 2026-10-04
  // in the gap of Australia/Adelaide. Both exist in Asia/Tokyo
  for (const day of ["2026-03-08", "2026-10-04"]) {
    const expected = new Date(Date.parse(day + "T02:30:00Z") - 9 * 3600000 + 30 * 60000);
    for (const str of [day + " 02:30:00", day + "t02:30:00", day + "T02:30:00"]) {
      assertEquals(
        new Cron("0 * * * *", { timezone: "Asia/Tokyo" }).nextRun(str)?.toISOString(),
        expected.toISOString(),
      );
    }
  }
});

test("An ISO string ending in a lowercase z should be read as UTC, like Z", function () {
  // RFC 3339 allows a lowercase z, and Date.parse reads it as UTC. Two zones and two offsets,
  // so the test fails on any host timezone if the string is read as local time
  for (
    const options of [
      { timezone: "Asia/Tokyo" },
      { timezone: "America/New_York" },
      { utcOffset: 540 },
      { utcOffset: -300 },
    ]
  ) {
    for (const str of ["2026-01-01T10:00:00z", "2026-01-01T10:00:00Z"]) {
      assertEquals(new Cron(str, options).getOnce()?.toISOString(), "2026-01-01T10:00:00.000Z");
      assertEquals(
        new Cron("0 0 * * * *", { paused: true, ...options }).nextRun(str)?.toISOString(),
        "2026-01-01T11:00:00.000Z",
      );
    }
  }
});

test("A date string without a time should be read as 00:00:00, whatever the host timezone", function () {
  const startAt = "2016-12-01";
  const ref = new Date("2016-11-01T00:00:00Z");
  const inZone = new Cron("0 0 * * * *", { timezone: "Europe/Stockholm", startAt });
  const inOffset = new Cron("0 0 * * * *", { utcOffset: 120, startAt });
  const local = new Cron("0 0 * * * *", { startAt });

  // In the job timezone when there is one
  assertEquals(inZone.nextRun(ref)?.toISOString(), "2016-11-30T23:00:00.000Z");
  assertEquals(inOffset.nextRun(ref)?.toISOString(), "2016-11-30T22:00:00.000Z");
  // In local time when there is none
  assertEquals(local.nextRun(new Date(2016, 10, 1))?.getTime(), new Date(2016, 11, 1).getTime());
});
