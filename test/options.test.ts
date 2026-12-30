import { assert, assertEquals, assertStringIncludes, assertThrows } from "@std/assert";
import { test } from "@cross/test";
import { Cron } from "../src/croner.ts";
import { shouldNotThrow, shouldThrow, timeout } from "./utils.ts";

test("name should be undefined if it's not specified", function () {
  const scheduler = new Cron("* * * * * *");
  assertEquals(scheduler.name, undefined);
});

test("name should be defined if it's specified", function () {
  const uniqueName = "TestJob5" + new Date().getTime().toString();
  const scheduler = new Cron("* * * * * *", { name: uniqueName });
  assertEquals(scheduler.name, uniqueName);
});

shouldNotThrow([
  [
    "Valid startAt with DateTime string should not throw",
    () => new Cron("0 0 12 * * *", { startAt: "2016-12-01 00:00:00" }).nextRun(),
  ],
  [
    "startAt with Date string should not throw (treated like local 00:00:00)",
    () => new Cron("0 0 12 * * *", { startAt: "2016-12-01" }).nextRun(),
  ],
  [
    "Valid stopAt with DateTime string should not throw",
    () => new Cron("0 0 12 * * *", { stopAt: "2016-12-01 00:00:00" }).nextRun(),
  ],
  [
    "Valid stopAt with Date string should not throw",
    () => new Cron("0 0 12 * * *", { stopAt: "2016-12-01" }).nextRun(),
  ],
  ["Valid unref should not throw", () => new Cron("0 0 12 * * *", { unref: true }).nextRun()],
  ["Valid utc offset should not throw", () => new Cron("0 0 12 * * *", { utcOffset: -120 })],
]);

shouldThrow([
  [
    "Invalid startat should throw",
    () => new Cron("0 0 12 * * *", { startAt: "hellu throw" }).nextRun(),
  ],
  [
    "startAt with time only should throw",
    () => new Cron("0 0 12 * * *", { startAt: "00:35:00" }).nextRun(),
  ],
  [
    "Invalid stopAt should throw",
    () => new Cron("0 0 12 * * *", { stopAt: "hellu throw" }).nextRun(),
  ],
  [
    "Invalid unref should throw",
    //@ts-ignore Invalid option
    () => new Cron("0 0 12 * * *", { unref: "hellu throw" }).nextRun(),
  ],
  //@ts-ignore Invalid option is expected
  ["Invalid utc offset should throw", () => new Cron("0 0 12 * * *", { utcOffset: "hello" })],
  ["Out of bounds utc offset should throw", () => new Cron("0 0 12 * * *", { utcOffset: 3000 })],
  [
    "Combining utcOffset with timezone should throw",
    () => new Cron("0 0 12 * * *", { utcOffset: 60, timezone: "Europe/Stockholm" }),
  ],
  [
    "stopAt with time only should throw",
    () => new Cron("0 0 12 * * *", { stopAt: "00:35:00" }).nextRun(),
  ],
]);

for (
  const [option, malformed] of [
    ["utcOffset", "+05:30"],
    ["interval", "1h"],
    ["dayOffset", "2days"],
  ] as const
) {
  test(`Invalid numeric strings for ${option} should throw`, function () {
    for (const value of [malformed, "", "   ", "Infinity", Infinity]) {
      const options = { [option]: value };
      assertThrows(() => new Cron("0 0 12 * * *", options), Error, option);
    }
  });

  test(`Cron.validate should reject invalid ${option}`, function () {
    for (const value of [malformed, "", "   ", "Infinity", Infinity]) {
      const options = { [option]: value };
      const result = Cron.validate("0 0 12 * * *", options);
      assert(!result.valid);
      assertStringIncludes(result.message, option);
    }
  });
}

test("Invalid utcOffset is reported before startAt and stopAt are read with it", function () {
  const date = new Date("2030-01-01T00:00:00.500Z");
  for (const dates of [{ startAt: date }, { stopAt: date }]) {
    const options = { utcOffset: "+05:30", ...dates };
    // @ts-expect-error Exercise a string from JavaScript callers
    assertThrows(() => new Cron("0 0 12 * * *", options), Error, "utcOffset");
  }
});

test("Numeric strings and fractions should work for utcOffset, interval and dayOffset", function () {
  const pattern = "0 0 12 * * *";
  for (
    const [values, expected] of [
      [["-120", "60", "-2"], [-120, 60, -2]],
      [["-120.75", "60.75", "-2.75"], [-120, 60, -2]],
      [[-120.75, 60.75, -2.75], [-120, 60, -2]],
    ]
  ) {
    const [utcOffset, interval, dayOffset] = values;
    const options = { utcOffset, interval, dayOffset };
    // @ts-expect-error Exercise numeric strings from JavaScript callers
    const job = new Cron(pattern, options);
    assertEquals([job.options.utcOffset, job.options.interval, job.options.dayOffset], expected);
    // @ts-expect-error Exercise numeric strings from JavaScript callers
    assertEquals(Cron.validate(pattern, options), { valid: true });
  }
});

