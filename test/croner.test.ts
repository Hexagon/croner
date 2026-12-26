import { assertEquals, assertThrows } from "@std/assert";
import { test } from "@cross/test";
import { Cron, scheduledJobs } from "../src/croner.ts";
import { shouldNotThrow, shouldThrow, sleep, testEach, timeout } from "./utils.ts";

shouldNotThrow([
  ["new Cron(...) should not throw", () => new Cron("* * * * * *").nextRun()],
  [
    "Valid months should not throw",
    () => new Cron("* * * * 1,2,3,4,5,6,7,8,9,10,11,12 *").nextRun(),
  ],
  [
    "Options as second argument should not throw",
    () => new Cron("* * * * * *", { maxRuns: 1 }).nextRun(),
  ],
  ["Valid weekdays should not throw", () => new Cron("* * * * * 0,1,2,3,4,5,6,7").nextRun()],
]);

shouldThrow([
  [
    "Array passed as next date should throw",
    () => new Cron("* * * * * *").nextRun([] as unknown as string),
  ],
  ["Too high days should throw", () => new Cron("* * * 32 * *").nextRun()],
  ["Too low days should throw", () => new Cron("* * * 0 * *").nextRun()],
  [
    "Text as second argument should throw",
    () => new Cron("* * * * * *", "bogus" as unknown as Function, { maxRuns: 1 }).nextRun(),
  ],
  [
    "Text as third argument should throw",
    () => new Cron("* * * * * *", { maxRuns: 1 }, "bogus" as unknown as Function).nextRun(),
  ],
  ["Too high months should throw", () => new Cron("* * * * 7-13 *").nextRun()],
  ["Too low months should throw", () => new Cron("* * * * 0-3 *").nextRun()],
  ["Too high weekday should throw", () => new Cron("* * * * * 8").nextRun()],
  ["Too low weekday should throw", () => new Cron("* * * * * -1").nextRun()],
  ["Too high hours minute should throw", () => new Cron("* * 0,23,24 * * *").nextRun()],
  [
    "Invalid date should throw",
    () => new Cron("15 9 * * mon", { domAndDow: false }).nextRun(new Date("pizza")),
  ],
]);

// Impossible date tests (Feb 31, etc.) are now in impossible-patterns.test.ts

test("Options as third argument should not throw", function () {
  let scheduler = new Cron("* * * * * *", () => {}, { maxRuns: 1 });
  scheduler.nextRun();
  scheduler.stop();
});

test(
  "Context is passed",
  //@ts-ignore
  timeout(2000, (resolve, reject) => {
    const c = { a: "b" };
    new Cron("* * * * * *", { context: c }, (self, context) => {
      self.stop();
      if (typeof context !== "object" || !context || !("a" in context) || context.a !== "b") {
        reject(new Error("Failure"));
      } else {
        resolve();
      }
    });
  }),
);

test("Next 10 run times is returned by enumeration(), and contain a reasonable time span", () => {
  let now = new Date(),
    nextRuns = new Cron("*/30 * * * * *").nextRuns(10);

  // Check number of times returned
  assertEquals(nextRuns.length, 10);

  // Check that time span of first entry is within a minute
  assertEquals(nextRuns[0].getTime() >= now.getTime() - 1000, true);
  assertEquals(nextRuns[0].getTime() <= now.getTime() + 61 * 1000, true);

  // Check that time span of last entry is about 5 minutes from now
  assertEquals(nextRuns[9].getTime() > now.getTime() + 4 * 60 * 1000, true);
  assertEquals(nextRuns[9].getTime() < now.getTime() + 6 * 60 * 1000, true);
});

// Whitespace tests are now covered by OCPS 1.0 tests

test("Next 10 run times is returned by enumeration(), and contain a reasonable time span, when using modified start time", () => {
  // 20 minutes before now
  let now = new Date(new Date().getTime() - 1200 * 1000),
    nextRuns = new Cron("0 * * * * *").nextRuns(10, now);

  // Check number of times returned
  assertEquals(nextRuns.length, 10);

  // Check that time span of first entry is within a minute
  assertEquals(nextRuns[0].getTime() >= now.getTime(), true);
  assertEquals(nextRuns[0].getTime() <= now.getTime() + 61 * 1000, true);

  // Check that time span of last entry is about 10 minutes from 'now'
  assertEquals(nextRuns[9].getTime() > now.getTime() + 9 * 60 * 1000, true);
  assertEquals(nextRuns[9].getTime() < now.getTime() + 11 * 60 * 1000, true);
});

// Predefined schedule (nickname) tests are now covered by OCPS 1.1 tests
// Invalid nickname test kept here as it tests error handling, not OCPS compliance
test("@wekly should throw", function () {
  assertThrows(() => {
    new Cron("@wekly").nextRuns(3, "2022-02-17T12:00:00");
  });
});

testEach<[string]>([
  ["Croner should increment seconds", "* * * * * *"],
  ["Croner should increment minutes", "0 * * * * *"],
  ["Croner should increment hours", "0 0 * * * *"],
], (pattern) => {
  let runs = new Cron(pattern).nextRuns(4);
  assertEquals([runs[0] < runs[1], runs[1] < runs[2], runs[2] < runs[3]], [true, true, true]);
});

testEach<[string]>([
  ["Croner should increment days", "0 0 0 * * *"],
  ["Croner should increment months", "0 0 0 1 * *"],
  ["Croner should increment years", "0 0 0 1 12 *"],
  ["Croner should increment weeks", "0 0 0 * * 1"],
  ["Croner should increment last day of month", "0 0 0 L * *"],
], (pattern) => {
  let runs = new Cron(pattern).nextRuns(4);
  assertEquals([runs[0] < runs[1], runs[1] < runs[2], runs[2] < runs[3]], [true, true, true]);
});

test("Croner should give correct last day of months", function () {
  let runs = new Cron("0 0 0 L * *").nextRuns(4, "2022-01-01T00:00:00");

  assertEquals(runs[0].getFullYear(), 2022);
  assertEquals(runs[0].getMonth(), 0);
  assertEquals(runs[0].getDate(), 31);
  assertEquals(runs[0].getHours(), 0);

  assertEquals(runs[1].getFullYear(), 2022);
  assertEquals(runs[1].getMonth(), 1);
  assertEquals(runs[1].getDate(), 28);
  assertEquals(runs[1].getHours(), 0);

  assertEquals(runs[2].getFullYear(), 2022);
  assertEquals(runs[2].getMonth(), 2);
  assertEquals(runs[2].getDate(), 31);
  assertEquals(runs[2].getHours(), 0);
});

