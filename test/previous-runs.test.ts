import { assertEquals } from "@std/assert";
import { Cron } from "../src/croner.ts";
import { test } from "@cross/test";

test("previousRuns() should return empty array when n is 0", () => {
  const job = new Cron("0 0 * * *");
  const runs = job.previousRuns(0);
  assertEquals(runs.length, 0);
});

test("previousRuns() should return previous scheduled times", () => {
  // Create a job that runs every minute
  const job = new Cron("* * * * *");

  // Get 5 previous runs from a reference date
  const referenceDate = new Date("2024-01-01T12:00:00Z");
  const runs = job.previousRuns(5, referenceDate);

  assertEquals(runs.length, 5);

  // Verify they're in reverse chronological order (most recent first)
  assertEquals(runs[0].toISOString(), "2024-01-01T11:59:00.000Z");
  assertEquals(runs[1].toISOString(), "2024-01-01T11:58:00.000Z");
  assertEquals(runs[2].toISOString(), "2024-01-01T11:57:00.000Z");
  assertEquals(runs[3].toISOString(), "2024-01-01T11:56:00.000Z");
  assertEquals(runs[4].toISOString(), "2024-01-01T11:55:00.000Z");
});

test("previousRuns() should work with hourly pattern", () => {
  // Create a job that runs at minute 30 of every hour
  const job = new Cron("30 * * * *", { timezone: "UTC" });

  const referenceDate = new Date("2024-01-01T12:45:00Z");
  const runs = job.previousRuns(3, referenceDate);

  assertEquals(runs.length, 3);
  assertEquals(runs[0].toISOString(), "2024-01-01T12:30:00.000Z");
  assertEquals(runs[1].toISOString(), "2024-01-01T11:30:00.000Z");
  assertEquals(runs[2].toISOString(), "2024-01-01T10:30:00.000Z");
});

test("previousRuns() should work with daily pattern", () => {
  // Create a job that runs at 9:00 AM every day
  const job = new Cron("0 9 * * *", { utcOffset: 0 });

  const referenceDate = new Date("2024-01-05T15:00:00Z");
  const runs = job.previousRuns(3, referenceDate);

  assertEquals(runs.length, 3);
  assertEquals(runs[0].toISOString(), "2024-01-05T09:00:00.000Z");
  assertEquals(runs[1].toISOString(), "2024-01-04T09:00:00.000Z");
  assertEquals(runs[2].toISOString(), "2024-01-03T09:00:00.000Z");
});

test("previousRuns() should work with weekly pattern", () => {
  // Create a job that runs every Monday at 10:00 AM
  const job = new Cron("0 10 * * 1", { utcOffset: 0 });

  // Reference is Wednesday, Jan 10, 2024
  const referenceDate = new Date("2024-01-10T15:00:00Z");
  const runs = job.previousRuns(3, referenceDate);

  assertEquals(runs.length, 3);
  assertEquals(runs[0].toISOString(), "2024-01-08T10:00:00.000Z"); // Monday Jan 8
  assertEquals(runs[1].toISOString(), "2024-01-01T10:00:00.000Z"); // Monday Jan 1
  assertEquals(runs[2].toISOString(), "2023-12-25T10:00:00.000Z"); // Monday Dec 25
});

test("previousRuns() should work with complex patterns", () => {
  // Every 5 minutes
  const job = new Cron("*/5 * * * *");

  const referenceDate = new Date("2024-01-01T12:30:00Z");
  const runs = job.previousRuns(4, referenceDate);

  assertEquals(runs.length, 4);
  assertEquals(runs[0].toISOString(), "2024-01-01T12:25:00.000Z");
  assertEquals(runs[1].toISOString(), "2024-01-01T12:20:00.000Z");
  assertEquals(runs[2].toISOString(), "2024-01-01T12:15:00.000Z");
  assertEquals(runs[3].toISOString(), "2024-01-01T12:10:00.000Z");
});