test("Valid stopAt with Date should not throw", function () {
  let dayBefore = new Date(new Date().getTime() - 24 * 60 * 60 * 1000), // Subtract one day
    scheduler = new Cron("0 0 12 * * *", { stopAt: dayBefore });
  scheduler.nextRun();
});

test("Setting unref to true should work", function () {
  let scheduler = new Cron("0 0 12 * * *", { unref: true }, () => {});
  scheduler.nextRun();
  scheduler.stop();
  assertEquals(scheduler.options.unref, true);
});
test("Undefined unref should set unref to false", function () {
  let scheduler = new Cron("0 0 12 * * *");
  scheduler.nextRun();
  assertEquals(scheduler.options.unref, false);
});
test("startAt and stopAt with a day past the end of its month should throw", function () {
  assertThrows(() => new Cron("0 9 * * *", { startAt: "2026-04-31T00:00:00", paused: true }));
  assertThrows(() =>
    new Cron("0 9 * * *", { startAt: "2026-02-29T00:00:00Z", timezone: "UTC", paused: true })
  );
  assertThrows(() => new Cron("0 9 * * *", { stopAt: "2026-06-31", paused: true }));
  assertThrows(() =>
    new Cron("0 9 * * *", { stopAt: "2026-02-30T00:00:00", utcOffset: -300, paused: true })
  );
  // A valid last day of the month is kept
  const job = new Cron("0 9 * * *", {
    startAt: "2026-04-30T00:00:00",
    timezone: "UTC",
    paused: true,
  });
  assertEquals(
    job.nextRun(new Date("2026-04-01T00:00:00Z"))?.toISOString(),
    "2026-04-30T09:00:00.000Z",
  );
});

test("0 0 0 * * * with startdate yesterday should return tomorrow, at 12:00:00", function () {
  let dayBefore = new Date(new Date().getTime() - 24 * 60 * 60 * 1000), // Subtract one day
    nextDay = new Date(),
    scheduler,
    nextRun;

  // Set a fixed hour later than startAt, to be sure that the days doesn't overlap
  dayBefore = new Date(dayBefore.setHours(0));

  // Add one calendar day, which is not 24 hours when DST changes
  nextDay.setDate(nextDay.getDate() + 1);

  scheduler = new Cron("0 0 0 * * *", { startAt: dayBefore });
  nextRun = scheduler.nextRun();

  // Set seconds, minutes and hours to 00:00:00
  nextDay.setMilliseconds(0);
  nextDay.setSeconds(0);
  nextDay.setMinutes(0);
  nextDay.setHours(0);

  // Do comparison
  assertEquals(nextRun?.getTime(), nextDay.getTime());
});

test("0 0 12 * * * with stopdate yesterday should return null", function () {
  let dayBefore = new Date(new Date().getTime() - 24 * 60 * 60 * 1000), // Subtract one day
    scheduler = new Cron("0 0 12 * * *", {
      timezone: "Etc/UTC",
      stopAt: dayBefore.toISOString(),
    }),
    nextRun = scheduler.nextRun();

  // Do comparison
  assertEquals(nextRun, null);
});

test("Invalid interval should throw", function () {
  assertThrows(() => {
    //@ts-ignore Invalid option is expected
    new Cron("* * * * * *", { interval: "a" }).nextRuns(3, "2022-02-17T00:00:00");
  });
});

test("Negative interval should throw", function () {
  assertThrows(() => {
    //@ts-ignore Invalid option is expected
    new Cron("* * * * * *", { interval: "-1" }).nextRuns(3, "2022-02-17T00:00:00");
  });
});

test("Positive string interval should not throw", function () {
  //@ts-ignore Invalid option is expected
  new Cron("* * * * * *", { interval: "102" }).nextRuns(3, "2022-02-17T00:00:00");
});

test("Valid interval should give correct run times", function () {
  let nextRuns = new Cron("0,30 * * * * *", { interval: 90 }).nextRuns(3, "2022-02-16T00:00:00");

  assertEquals(nextRuns[0].getFullYear(), 2022);
  assertEquals(nextRuns[0].getMonth(), 1);
  assertEquals(nextRuns[0].getDate(), 16);
  assertEquals(nextRuns[0].getHours(), 0);
  assertEquals(nextRuns[0].getMinutes(), 1);
  assertEquals(nextRuns[0].getSeconds(), 30);
  assertEquals(nextRuns[1].getHours(), 0);
  assertEquals(nextRuns[1].getMinutes(), 3);
  assertEquals(nextRuns[1].getSeconds(), 0);
});