test("Croner should give correct last day of months when combined with other dates", function () {
  let runs = new Cron("0 0 0 15,L * *").nextRuns(4, "2022-01-01T00:00:00");

  assertEquals(runs[0].getFullYear(), 2022);
  assertEquals(runs[0].getMonth(), 0);
  assertEquals(runs[0].getDate(), 15);
  assertEquals(runs[0].getHours(), 0);

  assertEquals(runs[1].getFullYear(), 2022);
  assertEquals(runs[1].getMonth(), 0);
  assertEquals(runs[1].getDate(), 31);
  assertEquals(runs[1].getHours(), 0);

  assertEquals(runs[2].getFullYear(), 2022);
  assertEquals(runs[2].getMonth(), 1);
  assertEquals(runs[2].getDate(), 15);
  assertEquals(runs[2].getHours(), 0);

  assertEquals(runs[3].getFullYear(), 2022);
  assertEquals(runs[3].getMonth(), 1);
  assertEquals(runs[3].getDate(), 28);
  assertEquals(runs[3].getHours(), 0);
});

test("Impossible combination should result in null (non legacy mode)", function () {
  let impossible = new Cron("0 0 0 30 2 6", { domAndDow: true }).nextRun(new Date(1634076000000));
  assertEquals(null, impossible);
});

test(
  "currentRun() and previousRun() should be set at correct points in time",
  //@ts-ignore
  timeout(4000, (resolve: () => void) => {
    let job = new Cron("* * * * * *", () => {
      assertEquals(true, job.currentRun() !== null);
      assertEquals(job.previousRun(), null);
      job.stop();
    });
    assertEquals(job.currentRun(), null);
    setTimeout(() => {
      assertEquals(true, job.previousRun() !== null);
      resolve();
    }, 2000);
  }),
);

test(
  "scheduled job should not stop on unhandled error with option catch: true",
  //@ts-ignore
  timeout(4000, (resolve) => {
    let first = true;
    let job = new Cron("* * * * * *", { catch: true }, () => {
      if (first) {
        first = false;
        throw new Error("E");
      }
      job.stop();
      resolve();
    });
  }),
);

test(
  "scheduled job should execute callback on unhandled error with option catch: callback()",
  //@ts-ignore
  timeout(4000, (resolve) => {
    let job = new Cron("* * * * * *", {
      catch: (e) => {
        assertEquals(e instanceof Error, true);
        resolve();
      },
    }, () => {
      job.stop();
      throw new Error("E");
    });
  }),
);
test(
  "scheduled job should execute callback on unhandled error with option catch: callback()",
  //@ts-ignore
  timeout(4000, (resolve) => {
    let job = new Cron("* * * * * *", {
      catch: async (e) => {
        assertEquals(e instanceof Error, true);
        resolve();
      },
    }, async () => {
      job.stop();
      throw new Error("E");
    });
  }),
);
test("Initializing two jobs with the same name should throw", () => {
  const uniqueName = "TestJob1" + new Date().getTime().toString();
  new Cron("* * * * * *", { name: uniqueName, paused: true });
  assertThrows(() => {
    new Cron("* * * * * *", { name: uniqueName, paused: true });
  }, "already taken");
});

test("A failed first schedule should release the job name for a retry", async () => {
  const name = "retry-invalid-timezone";
  const options = { name, paused: true, timezone: "Foo/Bar" };
  assertThrows(() => new Cron("* * * * *", options, () => {}), TypeError, "Foo/Bar");
  assertEquals(scheduledJobs.some((job) => job.name === name), false);

  let runs = 0;
  const retry = new Cron("* * * * *", { ...options, timezone: "UTC" }, () => {
    runs++;
  });
  try {
    assertEquals(scheduledJobs.find((job) => job.name === name), retry);
    await retry.trigger();
    assertEquals(runs, 1);
  } finally {
    retry.stop();
  }
});

test("Created jobs should appear in the 'scheduledJobs' array", function () {
  const uniqueName = "TestJob3" + new Date().getTime().toString();
  const job = new Cron("* * * * * *", { name: uniqueName });
  assertEquals(scheduledJobs.find((j) => j === job), job);
});

test(
  "named job should be found in other scope",
  //@ts-ignore
  timeout(4000, (resolve) => {
    const uniqueName = "TestJob2" + new Date().getTime().toString();
    (() => {
      new Cron("* * * * * *", { name: uniqueName });
    })();
    setTimeout(() => {
      const foundJob = scheduledJobs.find((j) => j.name === uniqueName);
      if (foundJob && foundJob.name === uniqueName) {
        foundJob.stop();
        resolve();
      }
    }, 1500);
  }),
);

test("named job should not be found after .stop()", () => {
  const uniqueName = "TestJob4" + new Date().getTime().toString();
  const job = new Cron("* * * * * *", { name: uniqueName });
  const foundJob = scheduledJobs.find((j) => j === job);
  assertEquals(foundJob && foundJob.name === uniqueName, true);
  job.stop();
  const notFoundJob = scheduledJobs.find((j) => j === job);
  assertEquals(!!notFoundJob, false);
});

test(
  "unnamed job should not be found in other scope",
  //@ts-ignore
  timeout(4000, (resolve) => {
    let ref: undefined | Cron;
    (() => {
      ref = new Cron("* * * * * *", { paused: true });
    })();
    setTimeout(() => {
      const found = scheduledJobs.find((job) => job === ref);
      if (!found) {
        resolve();
      }
      ref!.stop();
    }, 500);
  }),
);

test(
  "shorthand schedule without options should not throw, and execute",
  //@ts-ignore
  timeout(2000, (resolve, reject) => {
    try {
      let job = new Cron("* * * * * *", () => {
        job.stop();
        resolve();
      });
    } catch (e) {
      reject(e);
    }
  }),
);

test("sanity check start stop resume", function () {
  let job = new Cron("* * * 1 11 4", () => {});
  assertEquals([job.isRunning(), job.isStopped()], [true, false]);
  job.pause();
  assertEquals([job.isRunning(), job.isStopped()], [false, false]);
  job.resume();
  assertEquals([job.isRunning(), job.isStopped()], [true, false]);
  job.stop();
  assertEquals([job.isRunning(), job.isStopped()], [false, true]);
});

test(
  "trigger should run a paused job",
  //@ts-ignore
  timeout(4000, (resolve) => {
    let job = new Cron("* * * * * *", { paused: true }, () => {
      job.stop();
      resolve();
    });
    job.trigger();
  }),
);
test(
  "trigger should run a stopped job",
  //@ts-ignore
  timeout(4000, (resolve) => {
    let job = new Cron("* * * * * *", { paused: true }, () => {
      job.stop();
      resolve();
    });
    job.stop();
    job.trigger();
  }),
);
test("previous run time should be null if not yet executed", function () {
  let job = new Cron("* * * 1 11 4", () => {});
  let result = job.previousRun();
  assertEquals(result, null);
  job.stop();
});