test("previousRuns() should work with interval option", () => {
  // Every second with 10 second interval
  const job = new Cron("* * * * * *", { interval: 10 });

  const referenceDate = new Date("2024-01-01T12:00:45Z");
  const runs = job.previousRuns(3, referenceDate);

  assertEquals(runs.length, 3);
  // With interval 10, from :45 we go back to :35, :25, :15
  assertEquals(runs[0].toISOString(), "2024-01-01T12:00:35.000Z");
  assertEquals(runs[1].toISOString(), "2024-01-01T12:00:25.000Z");
  assertEquals(runs[2].toISOString(), "2024-01-01T12:00:15.000Z");
});

test("previousRuns() with startAt and interval returns the runs counted from startAt", () => {
  const options = { startAt: "2026-06-01T01:00:00Z", interval: 7200, utcOffset: 0 };
  const job = new Cron("0 * * * *", options);
  const iso = (runs: Date[]) => runs.map((run) => run.toISOString());

  // Runs at 01:00, 03:00, 05:00, 07:00 ...
  const runs = ["07", "05", "03", "01"].map((hour) => `2026-06-01T${hour}:00:00.000Z`);
  assertEquals(iso(job.previousRuns(10, "2026-06-01T07:30:00Z")), runs);
  assertEquals(iso(job.previousRuns(10, "2026-06-01T08:30:00Z")), runs);
  // A run at the reference is not before it, and one earlier in the same second is
  assertEquals(iso(job.previousRuns(10, "2026-06-01T07:00:00Z")), runs.slice(1));
  assertEquals(iso(job.previousRuns(10, "2026-06-01T07:00:00.500Z")), runs);

  // The result does not depend on earlier searches
  assertEquals(iso(job.previousRuns(2, "2026-06-01T08:30:00Z")), runs.slice(0, 2));
  assertEquals(iso(job.previousRuns(3, "2026-06-01T08:30:00Z")), runs.slice(0, 3));
  assertEquals(iso(job.previousRuns(1, "2026-06-01T04:00:00Z")), runs.slice(2, 3));
  assertEquals(job.nextRun("2026-06-01T04:00:00Z")?.toISOString(), runs[1]);
  assertEquals(job.previousRuns(1, "2026-06-01T01:00:00Z"), []);
  assertEquals(job.previousRuns(0, "2026-06-01T08:30:00Z"), []);

  const stopped = new Cron("0 * * * *", { ...options, stopAt: "2026-06-01T05:00:00Z" });
  assertEquals(iso(stopped.previousRuns(10, "2026-06-01T08:30:00Z")), runs.slice(2));
});

test("previousRuns() with startAt and interval mirrors nextRuns() across a DST change", () => {
  // 02:00 to 03:00 repeats on 2026-10-25
  const job = new Cron("*/20 * * * *", {
    startAt: "2026-10-25T00:10:00",
    interval: 3000,
    timezone: "Europe/Stockholm",
  });
  const next = job.nextRuns(8, "2026-10-24T12:00:00");
  assertEquals(job.previousRuns(8, new Date(next[7].getTime() + 1000)), next.reverse());
});

test("previousRuns() should work with day of month patterns", () => {
  // Run on the 1st and 15th of every month at noon
  const job = new Cron("0 12 1,15 * *", { utcOffset: 0 });

  const referenceDate = new Date("2024-02-20T15:00:00Z");
  const runs = job.previousRuns(4, referenceDate);

  assertEquals(runs.length, 4);
  assertEquals(runs[0].toISOString(), "2024-02-15T12:00:00.000Z");
  assertEquals(runs[1].toISOString(), "2024-02-01T12:00:00.000Z");
  assertEquals(runs[2].toISOString(), "2024-01-15T12:00:00.000Z");
  assertEquals(runs[3].toISOString(), "2024-01-01T12:00:00.000Z");
});

test("previousRuns() should work with last day of month (L)", () => {
  // Run on the last day of every month
  const job = new Cron("0 0 L * *", { utcOffset: 0 });

  const referenceDate = new Date("2024-03-15T12:00:00Z");
  const runs = job.previousRuns(3, referenceDate);

  assertEquals(runs.length, 3);
  assertEquals(runs[0].toISOString(), "2024-02-29T00:00:00.000Z"); // 2024 is a leap year
  assertEquals(runs[1].toISOString(), "2024-01-31T00:00:00.000Z");
  assertEquals(runs[2].toISOString(), "2023-12-31T00:00:00.000Z");
});