test("nextRuns from a date after startAt stays on the startAt grid with interval", function () {
  // The job runs at 01:00, 03:00, 05:00 and so on Europe/Stockholm time, so searching from
  // 02:00 should give 03:00, not 02:00 plus the interval
  const job = new Cron("0 * * * *", {
    interval: 7200,
    startAt: "2026-06-01T01:00:00",
    timezone: "Europe/Stockholm",
  });
  const iso = (dates: Date[]) => dates.map((d) => d.toISOString());
  assertEquals(iso(job.nextRuns(3, new Date("2026-06-01T00:00:00Z"))), [
    "2026-06-01T01:00:00.000Z",
    "2026-06-01T03:00:00.000Z",
    "2026-06-01T05:00:00.000Z",
  ]);
  assertEquals(
    job.nextRun(new Date("2026-06-01T00:00:00Z"))?.toISOString(),
    "2026-06-01T01:00:00.000Z",
  );
  // Searching from before startAt gives the same grid
  assertEquals(iso(job.nextRuns(3, new Date("2026-05-31T20:00:00Z"))), [
    "2026-05-31T23:00:00.000Z",
    "2026-06-01T01:00:00.000Z",
    "2026-06-01T03:00:00.000Z",
  ]);
});

test("nextRun, msToNext and enumerate from a start date follow the startAt grid with interval", function () {
  // Runs at 23:00, 01:00, 03:00 and so on UTC, every two hours from startAt
  const job = new Cron("0 * * * *", {
    interval: 7200,
    startAt: "2026-06-01T01:00:00",
    timezone: "Europe/Stockholm",
  });
  // A reference on a run counts the interval from that run
  assertEquals(
    job.nextRun(new Date("2026-06-01T01:00:00Z"))?.toISOString(),
    "2026-06-01T03:00:00.000Z",
  );
  // A late reference, as a run that started late, stays on the grid
  assertEquals(
    job.nextRun(new Date("2026-06-01T01:10:00Z"))?.toISOString(),
    "2026-06-01T03:00:00.000Z",
  );
  assertEquals(job.msToNext(new Date("2026-06-01T00:00:00Z")), 3600 * 1000);

  const iterator = job.enumerate(new Date("2026-06-01T00:00:00Z"));
  assertEquals(iterator.peek()?.toISOString(), "2026-06-01T01:00:00.000Z");
  assertEquals(iterator.next().value?.toISOString(), "2026-06-01T01:00:00.000Z");
  assertEquals(iterator.next().value?.toISOString(), "2026-06-01T03:00:00.000Z");
  iterator.reset(new Date("2026-06-01T02:00:00Z"));
  assertEquals(iterator.next().value?.toISOString(), "2026-06-01T03:00:00.000Z");
  assertEquals(iterator.next().value?.toISOString(), "2026-06-01T05:00:00.000Z");
});

test("nextRun from a start date with startAt and interval does not depend on earlier searches", function () {
  const job = new Cron("0 * * * *", {
    interval: 7200,
    startAt: "2026-06-01T01:00:00",
    timezone: "Europe/Stockholm",
  });
  assertEquals(
    job.nextRun(new Date("2026-06-10T00:00:00Z"))?.toISOString(),
    "2026-06-10T01:00:00.000Z",
  );
  assertEquals(
    job.nextRun(new Date("2026-06-01T00:00:00Z"))?.toISOString(),
    "2026-06-01T01:00:00.000Z",
  );
  assertEquals(
    job.nextRun(new Date("2026-06-10T02:00:00Z"))?.toISOString(),
    "2026-06-10T03:00:00.000Z",
  );
});

test("nextRun from a start date with startAt and interval leaves the scheduler's last run as it is", function () {
  // The scheduler continues from the last run before now that it found, instead of walking all
  // runs from startAt again. A search from a start date must not move that run.
  const startAt = new Date(Date.now() - 3 * 86400 * 1000);
  const job = new Cron("* * * * *", { interval: 300, startAt });
  // deno-lint-ignore no-explicit-any
  const lastRun = () => (job as any)._lastIntervalRun?.run.getTime();
  const next = job.nextRun()?.getTime();
  const before = lastRun();
  assertEquals(typeof before, "number");
  job.nextRun(new Date(Date.now() + 86400 * 1000));
  job.nextRun(new Date(startAt.getTime() + 3600 * 1000));
  job.nextRuns(3, new Date(Date.now() + 7200 * 1000));
  assertEquals(lastRun(), before);
  assertEquals(job.nextRun()?.getTime(), next);
});

test("nextRun from a start date stays on the startAt grid with interval across a DST change", function () {
  // Stockholm moves from 02:00 to 03:00 on 2026-03-29 (01:00 UTC). The interval counts elapsed
  // time, so the runs are 22:00, 00:00, 02:00 and 04:00 UTC
  const job = new Cron("0 * * * *", {
    interval: 7200,
    startAt: "2026-03-28T23:00:00",
    timezone: "Europe/Stockholm",
  });
  assertEquals(
    job.nextRun(new Date("2026-03-29T01:30:00Z"))?.toISOString(),
    "2026-03-29T02:00:00.000Z",
  );
  assertEquals(
    job.nextRuns(2, new Date("2026-03-29T02:30:00Z")).map((d) => d.toISOString()),
    ["2026-03-29T04:00:00.000Z", "2026-03-29T06:00:00.000Z"],
  );
});

test("The number of run times returned by enumerate() should not be more than maxRuns", function () {
  let nextRuns = new Cron("* * * * * *", { maxRuns: 5 }).nextRuns(10);

  assertEquals(nextRuns.length, 5);
});