test(
  "previous run time should be set if executed",
  //@ts-ignore
  timeout(2000, (resolve, reject) => {
    let scheduler = new Cron("* * * * * *", { maxRuns: 1 });
    scheduler.schedule(function () {});
    setTimeout(function () {
      let previous = scheduler.previousRun()!;
      // Do comparison
      try {
        assertEquals(true, previous?.getTime() >= new Date().getTime() - 3000);
        assertEquals(true, previous?.getTime() <= new Date().getTime() + 3000);
        scheduler.stop();
        resolve();
      } catch (e) {
        reject(e);
      }
    }, 1500);
  }),
);

test("Isrunning should not throw, and return correct value after control functions is used", function () {
  let scheduler0 = new Cron("0 0 0 * * 0");
  assertEquals(scheduler0.isRunning(), false);
  scheduler0.schedule(() => {});
  assertEquals(scheduler0.isRunning(), true);
  scheduler0.pause();
  assertEquals(scheduler0.isRunning(), false);
  scheduler0.resume();
  assertEquals(scheduler0.isRunning(), true);
  scheduler0.stop();
  assertEquals(scheduler0.isRunning(), false);
});

test("maxRuns should be inherited from scheduler to job", function () {
  let scheduler = new Cron("* * * 1 11 4", { maxRuns: 14 }),
    job = scheduler.schedule(() => {});
  assertEquals(job.runsLeft(), 14);
  job.stop();
});

// On January 1st itself, the next one can still be today
function nextJanuaryFirst(from: Date, hours: number, minutes: number, seconds: number): Date {
  const target = new Date(from.getFullYear(), 0, 1, hours, minutes, seconds);
  if (target <= from) target.setFullYear(target.getFullYear() + 1);
  return target;
}

test("Test milliseconds to 01:01:01 XXXX-01-01 (most often next year), 1000s steps", function () {
  let prevRun = new Date(new Date().setMilliseconds(0)),
    target = nextJanuaryFirst(prevRun, 1, 1, 1),
    scheduler = new Cron("1 1 1 1 1 *"),
    left,
    diff;

  assertEquals(target.getTime(), scheduler.nextRun()?.getTime());
  if (target.getTime() === scheduler.nextRun()?.getTime()) {
    while (prevRun < target) {
      left = scheduler.msToNext(prevRun)!;
      diff = Math.abs((target.getTime() - prevRun.getTime()) - left);
      assertEquals([diff <= 1000, diff >= 0], [true, true]);

      // Advance 1000s
      prevRun.setMilliseconds(1000000);
    }
  }
});

test("Test milliseconds to 23:59:59 XXXX-01-01 (most often next year), 1000s steps", function () {
  let prevRun = new Date(new Date().setMilliseconds(0)),
    target = nextJanuaryFirst(prevRun, 23, 59, 59),
    scheduler = new Cron("59 59 23 1 1 *"),
    left,
    diff;

  assertEquals(target.getTime(), scheduler.nextRun()?.getTime());

  if (target.getTime() === scheduler.nextRun()?.getTime()) {
    while (prevRun < target) {
      left = scheduler.msToNext(prevRun);
      diff = Math.abs((target.getTime() - prevRun.getTime()) - left!);
      assertEquals([diff <= 1000, diff >= 0], [true, true]);

      // Advance 1000s
      prevRun.setMilliseconds(1000000);
    }
  }
});

test("Test when next thursday 1st november occurr, starting from 2021-10-13 00:00:00 (croner mode)", function () {
  assertEquals(
    new Cron("0 0 0 1 11 4", { domAndDow: true }).nextRun(new Date(1634076000000))?.getFullYear(),
    2029,
  );
});

test("Test when next thursday 1st november occurr, starting from 2021-10-13 00:00:00 (legacy/OR mode)", function () {
  assertEquals(
    new Cron("0 0 0 1 11 4", { domAndDow: false }).nextRun(new Date(1634076000000))?.getFullYear(),
    2021,
  );
});

test("Next saturday at 29th of february should occur 2048. Also test weekday an month names and case insensitivity (croner mode)", function () {
  let nextSaturday29feb = new Cron("0 0 0 29 feb SAT", { domAndDow: true }).nextRun(
    new Date(1634076000000),
  );
  assertEquals(nextSaturday29feb?.getFullYear(), 2048);
});

test(
  "scheduler should be passed as first argument to triggered function",
  //@ts-ignore
  timeout(2000, (resolve) => {
    let scheduler = new Cron("* * * * * *", { maxRuns: 1 });
    scheduler.schedule(function (self: Cron) {
      assertEquals(typeof self.pause, "function");
      resolve();
    });
  }),
);

test("0 0 0 * * * with 365 iterations should return 365 days from now", function () {
  let scheduler = new Cron("0 0 0 * * *"),
    prevRun: Date | null = new Date(),
    nextRun: Date | undefined | null,
    iterations = 365,
    compareDay = new Date();

  compareDay.setDate(compareDay.getDate() + iterations);

  while (iterations-- > 0) {
    nextRun = scheduler.nextRun(prevRun), prevRun = nextRun;
  }

  // Set seconds, minutes and hours to 00:00:00
  compareDay.setMilliseconds(0);
  compareDay.setSeconds(0);
  compareDay.setMinutes(0);
  compareDay.setHours(0);

  // Do comparison
  assertEquals(nextRun?.getTime(), compareDay.getTime());
});

test("0 * * * * * with 40 iterations should return 45 minutes from now", function () {
  let scheduler = new Cron("0 * * * * *"),
    prevRun: Date | null = new Date(),
    nextRun,
    iterations = 45,
    compareDay = new Date(new Date().getTime() + 45 * 60 * 1000);

  while (iterations-- > 0) {
    nextRun = scheduler.nextRun(prevRun), prevRun = nextRun;
  }

  // Set seconds, minutes and hours to 00:00:00
  compareDay.setMilliseconds(0);
  compareDay.setSeconds(0);

  // Do comparison
  assertEquals(nextRun?.getTime(), compareDay.getTime());
});

test("0 * * * * * with 40 iterations should return 45 minutes from now (legacy mode)", function () {
  let scheduler = new Cron("0 * * * * *", { domAndDow: false }),
    prevRun: Date | null = new Date(),
    nextRun,
    iterations = 45,
    compareDay = new Date(new Date().getTime() + 45 * 60 * 1000);

  while (iterations-- > 0) {
    nextRun = scheduler.nextRun(prevRun), prevRun = nextRun;
  }

  // Set seconds, minutes and hours to 00:00:00
  compareDay.setMilliseconds(0);
  compareDay.setSeconds(0);

  // Do comparison
  assertEquals(nextRun?.getTime(), compareDay.getTime());
});

test("Invalid ISO 8601 local string should throw", function () {
  assertThrows(() => {
    let scheduler0 = new Cron("2020-13-01T00:00:00");
    assertEquals(scheduler0.nextRun(), null);
  });
});

test("Invalid ISO 8601 UTC string should throw", function () {
  assertThrows(() => {
    let scheduler0 = new Cron("2020-13-01T00:00:00Z");
    assertEquals(scheduler0.nextRun(), null);
  });
});