test("previousRuns() should work with nth weekday patterns", () => {
  // Run on the 2nd Monday of every month
  const job = new Cron("0 0 * * 1#2", { utcOffset: 0 });

  const referenceDate = new Date("2024-02-20T12:00:00Z");
  const runs = job.previousRuns(3, referenceDate);

  assertEquals(runs.length, 3);
  assertEquals(runs[0].toISOString(), "2024-02-12T00:00:00.000Z"); // 2nd Monday of Feb 2024
  assertEquals(runs[1].toISOString(), "2024-01-08T00:00:00.000Z"); // 2nd Monday of Jan 2024
  assertEquals(runs[2].toISOString(), "2023-12-11T00:00:00.000Z"); // 2nd Monday of Dec 2023
});

test("previousRuns() should work with last weekday of month (L)", () => {
  // Run on the last Friday of every month
  const job = new Cron("0 0 * * 5L", { utcOffset: 0 });

  const referenceDate = new Date("2024-03-01T12:00:00Z");
  const runs = job.previousRuns(3, referenceDate);

  assertEquals(runs.length, 3);
  assertEquals(runs[0].toISOString(), "2024-02-23T00:00:00.000Z"); // Last Friday of Feb 2024
  assertEquals(runs[1].toISOString(), "2024-01-26T00:00:00.000Z"); // Last Friday of Jan 2024
  assertEquals(runs[2].toISOString(), "2023-12-29T00:00:00.000Z"); // Last Friday of Dec 2023
});

test("previousRuns() should work with timezone", () => {
  // Run at 9 AM in New York timezone
  const job = new Cron("0 9 * * *", { timezone: "America/New_York" });

  const referenceDate = new Date("2024-01-03T15:00:00Z"); // 10 AM EST
  const runs = job.previousRuns(2, referenceDate);

  assertEquals(runs.length, 2);
  // 9 AM EST = 2 PM UTC (in winter)
  assertEquals(runs[0].toISOString(), "2024-01-03T14:00:00.000Z");
  assertEquals(runs[1].toISOString(), "2024-01-02T14:00:00.000Z");
});

test("previousRuns() with stopAt should not return runs after stopAt", () => {
  const stopDate = new Date("2024-01-01T12:00:00Z");
  const job = new Cron("* * * * *", { stopAt: stopDate });

  // Reference after stopAt - should get runs up to (but possibly not including) stopAt
  const referenceDate = new Date("2024-01-01T14:00:00Z");
  const runs = job.previousRuns(3, referenceDate);

  assertEquals(runs.length, 3);
  // Note: Similar to startAt, stopAt may not be included due to how nextRuns works
  assertEquals(runs[0].toISOString(), "2024-01-01T11:59:00.000Z");
  assertEquals(runs[1].toISOString(), "2024-01-01T11:58:00.000Z");
  assertEquals(runs[2].toISOString(), "2024-01-01T11:57:00.000Z");
});

test("previousRuns() counts interval from the reference even after stopAt", () => {
  const job = new Cron("0 0 0 1 1 * 2026", {
    utcOffset: 0,
    interval: 5,
    stopAt: "2026-01-01T00:00:01Z",
  });
  // Midnight is before stopAt and exactly five seconds before the first reference.
  assertEquals(job.previousRuns(1, "2026-01-01T00:00:05Z"), [new Date("2026-01-01T00:00:00Z")]);
  assertEquals(job.previousRuns(1, "2026-01-01T00:00:04Z"), []);
});

test("previousRuns() keeps stopAt exclusive and spaces earlier runs by interval", () => {
  const job = new Cron("* * * * * *", {
    utcOffset: 0,
    interval: 5,
    stopAt: "2026-01-01T00:00:10Z",
  });
  assertEquals(job.previousRuns(2, "2026-01-01T00:00:20Z"), [
    new Date("2026-01-01T00:00:09Z"),
    new Date("2026-01-01T00:00:04Z"),
  ]);
});