test("Valid interval starting in the past should give correct start date", function () {
  const now = new Date();

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  yesterday.setHours(19, 31, 2, 0);

  const interval = 60 * 60 * 24 * 7;
  const nextRun = new Cron("* * * * * *", {
    interval,
    startAt: yesterday.toISOString(),
  }).nextRun();

  // The interval is elapsed time, so the local hour differs when DST changes within the week
  assertEquals(nextRun?.getTime(), yesterday.getTime() + interval * 1000);
});

test("Valid interval starting in the future should give correct start date", function () {
  const now = new Date();

  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  tomorrow.setHours(0, 31, 2, 0);

  const nextRun = new Cron("* * * * * *", {
    interval: 60 * 60 * 24 * 7,
    startAt: tomorrow.toISOString(),
  }).nextRun();

  assertEquals(nextRun?.getFullYear(), tomorrow.getFullYear());
  assertEquals(nextRun?.getMonth(), tomorrow.getMonth());
  assertEquals(nextRun?.getDate(), tomorrow.getDate());
  assertEquals(nextRun?.getHours(), tomorrow.getHours());
  assertEquals(nextRun?.getMinutes(), tomorrow.getMinutes());
  assertEquals(nextRun?.getSeconds(), tomorrow.getSeconds());
});

test("Valid interval starting in the future should not run before the pattern matches", function () {
  // startAt is at 10:30, the pattern runs at 12:00, so the first run is at 12:00 on that day
  const startAt = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
  startAt.setUTCHours(10, 30, 0, 0);
  const firstRun = new Date(startAt);
  firstRun.setUTCHours(12, 0, 0, 0);
  const secondRun = new Date(firstRun.getTime() + 24 * 60 * 60 * 1000);

  const nextRuns = new Cron("0 0 12 * * *", {
    timezone: "UTC",
    interval: 60 * 60,
    startAt: startAt.toISOString(),
  }).nextRuns(2);

  assertEquals(nextRuns.map((run) => run.toISOString()), [
    firstRun.toISOString(),
    secondRun.toISOString(),
  ]);
});

test("Valid interval should first run at the first match after startAt, passed or not", function () {
  // startAt is at 10:30 and the pattern matches every hour, so the first run is at 11:00 for a
  // job created before startAt, between startAt and 11:00, or asked from a reference before
  // startAt. The interval counts from 11:00 on
  const startAt = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
  startAt.setUTCHours(10, 30, 0, 0);
  const at = (hours: number, minutes: number) => {
    const date = new Date(startAt);
    date.setUTCHours(hours, minutes, 0, 0);
    return date;
  };
  type Internals = { _next: (previousRun?: Date, now?: Date) => { getDate(): Date } | null };

  for (const [interval, secondRun] of [[7200, at(13, 0)], [3600, at(12, 0)]] as const) {
    const job = new Cron("0 0 * * * *", {
      timezone: "UTC",
      interval,
      startAt: startAt.toISOString(),
    });
    const internals = job as unknown as Internals;
    const next = (now: Date) => internals._next(undefined, now)?.getDate().toISOString();
    assertEquals(next(at(10, 0)), at(11, 0).toISOString());
    assertEquals(next(at(10, 45)), at(11, 0).toISOString());
    assertEquals(next(at(11, 30)), secondRun.toISOString());
    assertEquals(job.nextRun(at(10, 0))?.toISOString(), at(11, 0).toISOString());
  }
});

test("Valid interval starting in the past should not skip a run that is still ahead", function () {
  // The pattern matches once a day, in the coming hour. That is more than one interval after
  // startAt, so it is the next run
  const now = new Date();
  const pattern = `0 0 ${(now.getUTCHours() + 1) % 24} * * *`;
  const startAt = new Date(now.getTime() - 2 * 60 * 60 * 1000);

  const nextRun = new Cron(pattern, {
    timezone: "UTC",
    interval: 60 * 60,
    startAt: startAt.toISOString(),
  }).nextRun();

  assertEquals(nextRun, new Cron(pattern, { timezone: "UTC" }).nextRun());
});

test("Valid interval starting in the past should continue from the last run found", function () {
  const RealDate = Date;
  let now = RealDate.parse("2026-03-07T12:00:00.500Z");
  globalThis.Date = new Proxy(RealDate, {
    construct(target, args, newTarget) {
      return Reflect.construct(target, args.length === 0 ? [now] : args, newTarget);
    },
    get(target, property, receiver) {
      return property === "now" ? () => now : Reflect.get(target, property, receiver);
    },
  }) as DateConstructor;

  try {
    const pattern = "*/5 * * * * *";
    const options = {
      timezone: "America/New_York",
      interval: 7 * 60 + 1,
      startAt: "2026-03-01T00:00:03",
    };
    const job = new Cron(pattern, options);
    const internal = job as unknown as { _findOccurrence: (...args: unknown[]) => unknown };
    const find = internal._findOccurrence.bind(job);
    let searches = 0;
    internal._findOccurrence = (...args: unknown[]) => {
      searches++;
      return find(...args);
    };

    // Forward, a few seconds, across the DST change on March 8, and back (the clock stepped back)
    for (const step of [0, 3_000, 90 * 60_000, 24 * 3_600_000, -36 * 3_600_000, 48 * 3_600_000]) {
      now += step;
      assertEquals(
        job.nextRun(),
        new Cron(pattern, options).nextRun(),
        new RealDate(now).toISOString(),
      );
    }

    // Once the runs since startAt are known, a call does not walk them again
    searches = 0;
    job.nextRun();
    assertEquals(searches <= 2, true, `${searches} searches`);
  } finally {
    globalThis.Date = RealDate;
  }
});