test("ISO 8601 string with a day past the end of its month should throw", function () {
  assertThrows(() => new Cron("2026-02-30T09:00:00", { timezone: "UTC", paused: true }));
  assertThrows(() => new Cron("2026-02-29T09:00:00", { paused: true }));
  assertThrows(() => new Cron("2026-11-31T09:00:00Z", { paused: true }));
  assertThrows(() => new Cron("2026-09-31T09:00:00", { utcOffset: 120, paused: true }));
  // Last days of months are still valid
  const leapDay = new Cron("2028-02-29T09:00:00", { timezone: "UTC", paused: true });
  assertEquals(
    leapDay.nextRun(new Date("2028-01-01T00:00:00Z"))?.toISOString(),
    "2028-02-29T09:00:00.000Z",
  );
});

test("Weekday pattern should return correct weekdays", function () {
  let nextRuns = new Cron("0 0 0 * * 5,6").nextRuns(10, "2022-02-17T00:00:00");
  assertEquals(nextRuns[0].getFullYear(), 2022);
  assertEquals(nextRuns[0].getMonth(), 1);
  assertEquals(nextRuns[0].getDate(), 18);
  assertEquals(nextRuns[1].getDate(), 19);
  assertEquals(nextRuns[2].getDate(), 25);
  assertEquals(nextRuns[3].getDate(), 26);
  assertEquals(nextRuns[4].getMonth(), 2);
  assertEquals(nextRuns[4].getDate(), 4);
  assertEquals(nextRuns[5].getDate(), 5);
});

test("Weekday pattern should return correct weekdays (legacy mode)", function () {
  let nextRuns = new Cron("0 0 0 * * 5,6", { legacyMode: true }).nextRuns(
    10,
    "2022-02-17T00:00:00",
  );
  assertEquals(nextRuns[0].getFullYear(), 2022);
  assertEquals(nextRuns[0].getMonth(), 1);
  assertEquals(nextRuns[0].getDate(), 18);
  assertEquals(nextRuns[1].getDate(), 19);
  assertEquals(nextRuns[2].getDate(), 25);
  assertEquals(nextRuns[3].getDate(), 26);
  assertEquals(nextRuns[4].getMonth(), 2);
  assertEquals(nextRuns[4].getDate(), 4);
  assertEquals(nextRuns[5].getDate(), 5);
});

test("Weekday pattern should return correct combined with day of month (croner mode)", function () {
  let nextRuns = new Cron("59 59 23 2 * 6", { domAndDow: true }).nextRuns(
    2,
    "2022-02-17T00:00:00",
  );
  assertEquals(nextRuns[0].getFullYear(), 2022);
  assertEquals(nextRuns[0].getMonth(), 3);
  assertEquals(nextRuns[0].getDate(), 2);
  assertEquals(nextRuns[1].getFullYear(), 2022);
  assertEquals(nextRuns[1].getMonth(), 6);
  assertEquals(nextRuns[1].getDate(), 2);
});

test("Weekday pattern should return correct combined with day of month (legacy mode)", function () {
  const nextRuns = new Cron("59 59 23 2 * 6", { domAndDow: false }).nextRuns(
    6,
    "2022-01-31T00:00:00",
  );
  assertEquals(nextRuns[0].getFullYear(), 2022);
  assertEquals(nextRuns[0].getMonth(), 1);
  assertEquals(nextRuns[0].getDate(), 2);
  assertEquals(nextRuns[1].getMonth(), 1);
  assertEquals(nextRuns[1].getDate(), 5);
  assertEquals(nextRuns[2].getMonth(), 1);
  assertEquals(nextRuns[2].getDate(), 12);
  assertEquals(nextRuns[3].getMonth(), 1);
  assertEquals(nextRuns[3].getDate(), 19);
  assertEquals(nextRuns[4].getMonth(), 1);
  assertEquals(nextRuns[4].getDate(), 26);
  assertEquals(nextRuns[5].getMonth(), 2);
  assertEquals(nextRuns[5].getDate(), 2);
});

test("Weekday pattern should return correct alone (legacy mode)", function () {
  const nextRuns = new Cron("15 9 * * mon", { domAndDow: false }).nextRuns(
    3,
    "2022-02-28T23:59:00",
  );
  assertEquals(nextRuns[0].getFullYear(), 2022);
  assertEquals(nextRuns[0].getMonth(), 2);
  assertEquals(nextRuns[0].getDate(), 7);
  assertEquals(nextRuns[0].getHours(), 9);
  assertEquals(nextRuns[0].getMinutes(), 15);

  assertEquals(nextRuns[1].getDate(), 14);
  assertEquals(nextRuns[1].getHours(), 9);
  assertEquals(nextRuns[1].getMinutes(), 15);

  assertEquals(nextRuns[2].getDate(), 21);
  assertEquals(nextRuns[2].getHours(), 9);
  assertEquals(nextRuns[2].getMinutes(), 15);
});

test("Specific date should not create infinite loop (legacy mode)", function () {
  const cron = new Cron("0 * * * mon,tue,wed,fri,sat,sun", {
      domAndDow: false,
    }),
    next = cron.nextRun(new Date("2022-03-31T11:40:34"));
  assertEquals(next?.getFullYear(), 2022);
  assertEquals(next?.getMonth(), 3);
  assertEquals(next?.getDate(), 1);
  assertEquals(next?.getHours(), 0);
});

test(
  "Value of next, previous and current during trigger (legacy mode)",
  //@ts-ignore
  timeout(4000, (resolve, reject) => {
    let run = 1;
    const cron = new Cron("* * * * * *", {
      domAndDow: false,
    }, () => {
      const now = new Date(),
        nextParsed = new Date(cron.nextRun()!),
        nowParsed = new Date(Math.floor(now.getTime() / 1000) * 1000);
      if (run === 1) {
        try {
          assertEquals(nowParsed.getTime(), nextParsed.getTime() - 1000);
          assertEquals(cron.previousRun(), null);
        } catch (e) {
          reject(e);
        }
      } else {
        const prevParsed = new Date(Math.floor(cron.previousRun()!.getTime() / 1000) * 1000);
        try {
          assertEquals(nowParsed.getTime(), nextParsed.getTime() - 1000);
          assertEquals(nowParsed.getTime(), prevParsed.getTime() + 1000);
          resolve();
        } catch (e) {
          reject(e);
        }
        cron.stop();
      }
      run++;
    });
  }),
);

test(
  "pause by options work",
  //@ts-ignore
  timeout(2000, (resolve, reject) => {
    try {
      let job = new Cron("* * * * * *", { paused: true }, () => {
        throw new Error("This should not happen");
      });
      setTimeout(function () {
        job.stop();
        resolve();
      }, 1500);
    } catch (e) {
      reject(e);
    }
  }),
);