test("previousRuns() should work with dayOffset option", () => {
  // Run on the 1st of every month, but offset by +1 day
  const job = new Cron("0 0 1 * *", { dayOffset: 1, utcOffset: 0 });

  const referenceDate = new Date("2024-03-15T12:00:00Z");
  const runs = job.previousRuns(3, referenceDate);

  assertEquals(runs.length, 3);
  // Base dates would be 1st of each month, but offset by +1 day = 2nd
  assertEquals(runs[0].toISOString(), "2024-03-02T00:00:00.000Z");
  assertEquals(runs[1].toISOString(), "2024-02-02T00:00:00.000Z");
  assertEquals(runs[2].toISOString(), "2024-01-02T00:00:00.000Z");
});

test("previousRuns() should handle patterns spanning year boundaries", () => {
  const job = new Cron("0 0 31 12 *", { utcOffset: 0 }); // December 31st
  const referenceDate = new Date("2024-01-15T12:00:00Z");
  const runs = job.previousRuns(3, referenceDate);
  assertEquals(runs.length, 3);
  assertEquals(runs[0].toISOString(), "2023-12-31T00:00:00.000Z");
  assertEquals(runs[1].toISOString(), "2022-12-31T00:00:00.000Z");
  assertEquals(runs[2].toISOString(), "2021-12-31T00:00:00.000Z");
});

test("previousRuns() works independently of job execution", () => {
  // Create a paused job that never executes
  const job = new Cron("0 0 * * *", { paused: true, utcOffset: 0 });

  const referenceDate = new Date("2024-01-05T12:00:00Z");
  const runs = job.previousRuns(3, referenceDate);

  // Should still return scheduled times even though job never ran
  assertEquals(runs.length, 3);
  assertEquals(runs[0].toISOString(), "2024-01-05T00:00:00.000Z");
  assertEquals(runs[1].toISOString(), "2024-01-04T00:00:00.000Z");
  assertEquals(runs[2].toISOString(), "2024-01-03T00:00:00.000Z");
});

test("previousRuns() with one-off schedule returns single date if before reference", () => {
  const scheduleDate = new Date("2024-01-01T12:00:00Z");
  const job = new Cron(scheduleDate);

  const referenceDate = new Date("2024-01-02T12:00:00Z");
  const runs = job.previousRuns(5, referenceDate);

  // Should only return the one scheduled time
  assertEquals([runs.length, runs[0].toISOString()], [1, "2024-01-01T12:00:00.000Z"]);
});

test("previousRuns() with one-off schedule returns nothing if after reference", () => {
  const scheduleDate = new Date("2024-01-05T12:00:00Z");
  const job = new Cron(scheduleDate);

  const referenceDate = new Date("2024-01-01T12:00:00Z");
  const runs = job.previousRuns(5, referenceDate);

  // Should return nothing since scheduled time is in the future
  assertEquals(runs.length, 0);
});

test("previousRuns() with one-off schedule returns nothing if before startAt", () => {
  const job = new Cron("2026-01-01T00:00:00Z", { paused: true, startAt: "2026-02-01T00:00:00Z" });

  // The job never runs, as nextRun() says
  assertEquals(job.nextRun(new Date("2025-12-01T00:00:00Z")), null);
  assertEquals(job.previousRuns(1, new Date("2026-06-01T00:00:00Z")), []);

  // With dayOffset, the run is on startAt
  const shifted = new Cron("2026-01-01T00:00:00Z", {
    paused: true,
    startAt: "2026-02-01T00:00:00Z",
    timezone: "Etc/UTC",
    dayOffset: 31,
  });
  assertEquals(
    shifted.nextRun(new Date("2025-12-01T00:00:00Z"))?.toISOString(),
    "2026-02-01T00:00:00.000Z",
  );
  assertEquals(
    shifted.previousRuns(1, new Date("2026-06-01T00:00:00Z")).map((d) => d.toISOString()),
    ["2026-02-01T00:00:00.000Z"],
  );
});