test("nextRun() and msToNext() count the interval from the last run", async function () {
  const RealDate = Date;
  let now = RealDate.parse("2026-03-07T12:00:00.000Z");
  globalThis.Date = new Proxy(RealDate, {
    construct(target, args, newTarget) {
      return Reflect.construct(target, args.length === 0 ? [now] : args, newTarget);
    },
    get(target, property, receiver) {
      return property === "now" ? () => now : Reflect.get(target, property, receiver);
    },
  }) as DateConstructor;

  try {
    const job = new Cron("* * * * * *", { timezone: "UTC", interval: 5 });
    await job.trigger();

    // The run is at 12:00:05, five seconds after the last one, wherever in between we ask
    for (const elapsed of [0, 2_000, 4_000]) {
      now = RealDate.parse("2026-03-07T12:00:00.000Z") + elapsed;
      assertEquals(job.nextRun()?.toISOString(), "2026-03-07T12:00:05.000Z", `${elapsed} ms`);
      assertEquals(job.msToNext(), 5_000 - elapsed, `${elapsed} ms`);
      assertEquals(job.nextRuns(1), [job.nextRun()], `${elapsed} ms`);
    }

    // Once that time has passed, as when the job is paused, the times that were skipped count as
    // runs, as in the scheduler: 12:00:05, 12:00:10, 12:00:15
    now = RealDate.parse("2026-03-07T12:00:12.000Z");
    assertEquals(job.nextRun()?.toISOString(), "2026-03-07T12:00:15.000Z");
  } finally {
    globalThis.Date = RealDate;
  }
});

test("nextRuns() without a date starts from now, not from the last run", async function () {
  const RealDate = Date;
  let now = RealDate.parse("2026-03-07T12:00:00.000Z");
  globalThis.Date = new Proxy(RealDate, {
    construct(target, args, newTarget) {
      return Reflect.construct(target, args.length === 0 ? [now] : args, newTarget);
    },
    get(target, property, receiver) {
      return property === "now" ? () => now : Reflect.get(target, property, receiver);
    },
  }) as DateConstructor;

  try {
    for (const interval of [0, 120]) {
      now = RealDate.parse("2026-03-07T12:00:00.000Z");
      const job = new Cron("0 * * * * *", { timezone: "UTC", interval });
      await job.trigger();

      // The last run was half an hour ago, as when the job has been paused
      now = RealDate.parse("2026-03-07T12:30:20.000Z");
      const runs = job.nextRuns(3);
      assertEquals(runs[0], job.nextRun(), `interval ${interval}`);
      const iterator = job.enumerate();
      assertEquals(runs, [1, 2, 3].map(() => iterator.next().value), `interval ${interval}`);
      assertEquals(runs[0] > new RealDate(now), true, `interval ${interval}`);
    }
  } finally {
    globalThis.Date = RealDate;
  }
});

for (const pattern of ["0 0 0 1 1 * 2020", "0 0 0 29 2 * 2021"]) {
  test(`Exhausted interval with startAt should return no runs: ${pattern}`, function () {
    const scheduler = new Cron(pattern, {
      startAt: "2019-01-01T00:00:00Z",
      interval: 60,
      timezone: "UTC",
    });

    assertEquals(scheduler.nextRun(), null);
    assertEquals(scheduler.nextRuns(3), []);
    assertEquals(scheduler.msToNext(), null);
    assertEquals(scheduler.isRunning(), false);
  });

  test(`Exhausted interval with startAt should not schedule a callback: ${pattern}`, function () {
    const scheduler = new Cron(pattern, {
      startAt: "2019-01-01T00:00:00Z",
      interval: 60,
      timezone: "UTC",
    }, () => {
      throw new Error("Exhausted schedule must not run");
    });

    try {
      assertEquals([scheduler.isRunning(), scheduler.currentRun()], [false, null]);
    } finally {
      scheduler.stop();
    }
  });
}

// Backward compatibility tests for legacyMode -> domAndDow migration
test("domAndDow: false should use OR logic (default)", function () {
  const cron = new Cron("0 12 1 * MON");
  const runs = cron.nextRuns(10);

  // Default should be OR logic (legacy behavior)
  let has1stNotMonday = false;
  let hasMondayNot1st = false;

  for (const run of runs) {
    const is1st = run.getDate() === 1;
    const isMonday = run.getDay() === 1;

    if (is1st && !isMonday) has1stNotMonday = true;
    if (isMonday && !is1st) hasMondayNot1st = true;
  }

  assertEquals(has1stNotMonday || hasMondayNot1st, true, "Should match 1st OR Monday");
});