test(
  "Job should execute once with overrun protection",
  (_context, done) => {
    let executions = 0;
    let sleepPromise;
    const job = new Cron("* * * * * *", { protect: true }, async () => {
      executions++;
      sleepPromise = sleep(2500);
      await sleepPromise;
    });
    setTimeout(async () => {
      if (executions === 1) {
        job.stop();
        await sleepPromise!;
        done();
      } else {
        job.stop();
      }
    }, 2100);
  },
  { waitForCallback: true, timeout: 5000 },
);

test(
  "Job should execute twice (or thrice) with overrun protection",
  (_context, done) => {
    let executions = 0;
    let sleepPromise;
    const job = new Cron("* * * * * *", { protect: false }, async () => {
      executions++;
      sleepPromise = sleep(2500);
      await sleepPromise;
    });
    setTimeout(async () => {
      if (executions === 2 || executions === 3) {
        job.stop();
        await sleepPromise!;
        done();
      } else {
        job.stop();
      }
    }, 2100);
  },
  { waitForCallback: true, timeout: 5000 },
);

test(
  "Job should be working after 1500 ms",
  (context, done) => {
    let sleepPromise;
    const job = new Cron("* * * * * *", async () => {
      job.stop();
      sleepPromise = sleep(2000);
      await sleepPromise;
    });
    setTimeout(async () => {
      if (job.isBusy()) {
        await sleepPromise!;
        done();
      } else {
        /* Let it time out */
      }
    }, 1500);
  },
  { waitForCallback: true, timeout: 4000 },
);

test(
  "Job should not be working after 3000 ms",
  (context, done) => {
    let callbackDone = false;
    const job = new Cron("* * * * * *", async () => {
      job.stop();
      await sleep(1000);
      callbackDone = true;
    });
    setTimeout(() => {
      if (job.isBusy() || !callbackDone) {
        /* Let it time out */
      } else {
        done();
      }
    }, 3000);
  },
  { waitForCallback: true, timeout: 6000 },
);

test("Fire-once should be supported by ISO 8601 string, past and .nextRun() should return null", function () {
  let scheduler0 = new Cron("2020-01-01T00:00:00");
  assertEquals(scheduler0.nextRun(), null);
});

test("Fire-once should be supported by ISO 8601 string, past and .nextRun() should return null (legacy mode)", function () {
  let scheduler0 = new Cron("2020-01-01T00:00:00", { domAndDow: false });
  assertEquals(scheduler0.nextRun(), null);
});

test("Fire-once should be supported by ISO 8601 string, future and .nextRun() should handle ISO 8601 UTC correctly", function () {
  let scheduler0 = new Cron("2200-01-01T00:00:00Z", { timezone: "America/New_York" });
  assertEquals(scheduler0.nextRun()?.getTime(), new Date(Date.UTC(2200, 0, 1, 0, 0, 0)).getTime());
});

test("Fire-once should be supported by ISO 8601 string, past and .nextRuns() should return zero items", function () {
  let scheduler0 = new Cron("2018-01-01T00:00:00"),
    nextRun = scheduler0.nextRuns(10);
  assertEquals(nextRun.length, 0);
});

test("Fire-once should be supported by ISO 8601 local string, future and .nextRun() should return correct date", function () {
  let scheduler0 = new Cron("2200-01-01T00:00:00"),
    nextRun = scheduler0.nextRun();
  assertEquals(nextRun?.getFullYear(), 2200);
  assertEquals(nextRun?.getMonth(), 0);
  assertEquals(nextRun?.getDate(), 1);
  assertEquals(nextRun?.getHours(), 0);
});

test("Fire-once should be supported by ISO 8601 UTC string, future and .nextRun() should return correct date", function () {
  let scheduler0 = new Cron("2200-01-01T00:00:00Z"),
    nextRun = scheduler0.nextRun();
  assertEquals(nextRun?.getUTCFullYear(), 2200);
  assertEquals(nextRun?.getUTCMonth(), 0);
  assertEquals(nextRun?.getUTCDate(), 1);
  assertEquals(nextRun?.getUTCHours(), 0);
});

test("Fire-once should be supported by ISO 8601 string, future and .nextRuns() should return exactly one item", function () {
  let scheduler0 = new Cron("2200-01-01T00:00:00"),
    nextRun = scheduler0.nextRuns(10);
  assertEquals(nextRun.length, 1);
});

test("Fire-once should be supported by date, past and .nextRun() should return null", function () {
  let refTime = new Date(),
    twoSecsBeforeNow = new Date(refTime.getTime() - 2000),
    scheduler0 = new Cron(twoSecsBeforeNow),
    nextRun = scheduler0.nextRun();
  assertEquals(nextRun, null);
});

test("Fire-once should be supported by date, future and .nextRun() should return correct date", function () {
  let refTime = new Date(),
    twoSecsFromNow = new Date(refTime.getTime() + 2000),
    scheduler0 = new Cron(twoSecsFromNow),
    nextRun = scheduler0.nextRun();
  assertEquals(nextRun && nextRun?.getTime() > refTime.getTime(), true);
  assertEquals(nextRun && nextRun?.getTime() < refTime.getTime() + 4000, true);
});

test("Number of milliseconds to next run should be < 1s when interval is paired with a PerSecondJob", () => {
  const cron = new Cron("* * * * * *", {
    interval: 5,
  });
  assertEquals(cron.msToNext()! < 1000, true);
});

test(
  "Job should continue running when catch callback throws with protect enabled",
  async () => {
    let triggerCount = 0;

    const job = new Cron(
      "* * * * * *",
      {
        protect: true,
        catch: () => {
          throw new Error("Catch callback error");
        },
      },
      async () => {
        triggerCount++;
        if (triggerCount === 1) {
          throw new Error("First run throws");
        }
      },
    );

    // Wait for 3 seconds - should see at least 3 triggers
    await sleep(3000);

    job.stop();

    // The job should have continued running after the catch callback threw
    assertEquals(triggerCount >= 2, true);
    // The blocking state should have been reset
    assertEquals(job.isBusy(), false);
  },
);
test("getOnce() should return null for pattern-based jobs", function () {
  let scheduler = new Cron("* * * * * *");
  assertEquals(scheduler.getOnce(), null);
});

test("getOnce() should return the original date when created with ISO 8601 string", function () {
  let scheduler = new Cron("2200-01-01T00:00:00");
  let onceDate = scheduler.getOnce();
  assertEquals(onceDate?.getFullYear(), 2200);
  assertEquals(onceDate?.getMonth(), 0);
  assertEquals(onceDate?.getDate(), 1);
  assertEquals(onceDate?.getHours(), 0);
});

test("getOnce() should return the original date when created with a Date object", function () {
  let refTime = new Date(),
    twoSecsFromNow = new Date(refTime.getTime() + 2000),
    scheduler = new Cron(twoSecsFromNow),
    onceDate = scheduler.getOnce();
  assertEquals(onceDate !== null, true);
  // Allow for minor time differences due to CronDate processing
  assertEquals(Math.abs(onceDate!.getTime() - twoSecsFromNow.getTime()) < 1000, true);
});