test("previousRuns() with one-off schedule in the same second as startAt", () => {
  const reference = new Date("2026-06-11T00:00:00Z");
  for (const tz of [{}, { utcOffset: 60 }]) {
    for (const startAt of ["2026-06-10T12:00:00.300Z", new Date("2026-06-10T12:00:00.300Z")]) {
      const label = `${JSON.stringify(tz)} ${String(startAt)}`;
      const previous = (date: string) =>
        new Cron(date, { ...tz, paused: true, startAt }).previousRuns(1, reference)
          .map((d) => d.toISOString());
      assertEquals(previous("2026-06-10T12:00:00.700Z"), ["2026-06-10T12:00:00.700Z"], label);
      assertEquals(previous("2026-06-10T12:00:00.300Z"), ["2026-06-10T12:00:00.300Z"], label);
      assertEquals(previous("2026-06-10T12:00:00.299Z"), [], label);
    }
  }
});

test("previousRuns() should work when the matching months are shorter than 31 days", () => {
  const referenceDate = new Date("2026-10-16T12:00:00Z");

  const april = new Cron("0 9 * 4 *", { timezone: "UTC" }).previousRuns(2, referenceDate);
  assertEquals(april.map((d) => d.toISOString()), [
    "2026-04-30T09:00:00.000Z",
    "2026-04-29T09:00:00.000Z",
  ]);

  const november = new Cron("0 0 * 11 *", { timezone: "UTC" }).previousRuns(1, referenceDate);
  assertEquals(november[0].toISOString(), "2025-11-30T00:00:00.000Z");
});

test("previousRuns() should find previous leap days", () => {
  const job = new Cron("0 0 29 2 *", { timezone: "UTC" });
  const runs = job.previousRuns(2, new Date("2026-10-16T12:00:00Z"));

  assertEquals(runs.map((d) => d.toISOString()), [
    "2024-02-29T00:00:00.000Z",
    "2020-02-29T00:00:00.000Z",
  ]);
});

test("previousRuns() and nextRun() count a long time from startAt with interval", () => {
  // The runs repeat every day, so most of the year is skipped rather than walked
  const options = {
    timezone: "Europe/Stockholm",
    startAt: "2025-12-23T00:00:00",
    interval: 300,
    paused: true,
  };
  const reference = new Date("2026-12-23T00:00:00Z");
  const job = new Cron("* * * * *", options);
  assertEquals(job.previousRuns(3, reference).map((d) => d.toISOString()), [
    "2026-12-22T23:55:00.000Z",
    "2026-12-22T23:50:00.000Z",
    "2026-12-22T23:45:00.000Z",
  ]);
  assertEquals(
    new Cron("* * * * *", options).nextRun(reference)?.toISOString(),
    "2026-12-23T00:05:00.000Z",
  );
});

test("previousRuns() and nextRun() with interval give the same runs when skipping repeated days", () => {
  // A year field stops the skipping, as the matches no longer repeat every day or week
  const references = [
    "2026-03-29T01:07:00Z",
    "2026-04-10T12:00:00Z",
    "2026-10-25T00:59:30Z",
    "2026-11-05T12:00:00Z",
  ];
  const cases: [string, Record<string, unknown>][] = [
    ["0 */7 1-5 * * *", { timezone: "Europe/Stockholm", interval: 600 }],
    ["*/13 * 0-12 * * *", { timezone: "America/New_York", interval: 3601 }],
    ["0 */5 6-8 * * 1-5", { timezone: "Australia/Lord_Howe", interval: 900 }],
    ["0 30 * * * *", { timezone: "Europe/Stockholm", interval: 5400, dayOffset: 1 }],
    ["0 0 1,2,3 * * *", { timezone: "Europe/Stockholm", interval: 7200, dayOffset: -1 }],
    // Across a DST change the runs move to the odd hours, so they must not be skipped over it
    ["0 0 */2 * * *", { timezone: "Europe/Stockholm", interval: 10801 }],
  ];
  for (const [pattern, options] of cases) {
    // New jobs for each call, as a job continues from the runs an earlier call found
    const job = (year = "") =>
      new Cron(pattern + year, { ...options, startAt: "2026-02-10T03:17:00", paused: true });
    for (const reference of references) {
      const label = `${pattern} ${JSON.stringify(options)} ${reference}`;
      const date = new Date(reference);
      const walking = job(" 2000-2100");
      const runs = walking.previousRuns(400, date).map((d) => d.toISOString());
      const previous = (n: number) => job().previousRuns(n, date).map((d) => d.toISOString());
      assertEquals(previous(3), runs.slice(0, 3), label);
      assertEquals(previous(400), runs, label);
      // The walking job continues from the runs it found, which are the same
      assertEquals(job().nextRun(date)?.toISOString(), walking.nextRun(date)?.toISOString(), label);
    }
  }
});