test("domAndDow: true should use AND logic", function () {
  const cron = new Cron("0 12 1 * MON", { domAndDow: true });
  const runs = cron.nextRuns(5);

  // All runs should be both 1st AND Monday
  for (const run of runs) {
    assertEquals(run.getDate(), 1, "Should be 1st of month");
    assertEquals(run.getDay(), 1, "Should be Monday");
  }
});

test("legacyMode: true should still work (backward compatibility)", function () {
  const cron = new Cron("0 12 1 * MON", { legacyMode: true });
  const runs = cron.nextRuns(10);

  let has1stNotMonday = false;
  let hasMondayNot1st = false;

  for (const run of runs) {
    const is1st = run.getDate() === 1;
    const isMonday = run.getDay() === 1;

    if (is1st && !isMonday) has1stNotMonday = true;
    if (isMonday && !is1st) hasMondayNot1st = true;
  }

  assertEquals(has1stNotMonday || hasMondayNot1st, true, "Should match 1st OR Monday");
});

test("legacyMode: false should still work (backward compatibility)", function () {
  const cron = new Cron("0 12 1 * MON", { legacyMode: false });
  const runs = cron.nextRuns(5);

  // All runs should be both 1st AND Monday
  for (const run of runs) {
    assertEquals(run.getDate(), 1, "Should be 1st of month");
    assertEquals(run.getDay(), 1, "Should be Monday");
  }
});

test("domAndDow should take precedence over legacyMode when both are provided", function () {
  const cron = new Cron("0 12 1 * MON", { legacyMode: false, domAndDow: false });
  const runs = cron.nextRuns(10);

  // domAndDow: false should win, using OR logic
  let has1stNotMonday = false;
  let hasMondayNot1st = false;

  for (const run of runs) {
    const is1st = run.getDate() === 1;
    const isMonday = run.getDay() === 1;

    if (is1st && !isMonday) has1stNotMonday = true;
    if (isMonday && !is1st) hasMondayNot1st = true;
  }

  assertEquals(has1stNotMonday || hasMondayNot1st, true, "Should match 1st OR Monday");
});

test("startAt is inclusive when it falls exactly on a pattern match", function () {
  const job = new Cron("0 0 12 * * *", { timezone: "UTC", startAt: "2025-01-01T12:00:00Z" });
  assertEquals(
    job.nextRun(new Date("2025-01-01T00:00:00Z"))?.toISOString(),
    "2025-01-01T12:00:00.000Z",
  );
  assertEquals(
    job.nextRun(new Date("2025-01-01T12:00:00Z"))?.toISOString(),
    "2025-01-02T12:00:00.000Z",
  );
});

test("startAt string is read in the UTC offset of the job", function () {
  // 12:00 at +02:00 is 10:00 UTC
  const job = new Cron("0 0 12 * * *", { utcOffset: 120, startAt: "2025-01-02T12:00:00" });
  assertEquals(
    job.nextRun(new Date("2025-01-01T00:00:00Z"))?.toISOString(),
    "2025-01-02T10:00:00.000Z",
  );
});

test("startAt between two seconds starts at the next second", function () {
  const startAt = new Date("2026-06-10T12:00:00.400Z");
  for (const tz of [{ utcOffset: 0 }, { timezone: "Europe/Stockholm" }, {}]) {
    const job = new Cron("* * * * * *", { ...tz, startAt });
    assertEquals(
      job.nextRun(new Date("2026-06-01T00:00:00Z"))?.toISOString(),
      "2026-06-10T12:00:01.000Z",
      JSON.stringify(tz),
    );
  }
  const daily = new Cron("0 0 12 * * *", { utcOffset: 0, startAt });
  assertEquals(
    daily.nextRun(new Date("2026-06-01T00:00:00Z"))?.toISOString(),
    "2026-06-11T12:00:00.000Z",
  );
});

test("stopAt between two seconds still includes the second before it", function () {
  const job = new Cron("* * * * * *", {
    timezone: "Europe/Stockholm",
    stopAt: new Date("2026-06-10T12:00:00.400Z"),
  });
  assertEquals(
    job.nextRuns(2, new Date("2026-06-10T11:59:58.500Z")).map((d) => d.toISOString()),
    ["2026-06-10T11:59:59.000Z", "2026-06-10T12:00:00.000Z"],
  );
});

test("startAt and stopAt strings between two seconds behave like Dates", function () {
  // The same instant written as a Date, a Z string, an offset string and a local string
  const cases: [Record<string, unknown>, string][] = [
    [{}, "2026-06-10T12:00:01.400Z"],
    [{ utcOffset: 0 }, "2026-06-10T12:00:01.400"],
    [{ utcOffset: 120 }, "2026-06-10T14:00:01.400"],
    [{ timezone: "Europe/Stockholm" }, "2026-06-10T14:00:01.400"],
    [{ timezone: "America/New_York" }, "2026-06-10T14:00:01.400+02:00"],
  ];
  const date = new Date("2026-06-10T12:00:01.400Z");
  for (const [tz, str] of cases) {
    for (const value of [str, date]) {
      const label = `${JSON.stringify(tz)} ${String(value)}`;
      const started = new Cron("* * * * * *", { ...tz, paused: true, startAt: value });
      assertEquals(
        started.nextRun(new Date("2026-06-10T12:00:00.000Z"))?.toISOString(),
        "2026-06-10T12:00:02.000Z",
        label,
      );
      const stopped = new Cron("* * * * * *", { ...tz, paused: true, stopAt: value });
      assertEquals(
        stopped.nextRuns(3, new Date("2026-06-10T11:59:59.500Z")).map((d) => d.toISOString()),
        ["2026-06-10T12:00:00.000Z", "2026-06-10T12:00:01.000Z"],
        label,
      );
    }
  }
});