test("getOnce() should return the original date when created with ISO 8601 UTC string", function () {
  let scheduler = new Cron("2200-01-01T00:00:00Z");
  let onceDate = scheduler.getOnce();
  assertEquals(onceDate?.getUTCFullYear(), 2200);
  assertEquals(onceDate?.getUTCMonth(), 0);
  assertEquals(onceDate?.getUTCDate(), 1);
  assertEquals(onceDate?.getUTCHours(), 0);
});

test(
  "Fire-once job scheduled in the recent past (< 1s) should fire immediately",
  //@ts-ignore
  timeout(2000, (resolve) => {
    // Create a job scheduled 500ms in the past - should still fire
    const pastTime = new Date(Date.now() - 500);
    const job = new Cron(pastTime, () => {
      job.stop();
      resolve();
    });
    // Verify it's scheduled
    assertEquals(job.nextRun() !== null, true);
  }),
);

test(
  "Fire-once job scheduled at current time should fire",
  //@ts-ignore
  timeout(2000, (resolve) => {
    // Create a job scheduled for very near future (10ms) - should fire
    const nearFuture = new Date(Date.now() + 10);
    const job = new Cron(nearFuture, () => {
      job.stop();
      resolve();
    });
    // Verify it's scheduled
    assertEquals(job.nextRun() !== null, true);
  }),
);

test("Fire-once job scheduled significantly in past (> 1s) should not fire", function () {
  // Create a job scheduled 2 seconds in the past - should NOT fire
  const pastTime = new Date(Date.now() - 2000);
  const job = new Cron(pastTime);
  // Should return null for nextRun
  assertEquals([job.nextRun(), job.isRunning()], [null, false]);
  job.stop();
});

test("startAt and interval do not override allowPast for a one-off job", () => {
  const RealDate = Date;
  const now = RealDate.parse("2026-06-01T00:00:10Z");
  const once = new RealDate("2026-06-01T00:00:02Z");
  const startAt = "2026-06-01T00:00:00Z";
  globalThis.Date = new Proxy(RealDate, {
    construct(target, args, newTarget) {
      return Reflect.construct(target, args.length === 0 ? [now] : args, newTarget);
    },
    get(target, property, receiver) {
      return property === "now" ? () => now : Reflect.get(target, property, receiver);
    },
  });

  try {
    for (const allowPast of [false, true]) {
      const job = new Cron(once, { utcOffset: 0, startAt, interval: 3600, allowPast });
      assertEquals(job.nextRun(), allowPast ? once : null);
      assertEquals(job.nextRuns(2), allowPast ? [once] : []);
      assertEquals(job.msToNext(), allowPast ? -8000 : null);
      assertEquals(job.nextRun(new Date()), null);
      assertEquals(job.previousRuns(2), [once]);
    }
  } finally {
    globalThis.Date = RealDate;
  }
});

test(
  "Fire-once job with allowPast: true should fire even if significantly in past",
  //@ts-ignore
  timeout(2000, (resolve) => {
    // Create a job scheduled 2 seconds in the past with allowPast option
    const pastTime = new Date(Date.now() - 2000);
    const job = new Cron(pastTime, { allowPast: true }, () => {
      job.stop();
      resolve();
    });
    // Should be scheduled even though it's in the past
    assertEquals(job.nextRun() !== null, true);
  }),
);

test(
  "Fire-once job with allowPast: true should work for very old dates",
  //@ts-ignore
  timeout(2000, (resolve) => {
    let fired = false;
    const veryOldDate = new Date("2020-01-01T00:00:00");
    const job = new Cron(veryOldDate, { allowPast: true }, () => {
      fired = true;
    });

    // Should be scheduled
    assertEquals(job.nextRun() !== null, true);

    // Give it a moment to fire
    setTimeout(() => {
      assertEquals(fired, true);
      job.stop();
      resolve();
    }, 100);
  }),
);

test("nextRuns(10) returns exactly 1 item for job scheduled slightly in the past", function () {
  // Job scheduled less than 1 second in the past should still yield a single next run
  const slightlyPast = new Date(Date.now() - 500);
  const job = new Cron(slightlyPast);
  const runs = job.nextRuns(10) as Date[];

  assertEquals(runs.length, 1);
  job.stop();
});

test("nextRuns(10) returns exactly 1 item for allowPast job scheduled far in the past", function () {
  // Job scheduled significantly in the past with allowPast: true should still yield a single next run
  const farPast = new Date(Date.now() - 60000); // 60 seconds in the past
  const job = new Cron(farPast, { allowPast: true });
  const runs = job.nextRuns(10) as Date[];

  assertEquals(runs.length, 1);
  job.stop();
});

test(
  "Fire-once job with allowPast: true and timezone should fire immediately (issue #348 scenario)",
  //@ts-ignore
  timeout(2000, (resolve) => {
    // Simulates the scenario from issue #348: a once-job scheduled with a past time
    // and a timezone, which previously caused the job to not fire
    const pastTime = new Date(Date.now() - 5000); // 5 seconds in the past
    let fired = false;
    const job = new Cron(pastTime, { allowPast: true, timezone: "America/New_York" }, () => {
      fired = true;
      job.stop();
    });

    // Should be scheduled to fire even though it's in the past
    assertEquals(job.nextRun() !== null, true);

    setTimeout(() => {
      assertEquals(fired, true);
      resolve();
    }, 200);
  }),
);

test(
  "Fire-once job with allowPast: true should have correct previousRun after firing",
  //@ts-ignore
  timeout(2000, (resolve) => {
    const pastTime = new Date(Date.now() - 3000); // 3 seconds in the past
    const job = new Cron(pastTime, { allowPast: true }, () => {});

    setTimeout(() => {
      // After firing, previousRun should be set and nextRun should be null
      assertEquals([job.previousRun() !== null, job.nextRun()], [true, null]);
      job.stop();
      resolve();
    }, 200);
  }),
);

test(
  "Fire-once job with allowPast: true, paused: true, and far-past date should fire after resume",
  //@ts-ignore
  timeout(4000, (resolve) => {
    let fired = false;
    let resumed = false;
    let settled = false;
    let watchdog: ReturnType<typeof setTimeout> | undefined;
    const veryOldDate = new Date("2020-01-01T00:00:00");
    const job = new Cron(veryOldDate, { allowPast: true, paused: true }, () => {
      fired = true;

      if (!resumed || settled) return;

      settled = true;
      if (watchdog) clearTimeout(watchdog);
      job.stop();
      assertEquals(fired, true);
      resolve();
    });

    // Should not fire while paused
    setTimeout(() => {
      assertEquals(fired, false);
      resumed = true;
      job.resume();

      watchdog = setTimeout(() => {
        if (settled) return;
        settled = true;
        job.stop();
        assertEquals(fired, true);
      }, 2000);
    }, 100);
  }),
);