test("previousRuns() with startAt and interval skips repeating minutes when the reference is after the active hours", () => {
  // The skip within an hour or day must keep enough runs before its end. The reference is in the
  // hours without matches, so the last runs are the ones before them.
  const cases: [string, Record<string, unknown>, string, number][] = [
    ["0 * 9-17 * * *", { timezone: "UTC", interval: 90 }, "2026-06-10T20:00:00Z", 5],
    [
      "0 * 9-17 * * 1-5",
      { timezone: "Europe/Stockholm", interval: 120 },
      "2026-06-13T12:00:00Z",
      10,
    ],
    ["* * 2-4 * * *", { timezone: "UTC", interval: 2 }, "2025-09-10T20:00:00Z", 3],
  ];
  for (const [pattern, options, reference, n] of cases) {
    const label = `${pattern} ${JSON.stringify(options)} ${reference}`;
    const job = (year = "") =>
      new Cron(pattern + year, { ...options, startAt: "2025-06-10T00:00:00Z", paused: true });
    const date = new Date(reference);
    // A year field turns off the skipping, so that job walks every run
    const runs = job(" 2000-2100").previousRuns(n, date).map((d) => d.toISOString());
    const skipping = job();
    const internal = skipping as unknown as { _findOccurrence: (...args: unknown[]) => unknown };
    const find = internal._findOccurrence.bind(skipping);
    let searches = 0;
    internal._findOccurrence = (...args: unknown[]) => {
      searches++;
      return find(...args);
    };
    assertEquals(skipping.previousRuns(n, date).map((d) => d.toISOString()), runs, label);
    assertEquals(runs.length, n, label);
    assertEquals(searches < 50_000, true, `${label}: ${searches} searches`);
  }
});

for (
  const [pattern, last, next] of [
    ["*/10 */5 8-17 * * MON-FRI", "15:30", "15:35"],
    ["*/10 0-29 8-17 * * MON-FRI", "15:29", "16:00"],
  ]
) {
  test(`the interval walk skips repeated runs within working hours for ${pattern}`, () => {
    const startAt = "2026-11-24T00:00:00";
    const date = new Date("2026-12-24T15:31:13Z");
    const options = { timezone: "Europe/Stockholm", interval: 17, startAt };
    const job = new Cron(pattern, options);
    const internal = job as unknown as { _findOccurrence: (...args: unknown[]) => unknown };
    const find = internal._findOccurrence.bind(job);
    let searches = 0;
    internal._findOccurrence = (...args: unknown[]) => {
      searches++;
      return find(...args);
    };

    assertEquals(
      job.previousRuns(3, date).map((run) => run.toISOString()),
      [40, 20, 0].map((second) => `2026-12-24T${last}:${String(second).padStart(2, "0")}.000Z`),
    );
    assertEquals(
      new Cron(pattern, options).nextRun(date)?.toISOString(),
      `2026-12-24T${next}:00.000Z`,
    );
    assertEquals(searches < 4000, true, `${searches} searches`);
  });
}

test("short interval cycles keep both passes of a half-hour rollback", () => {
  const pattern = "*/10 */5 0-5 * * *";
  const options = {
    timezone: "Australia/Lord_Howe",
    interval: 17,
    startAt: "2026-04-04T12:00:00Z",
  };
  const date = new Date("2026-04-04T15:00:00.500Z");
  assertEquals(new Cron(pattern, options).previousRuns(4, date).map((run) => run.toISOString()), [
    "2026-04-04T15:00:00.000Z",
    "2026-04-04T14:55:40.000Z",
    "2026-04-04T14:55:20.000Z",
    "2026-04-04T14:55:00.000Z",
  ]);
  assertEquals(new Cron(pattern, options).nextRun(date)?.toISOString(), "2026-04-04T15:00:20.000Z");
});