test("Date strings with milliseconds are the same instant as Dates", function () {
  const str = "2030-01-01T00:00:00.500Z";
  const date = new Date(str);

  // One-off job
  assertEquals(new Cron(str, { paused: true }).getOnce()?.toISOString(), str);
  assertEquals(new Cron(str, { paused: true }).nextRun()?.toISOString(), str);
  const tokyo = { paused: true, timezone: "Asia/Tokyo" };
  assertEquals(
    new Cron("2030-01-01T09:00:00.500", tokyo).getOnce()?.toISOString(),
    new Cron(date, tokyo).getOnce()?.toISOString(),
  );

  // References
  const job = new Cron("* * * * * *", { paused: true });
  assertEquals(job.msToNext(str), job.msToNext(date));
  assertEquals(job.msToNext(str), 500);
  assertEquals(job.nextRun(str)?.toISOString(), "2030-01-01T00:00:01.000Z");
  assertEquals(
    job.previousRuns(1, str).map((d) => d.toISOString()),
    job.previousRuns(1, date).map((d) => d.toISOString()),
  );
  const utc = new Cron("* * * * * *", { paused: true, utcOffset: 0 });
  assertEquals(utc.msToNext("2030-01-01T00:00:00.500"), 500);
});

test("A one-off date in the same second as startAt runs unless it is before startAt", function () {
  const reference = new Date("2026-06-10T00:00:00Z");
  for (const tz of [{}, { utcOffset: 60 }]) {
    for (const startAt of ["2026-06-10T12:00:00.300Z", new Date("2026-06-10T12:00:00.300Z")]) {
      const label = `${JSON.stringify(tz)} ${String(startAt)}`;
      const after = new Cron("2026-06-10T12:00:00.700Z", { ...tz, paused: true, startAt });
      assertEquals(after.nextRun(reference)?.toISOString(), "2026-06-10T12:00:00.700Z", label);
      const at = new Cron("2026-06-10T12:00:00.300Z", { ...tz, paused: true, startAt });
      assertEquals(at.nextRun(reference)?.toISOString(), "2026-06-10T12:00:00.300Z", label);
      const before = new Cron("2026-06-10T12:00:00.299Z", { ...tz, paused: true, startAt });
      assertEquals(before.nextRun(reference), null, label);
    }
  }
});

test("A one-off date in the same second as startAt is returned only once", function () {
  const startAt = "2026-06-10T12:00:00.300Z";
  for (const once of [startAt, "2026-06-10T12:00:00.700Z"]) {
    const job = new Cron(once, { paused: true, startAt });
    const before = new Date(Date.parse(once) - 1);
    const after = new Date(Date.parse(once) + 1);

    assertEquals(job.msToNext(before), 1);
    assertEquals(job.nextRun(once), null);
    assertEquals(job.msToNext(after), null);
    assertEquals(job.nextRuns(3, before), [new Date(once)]);
    assertEquals(job.previousRuns(3, after), [new Date(once)]);

    const iterator = job.enumerate(before);
    assertEquals(iterator.next().value, new Date(once));
    assertEquals(iterator.peek(), null);
    assertEquals(iterator.next().done, true);
  }
});

test("A whole-second one-off run in a named timezone cannot precede startAt", function () {
  const before = new Date("2026-06-10T11:59:59.999Z");
  const after = new Date("2026-06-10T12:00:01.001Z");
  for (const timezone of ["UTC", "Europe/Stockholm"]) {
    const options = { timezone, paused: true, startAt: "2026-06-10T12:00:00.300Z" };
    // Named zones run on whole seconds, so both dates would run at .000, before startAt.
    for (const once of ["2026-06-10T12:00:00.299Z", "2026-06-10T12:00:00.700Z"]) {
      const job = new Cron(once, options);
      assertEquals(job.nextRuns(3, before), []);
      assertEquals(job.previousRuns(3, after), []);
      assertEquals(job.msToNext(before), null);
      assertEquals(job.enumerate(before).next().done, true);
    }
    const next = new Date("2026-06-10T12:00:01Z");
    const job = new Cron(next, options);
    assertEquals(job.nextRuns(3, before), [next]);
    assertEquals(job.previousRuns(3, after), [next]);
  }
});