test("one-off allowPast catches up within the current second in a named timezone", () => {
  const RealDate = Date;
  let now = RealDate.parse("2026-01-01T00:00:00.500Z");
  const fireAt = new RealDate("2026-01-01T00:00:00.100Z");
  globalThis.Date = new Proxy(RealDate, {
    construct(target, args, newTarget) {
      return Reflect.construct(target, args.length === 0 ? [now] : args, newTarget);
    },
    get(target, property, receiver) {
      return property === "now" ? () => now : Reflect.get(target, property, receiver);
    },
  });

  try {
    const job = new Cron(fireAt, { timezone: "UTC", allowPast: true });
    assertEquals(job.nextRun()?.toISOString(), "2026-01-01T00:00:00.000Z");
  } finally {
    globalThis.Date = RealDate;
  }
});

test("a one-off job up to a second late runs with and without a timezone", function () {
  const RealDate = Date;
  const now = RealDate.parse("2026-01-01T12:00:01.100Z");
  const realSetTimeout = globalThis.setTimeout;
  const delays: number[] = [];
  const dropped: string[] = [];
  globalThis.Date = new Proxy(RealDate, {
    construct(target, args, newTarget) {
      return Reflect.construct(target, args.length === 0 ? [now] : args, newTarget);
    },
    get(target, property, receiver) {
      return property === "now" ? () => now : Reflect.get(target, property, receiver);
    },
  });
  globalThis.setTimeout = ((_callback: () => void, delay: number) => {
    delays.push(delay);
    return 0;
  }) as unknown as typeof setTimeout;

  try {
    for (const options of [{}, { utcOffset: 60 }, { timezone: "Europe/Stockholm" }]) {
      for (const lateMs of [101, 200, 1000, 1001]) {
        delays.length = 0;
        const job = new Cron(new Date(now - lateMs), options, () => {});
        if (!delays.length) dropped.push(`${lateMs} ms late, ${JSON.stringify(options)}`);
        job.stop();
      }
    }
  } finally {
    globalThis.setTimeout = realSetTimeout;
    globalThis.Date = RealDate;
  }
  assertEquals(dropped, [
    "1001 ms late, {}",
    '1001 ms late, {"utcOffset":60}',
    '1001 ms late, {"timezone":"Europe/Stockholm"}',
  ]);
});

test("a one-off job created for the current millisecond is scheduled", function () {
  const RealDate = Date;
  const now = RealDate.parse("2026-01-01T12:00:00.000Z");
  const realSetTimeout = globalThis.setTimeout;
  const delays: number[] = [];
  globalThis.Date = new Proxy(RealDate, {
    construct(target, args, newTarget) {
      return Reflect.construct(target, args.length === 0 ? [now] : args, newTarget);
    },
    get(target, property, receiver) {
      return property === "now" ? () => now : Reflect.get(target, property, receiver);
    },
  });
  globalThis.setTimeout = ((_callback: () => void, delay: number) => {
    delays.push(delay);
    return 0;
  }) as unknown as typeof setTimeout;

  try {
    for (const options of [{}, { timezone: "UTC" }]) {
      delays.length = 0;
      const job = new Cron(new Date(now), options, () => {});
      assertEquals(delays, [0]);
      assertEquals(job.nextRun()?.getTime(), now);
      // Enumerating from the once time has already returned it
      assertEquals(job.nextRun(new Date(now)), null);
      job.stop();
    }
  } finally {
    globalThis.setTimeout = realSetTimeout;
    globalThis.Date = RealDate;
  }
});

test("A one-off job has no next run after an explicit reference at or after it", function () {
  const job = new Cron("2026-06-10T12:00:00Z", { paused: true });
  assertEquals(
    job.nextRun(new Date("2026-06-10T11:59:59Z"))?.toISOString(),
    "2026-06-10T12:00:00.000Z",
  );
  assertEquals(job.nextRun(new Date("2026-06-10T12:00:00Z")), null);
  assertEquals(job.nextRun(new Date("2026-06-10T12:00:00.500Z")), null);

  const allowPast = new Cron("2026-06-10T12:00:00Z", { paused: true, allowPast: true });
  assertEquals(allowPast.nextRuns(2, new Date("2026-07-01T00:00:00Z")), []);
});

test("isBusy() stays true until all overlapping runs have finished", async function () {
  let release!: () => void;
  const held = new Promise<void>((resolve) => release = resolve);
  let calls = 0;
  const job = new Cron("* * * * *", { paused: true }, async () => {
    if (++calls === 1) await held;
  });
  const first = job.trigger();
  await job.trigger();
  const busyWhileFirstRuns = job.isBusy();
  release();
  await first;
  job.stop();
  assertEquals([busyWhileFirstRuns, job.isBusy()], [true, false]);
});

for (const allowPast of [false, true]) {
  test(
    `A one-off job blocked by protect checks again once a second (allowPast: ${allowPast})`,
    async () => {
      let blocked = 0;
      let runs = 0;
      const job = new Cron(new Date(Date.now() + 200), {
        allowPast,
        protect: () => {
          blocked++;
        },
      }, async () => {
        runs++;
        await sleep(900);
      });
      job.trigger();
      await sleep(700);
      assertEquals(blocked, 1);
      assertEquals(runs, 1);
      // The manual run has ended, so the job runs at its next check
      await sleep(1000);
      assertEquals(blocked, 1);
      assertEquals(runs, 2);
      job.stop();
    },
  );
}

test(
  "Overrun protection still blocks a scheduled run after a shorter overlapping run ends",
  async function () {
    let release!: () => void;
    const held = new Promise<void>((resolve) => release = resolve);
    let calls = 0;
    const job = new Cron("* * * * * *", { protect: true }, async () => {
      if (++calls === 1) await held;
    });
    const first = job.trigger();
    await job.trigger();
    await sleep(1500);
    job.stop();
    release();
    await first;
    assertEquals(calls, 2);
  },
  { timeout: 5000 },
);

test("previousRun() is the start of a manually triggered run", async function () {
  const job = new Cron("* * * * *", { paused: true }, async () => {
    await sleep(300);
  });
  const before = Date.now();
  await job.trigger();
  assertEquals(job.previousRun()!.getTime() - before < 200, true);
  job.stop();
});

test("previousRun() stays at the last started run when an earlier run finishes after it", async function () {
  let release!: () => void;
  const held = new Promise<void>((resolve) => release = resolve);
  let calls = 0;
  const job = new Cron("* * * * *", { paused: true }, async () => {
    if (++calls === 1) await held;
  });
  const first = job.trigger();
  await sleep(50);
  await job.trigger();
  const secondStart = job.currentRun();
  release();
  await first;
  const previousRun = job.previousRun();
  await sleep(50);
  await job.trigger();
  const [thirdStart, afterThird] = [job.currentRun(), job.previousRun()];
  job.stop();
  assertEquals(previousRun, secondStart);
  assertEquals(afterThird, thirdStart);
});