test("A one-off date in the same second as stopAt runs only if it is before stopAt", function () {
  const reference = new Date("2026-06-10T00:00:00Z");
  const after = new Date("2026-06-11T00:00:00Z");
  for (const tz of [{}, { utcOffset: 60 }]) {
    for (const stopAt of ["2026-06-10T12:00:00.300Z", new Date("2026-06-10T12:00:00.300Z")]) {
      const label = `${JSON.stringify(tz)} ${String(stopAt)}`;
      const before = new Cron("2026-06-10T12:00:00.299Z", { ...tz, paused: true, stopAt });
      assertEquals(before.nextRun(reference)?.toISOString(), "2026-06-10T12:00:00.299Z", label);
      assertEquals(before.previousRuns(1, after).length, 1, label);
      for (const once of ["2026-06-10T12:00:00.300Z", "2026-06-10T12:00:00.700Z"]) {
        const stopped = new Cron(once, { ...tz, paused: true, stopAt });
        assertEquals(stopped.nextRun(reference), null, `${label} ${once}`);
        assertEquals(stopped.previousRuns(1, after), [], `${label} ${once}`);
      }
    }
  }
});

test(
  "A job with startAt between two seconds does not run before startAt",
  //@ts-ignore
  timeout(4000, (resolve: () => void, reject: (e: Error) => void) => {
    const startAt = new Date(Math.floor(Date.now() / 1000) * 1000 + 1500);
    let runs = 0;
    const job = new Cron("* * * * * *", { startAt }, () => {
      runs++;
      if (Date.now() < startAt.getTime()) reject(new Error("Ran before startAt"));
    });
    setTimeout(() => {
      job.stop();
      assertEquals(runs <= 2, true, `${runs} runs`);
      resolve();
    }, 2700);
  }),
);

test("Strings are read at the UTC offset of the job", function () {
  // 00:00 at +09:00, the next 03:00 at +09:00 is 3 hours later
  const tokyo = new Cron("0 0 3 * * *", { utcOffset: 540 });
  assertEquals(tokyo.msToNext("2026-01-01T00:00:00"), 3 * 3600 * 1000);
  assertEquals(tokyo.nextRun("2026-01-01T03:30:00")?.toISOString(), "2026-01-01T18:00:00.000Z");
  assertEquals(tokyo.match("2026-01-01T03:00:00"), true);
  assertEquals(tokyo.match("2026-01-01T04:00:00"), false);

  // A string with Z or an offset is an exact instant: 00:00Z is 09:00 at +09:00
  assertEquals(tokyo.msToNext("2026-01-01T00:00:00Z"), 18 * 3600 * 1000);
  assertEquals(tokyo.msToNext("2026-01-01T09:00:00+09:00"), 18 * 3600 * 1000);

  const once = new Cron("2026-01-01T03:00:00", { paused: true, utcOffset: 540 });
  assertEquals(once.getOnce()?.toISOString(), "2025-12-31T18:00:00.000Z");

  const bounded = new Cron("0 0 * * * *", {
    utcOffset: 60,
    startAt: "2026-01-01T03:00:00",
    stopAt: "2026-01-01T05:00:00",
  });
  assertEquals(
    bounded.nextRuns(5, new Date("2025-12-31T00:00:00Z")).map((d) => d.toISOString()),
    ["2026-01-01T02:00:00.000Z", "2026-01-01T03:00:00.000Z"],
  );
});

test("An empty timezone is the same as no timezone", function () {
  const job = new Cron("0 0 12 * * *", { timezone: "", utcOffset: 0 });
  assertEquals(
    job.nextRun(new Date("2026-01-01T00:00:00Z"))?.toISOString(),
    "2026-01-01T12:00:00.000Z",
  );
});

test("The options object passed in is not changed", function () {
  const options = { name: "UnchangedOptions" + Date.now(), paused: true, startAt: "2030-01-01" };
  const copy = { ...options };
  const job = new Cron("0 0 12 * * *", options);
  assertEquals(options, copy);
  assertEquals(job.name, copy.name);
  job.stop();
});

test("Frozen options are accepted", function () {
  const options = Object.freeze({
    name: "FrozenOptions" + Date.now(),
    paused: true,
    timezone: "UTC",
    startAt: "2030-01-01T00:00:00Z",
    stopAt: "2030-01-03T00:00:00Z",
    context: { id: 1 },
  });
  const job = new Cron("0 0 12 * * *", options);
  assertEquals(job.name, options.name);
  assertEquals(job.isRunning(), false);
  assertEquals(job.options.context === options.context, true);
  assertEquals(job.nextRuns(5).map((d) => d.toISOString()), [
    "2030-01-01T12:00:00.000Z",
    "2030-01-02T12:00:00.000Z",
  ]);
  job.stop();
});

test("Jobs created with the same options object are scheduled the same", function () {
  const reference = new Date("2026-06-10T00:00:00Z");
  const options = { paused: true, startAt: "2026-06-10T12:00:00.300Z" };
  const first = new Cron("2026-06-10T12:00:00.500Z", options);
  const second = new Cron("2026-06-10T12:00:00.500Z", options);
  assertEquals(first.nextRun(reference)?.toISOString(), "2026-06-10T12:00:00.500Z");
  assertEquals(second.nextRun(reference)?.toISOString(), "2026-06-10T12:00:00.500Z");
});