test("Searches in different timezones don't affect each other", function () {
  const ref = new Date("2026-01-01T00:00:00Z");
  const tokyo = new Cron("0 0 12 * * *", { timezone: "Asia/Tokyo" });
  const newYork = new Cron("0 0 12 * * *", { timezone: "America/New_York" });
  for (let i = 0; i < 3; i++) {
    assertEquals(tokyo.nextRun(ref)?.toISOString(), "2026-01-01T03:00:00.000Z");
    assertEquals(newYork.nextRun(ref)?.toISOString(), "2026-01-01T17:00:00.000Z");
  }
});

test("nextRun() should not match a weekday on a day past the end of the month", function () {
  // With the default OR logic, 2023-02-31 used to be treated as Friday 2023-03-03
  const job = new Cron("0 0 1 * 5", { timezone: "UTC" });
  assertEquals(
    job.nextRun(new Date("2023-02-27T12:00:00Z"))?.toISOString(),
    "2023-03-01T00:00:00.000Z",
  );
  assertEquals(
    job.nextRuns(3, new Date("2023-02-27T12:00:00Z")).map((d) => d.toISOString()),
    ["2023-03-01T00:00:00.000Z", "2023-03-03T00:00:00.000Z", "2023-03-10T00:00:00.000Z"],
  );
});

test("previousRuns() should stay within calendar days across a short month", function () {
  const job = new Cron("0 0 1 * 5", { timezone: "UTC" });
  assertEquals(
    job.previousRuns(3, new Date("2023-03-02T12:00:00Z")).map((d) => d.toISOString()),
    ["2023-03-01T00:00:00.000Z", "2023-02-24T00:00:00.000Z", "2023-02-17T00:00:00.000Z"],
  );
});

test("AND day matching should cross a short month in both directions", function () {
  const job = new Cron("0 0 1 * 5", { timezone: "UTC", legacyMode: false });
  assertEquals(
    job.nextRun(new Date("2023-02-27T12:00:00Z"))?.toISOString(),
    "2023-09-01T00:00:00.000Z",
  );
  assertEquals(
    job.previousRuns(1, new Date("2023-03-02T12:00:00Z")).map((d) => d.toISOString()),
    ["2022-07-01T00:00:00.000Z"],
  );
});

test("previousRuns() should include a run earlier in the same second as the reference", function () {
  for (
    const options of [{}, { timezone: "UTC" }, { timezone: "Europe/Stockholm" }, { utcOffset: 60 }]
  ) {
    const everySecond = new Cron("* * * * * *", options);
    assertEquals(
      everySecond.previousRuns(2, new Date("2025-01-02T00:00:05.500Z")).map((d) => d.toISOString()),
      ["2025-01-02T00:00:05.000Z", "2025-01-02T00:00:04.000Z"],
    );
  }
  const daily = new Cron("0 0 0 * * *", { timezone: "UTC" });
  assertEquals(
    daily.previousRuns(1, new Date("2025-01-02T00:00:00.001Z")).map((d) => d.toISOString()),
    ["2025-01-02T00:00:00.000Z"],
  );
});

test("previousRuns() should keep the milliseconds of a string reference", function () {
  for (const timezone of [undefined, "UTC", "Europe/Stockholm"]) {
    const everySecond = new Cron("* * * * * *", { timezone });
    assertEquals(
      everySecond.previousRuns(1, "2025-01-02T00:00:05.500Z").map((d) => d.toISOString()),
      ["2025-01-02T00:00:05.000Z"],
    );
  }
  // Without Z, the string is wall clock time in the timezone of the job
  const stockholm = new Cron("* * * * * *", { timezone: "Europe/Stockholm" });
  assertEquals(
    stockholm.previousRuns(1, "2025-01-02T01:00:05.500").map((d) => d.toISOString()),
    ["2025-01-02T00:00:05.000Z"],
  );
});

test("previousRuns() from a fractional reference should keep interval and dayOffset", function () {
  // The run in the same second is only 0.5 seconds before the reference, less than the interval
  const interval = new Cron("* * * * * *", { timezone: "UTC", interval: 2 });
  assertEquals(
    interval.previousRuns(2, new Date("2025-01-02T00:00:05.500Z")).map((d) => d.toISOString()),
    ["2025-01-02T00:00:03.000Z", "2025-01-02T00:00:01.000Z"],
  );
  const shifted = new Cron("0 0 0 * * *", { timezone: "UTC", dayOffset: -1 });
  assertEquals(
    shifted.previousRuns(1, new Date("2025-01-01T00:00:00.001Z")).map((d) => d.toISOString()),
    ["2025-01-01T00:00:00.000Z"],
  );
});

test("previousRuns() from a fractional reference should keep an interval of one second", function () {
  // The run in the same second is only 0.5 seconds before the reference, less than the interval
  const job = new Cron("* * * * * *", { timezone: "UTC", interval: 1 });
  assertEquals(
    job.previousRuns(2, new Date("2025-01-02T00:00:05.500Z")).map((d) => d.toISOString()),
    ["2025-01-02T00:00:04.000Z", "2025-01-02T00:00:03.000Z"],
  );
  assertEquals(
    job.previousRuns(2, new Date("2025-01-02T00:00:05.000Z")).map((d) => d.toISOString()),
    ["2025-01-02T00:00:04.000Z", "2025-01-02T00:00:03.000Z"],
  );
  // The next run is not affected, it counts from a run on a whole second
  assertEquals(
    job.nextRun(new Date("2025-01-02T00:00:05.500Z"))?.toISOString(),
    "2025-01-02T00:00:06.000Z",
  );
});

test("msToNext() should keep the milliseconds of a string reference", function () {
  for (const timezone of [undefined, "UTC", "Europe/Stockholm"]) {
    const everySecond = new Cron("* * * * * *", { timezone });
    assertEquals(everySecond.msToNext("2025-01-02T00:00:05.500Z"), 500);
  }
});

test("completed jobs mark isStopped() and leave scheduledJobs", async function () {
  const suffix = Date.now().toString();
  const onceName = "CompletedOnce" + suffix;
  const maxName = "CompletedMax" + suffix;
  const untilName = "CompletedUntil" + suffix;
  const stopAt = new Date(Date.now() + 1100);

  const once = new Cron(new Date(Date.now() + 100), { name: onceName }, () => {});
  const max = new Cron("* * * * * *", { name: maxName, maxRuns: 1 }, () => {});
  const until = new Cron("* * * * * *", { name: untilName, stopAt }, () => {});

  await sleep(1600);

  for (const job of [once, max, until]) {
    assertEquals(job.isRunning(), false);
    assertEquals(job.isStopped(), true);
    assertEquals(job.nextRun(), null);
    assertEquals(scheduledJobs.includes(job), false);
  }

  const reused = new Cron("* * * * *", { name: onceName, paused: true });
  assertEquals(scheduledJobs.includes(reused), true);
  reused.stop();
});
