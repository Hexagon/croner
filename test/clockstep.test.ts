import { assertEquals } from "@std/assert";
import { test } from "@cross/test";
import { Cron } from "../src/croner.ts";

function useClock(initialTime: number) {
  const RealDate = Date;
  const realSetTimeout = globalThis.setTimeout;
  let now = initialTime;
  const delays: number[] = [];
  const timeouts: { callback: () => void; delay: number }[] = [];
  const PatchedDate = new Proxy(RealDate, {
    construct(target, args, newTarget) {
      return Reflect.construct(target, args.length === 0 ? [now] : args, newTarget);
    },
    get(target, property, receiver) {
      if (property === "now") {
        return () => now;
      }
      return Reflect.get(target, property, receiver);
    },
  });

  globalThis.Date = PatchedDate;
  globalThis.setTimeout = ((...args: unknown[]) => {
    const delay = Number(args[1] ?? 0);
    delays.push(delay);
    timeouts.push({ callback: args[0] as () => void, delay });
    return 0;
  }) as unknown as typeof setTimeout;

  return {
    delays,
    timeouts,
    setNow(time: number) {
      now = time;
    },
    restore() {
      globalThis.Date = RealDate;
      globalThis.setTimeout = realSetTimeout;
    },
  };
}

test("a forward clock step while arming must not skip the scheduled occurrence", async () => {
  const RealDate = Date;
  const target = new RealDate();
  target.setSeconds(target.getSeconds() + 2, 0);
  const targetMs = target.getTime();

  let clockReads = 0;
  let offsetMs = 0;
  const PatchedDate = new Proxy(RealDate, {
    construct(target, args, newTarget) {
      if (args.length === 0) {
        clockReads++;
        if (clockReads === 2) {
          const now = RealDate.now() + offsetMs;
          offsetMs += Math.max(targetMs - now, 0) + 5_000;
        }
        return Reflect.construct(target, [RealDate.now() + offsetMs], newTarget);
      }
      return Reflect.construct(target, args, newTarget);
    },
  });

  let fired = 0;
  const job = new Cron(`${target.getSeconds()} * * * * *`);
  globalThis.Date = PatchedDate;
  try {
    job.schedule(() => {
      fired++;
    });

    const deadline = targetMs + 1_200;
    while (RealDate.now() < deadline && fired === 0) {
      await new Promise<void>((resolve) => setTimeout(resolve, 20));
    }
    assertEquals(fired, 1, "the stepped-over occurrence should fire once");
  } finally {
    globalThis.Date = RealDate;
    job.stop();
  }
});

test("rearming uses a fresh clock after a synchronous callback", () => {
  const target = new Date();
  target.setSeconds(target.getSeconds() + 2, 0);
  const targetMs = target.getTime();
  const clock = useClock(targetMs - 1000);
  const job = new Cron("* * * * * *");

  try {
    job.schedule(() => {
      clock.setNow(targetMs + 2500);
    });
    clock.setNow(targetMs);
    (job as unknown as { _checkTrigger: (target: Date) => void })._checkTrigger(target);

    assertEquals(clock.delays.at(-1), 500);
  } finally {
    clock.restore();
    job.stop();
  }
});

test("rearming selects the interval cursor using the fresh clock", () => {
  const startAt = new Date();
  startAt.setSeconds(startAt.getSeconds() + 2, 0);
  const startAtMs = startAt.getTime();
  const clock = useClock(startAtMs - 1000);
  const job = new Cron("* * * * * *", {
    interval: 5,
    startAt,
  });

  try {
    job.schedule(() => {
      clock.setNow(startAtMs + 12_000);
    });
    clock.setNow(startAtMs);
    (job as unknown as { _checkTrigger: (target: Date) => void })._checkTrigger(startAt);

    assertEquals(clock.delays.at(-1), 3000);
  } finally {
    clock.restore();
    job.stop();
  }
});

/**
 * Schedules a job on a fake clock starting at `startTime`, follows the armed timers, and
 * returns when the job runs, until it has run `count` times or the clock passes `untilTime`.
 * The first `lateTimers` timers fire `lateMs` late, as when the event loop was blocked.
 */
function runTimes(
  job: Cron,
  startTime: number,
  untilTime: number,
  count: number,
  lateMs = 0,
  lateTimers = 1,
): number[] {
  const clock = useClock(startTime);
  let now = startTime;
  const runs: number[] = [];
  try {
    job.schedule(() => {
      runs.push(now);
    });
    let handled = 0;
    while (runs.length < count && now <= untilTime && clock.timeouts.length > handled) {
      const timer = clock.timeouts[handled++];
      now += timer.delay + (handled <= lateTimers ? lateMs : 0);
      clock.setNow(now);
      timer.callback();
    }
  } finally {
    clock.restore();
    job.stop();
  }
  return runs;
}

/**
 * When a job first runs on a fake clock, or null if it doesn't run before `untilTime`.
 * See runTimes.
 */
function firstRunAt(job: Cron, startTime: number, untilTime: number): number | null {
  return runTimes(job, startTime, untilTime, 1)[0] ?? null;
}

for (
  const { dayOffset, initialTime, occurrenceTime } of [
    {
      dayOffset: -1,
      initialTime: Date.UTC(2025, 0, 13),
      occurrenceTime: Date.UTC(2025, 0, 19, 12),
    },
    { dayOffset: 1, initialTime: Date.UTC(2025, 0, 14), occurrenceTime: Date.UTC(2025, 0, 14, 12) },
  ]
) {
  test(`dayOffset ${dayOffset} schedules the next shifted occurrence`, () => {
    const clock = useClock(initialTime);
    const job = new Cron("0 0 12 * * 1", { dayOffset, timezone: "UTC" });
    let fired = 0;

    try {
      job.schedule(() => {
        fired++;
      });

      // Delays are capped (see maxDelay in src/croner.ts), so the first armed
      // timeout re-arms without firing early, but the captured target always
      // stays the shifted occurrence.
      clock.setNow(initialTime + clock.timeouts[0].delay);
      clock.timeouts[0].callback();
      assertEquals(fired, 0);

      clock.setNow(occurrenceTime);
      clock.timeouts.at(-1)!.callback();
      assertEquals(fired, 1);
    } finally {
      clock.restore();
      job.stop();
    }
  });
}

test("dayOffset keeps scheduled targets within the execution window", () => {
  // The first base match after the clock is Jan 11, but its target Jan 9 is before startAt
  const startAt = Date.UTC(2025, 0, 15, 12);
  const negativeOffsetJob = new Cron("0 0 12 * * *", {
    dayOffset: -2,
    startAt: new Date(startAt),
    timezone: "UTC",
  });
  assertEquals(
    firstRunAt(negativeOffsetJob, Date.UTC(2025, 0, 10, 12), Date.UTC(2025, 0, 20)),
    startAt,
  );

  // The next target, Jan 16 12:00, is not before stopAt
  const positiveOffsetJob = new Cron("0 0 12 * * *", {
    dayOffset: 1,
    stopAt: new Date(Date.UTC(2025, 0, 16, 12)),
    timezone: "UTC",
  });
  assertEquals(
    firstRunAt(positiveOffsetJob, Date.UTC(2025, 0, 15, 12), Date.UTC(2025, 0, 20)),
    null,
  );
});

test("dayOffset shifts search bounds to include valid edge occurrences", () => {
  // Target Jan 15 12:00 is exactly startAt, from the base match on Jan 14
  const positiveOffsetJob = new Cron("0 0 12 * * *", {
    dayOffset: 1,
    startAt: new Date(Date.UTC(2025, 0, 15, 12)),
    timezone: "UTC",
  });
  assertEquals(
    firstRunAt(positiveOffsetJob, Date.UTC(2025, 0, 13, 12), Date.UTC(2025, 0, 20)),
    Date.UTC(2025, 0, 15, 12),
  );

  // Target Jan 15 12:00 is before stopAt, although its base match on Jan 16 is not
  const negativeOffsetJob = new Cron("0 0 12 * * *", {
    dayOffset: -1,
    stopAt: new Date(Date.UTC(2025, 0, 16, 12)),
    timezone: "UTC",
  });
  assertEquals(
    firstRunAt(negativeOffsetJob, Date.UTC(2025, 0, 14, 12), Date.UTC(2025, 0, 20)),
    Date.UTC(2025, 0, 15, 12),
  );
});

test("a protected job re-arms from the current clock after a backward step", async () => {
  const initialTime = Date.UTC(2025, 0, 1);
  const clock = useClock(initialTime);
  let finishRun!: () => void;
  const runDone = new Promise<void>((resolve) => {
    finishRun = resolve;
  });
  let protectCalls = 0;
  const job = new Cron("* * * * * *", { protect: () => protectCalls++ });

  try {
    job.schedule(async () => await runDone);
    clock.setNow(initialTime + 1000);
    clock.timeouts[0].callback();

    clock.setNow(initialTime);
    clock.timeouts.at(-1)!.callback();
    clock.setNow(initialTime + 1000);
    clock.timeouts.at(-1)!.callback();
    clock.timeouts.findLast((timeout) => timeout.delay === 0)?.callback();

    assertEquals(protectCalls, 1);
  } finally {
    finishRun();
    await runDone;
    clock.restore();
    job.stop();
  }
});

test("a non-protected job uses consistent timer and target after a backward clock step", () => {
  const initialTime = Date.UTC(2025, 0, 1, 0, 0, 0); // 00:00:00
  const clock = useClock(initialTime);
  const job = new Cron("* * * * * *"); // every second, no protect

  try {
    let fired = 0;
    job.schedule(() => {
      fired++;
    });

    // Advance 1s and fire → currentRun = 00:00:01
    clock.setNow(initialTime + 1000);
    clock.timeouts[0].callback();
    assertEquals(fired, 1);

    // Step backward and re-arm from the current clock.
    clock.setNow(initialTime);
    clock.timeouts.at(-1)!.callback();
    assertEquals(clock.delays.at(-1), 1000);

    // The timer must target 00:00:01, not the stale 00:00:02.
    clock.setNow(initialTime + 1000);
    clock.timeouts.at(-1)!.callback();
    assertEquals(fired, 2);
  } finally {
    clock.restore();
    job.stop();
  }
});

for (
  const { name, pattern, interval, end, next, maxSearches, manual } of [
    {
      name: "regular gaps",
      pattern: "*/2",
      interval: 2,
      end: "2026-01-02T00:00:02Z",
      next: 2,
      maxSearches: 4,
    },
    {
      name: "irregular gaps",
      pattern: "0,4,19,56",
      interval: 5,
      end: "2026-01-02T12:00:02Z",
      next: 2,
      maxSearches: 7,
      manual: true,
    },
    {
      name: "a DST jump",
      pattern: "*/2",
      interval: 2,
      end: "2026-03-29T12:00:02Z",
      next: 2,
      maxSearches: 4,
      manual: true,
    },
  ]
) {
  test(`nextRun() skips the interval walk after a clock jump with ${name}`, async () => {
    const endMs = Date.parse(end);
    const first = endMs - 86_400_000;
    const clock = useClock(first - 2000);
    const job = new Cron(`${pattern} * * * * *`, { interval, timezone: "Europe/Stockholm" });
    try {
      if (manual) {
        clock.setNow(first);
        await job.trigger();
      } else {
        job.schedule(() => {});
        clock.setNow(first);
        clock.timeouts[0].callback();
      }
      job.pause();

      const internal = job as unknown as { _findOccurrence: (...args: unknown[]) => unknown };
      const find = internal._findOccurrence.bind(job);
      let searches = 0;
      internal._findOccurrence = (...args: unknown[]) => {
        searches++;
        return find(...args);
      };

      clock.setNow(endMs);
      assertEquals(job.nextRun(), new Date(endMs + next * 1000));
      assertEquals(searches <= maxSearches, true, `${searches} searches`);
    } finally {
      job.stop();
      clock.restore();
    }
  });
}

for (
  const { pattern, interval, timezone, first, days, next, maxSearches } of [
    {
      pattern: "*/2 * * * * *",
      interval: 3,
      timezone: "UTC",
      first: "2026-01-01T00:00:00Z",
      days: 1,
      next: "2026-01-02T00:00:04Z",
      maxSearches: 200,
    },
    {
      pattern: "* * * * 1-11 *",
      interval: 2,
      timezone: "Europe/Stockholm",
      first: "2026-01-01T00:00:00Z",
      days: 10,
      next: "2026-01-11T00:00:02Z",
      maxSearches: 1000,
    },
    {
      pattern: "* * 9-17 * * *",
      interval: 2,
      timezone: "Europe/Stockholm",
      first: "2026-01-01T09:00:00Z",
      days: 1,
      next: "2026-01-02T09:00:02Z",
      maxSearches: 1000,
    },
    {
      pattern: "* * * * * *",
      interval: 7,
      timezone: "Europe/Stockholm",
      first: "2026-03-28T12:00:00Z",
      days: 3,
      next: "2026-03-31T12:00:03Z",
      maxSearches: 3000,
    },
  ]
) {
  test(`nextRun() skips repeating minutes or hours after a clock jump with ${pattern}, interval ${interval}`, async () => {
    const firstMs = Date.parse(first);
    const clock = useClock(firstMs);
    const job = new Cron(pattern, { interval, timezone });
    try {
      await job.trigger();
      job.pause();

      const internal = job as unknown as { _findOccurrence: (...args: unknown[]) => unknown };
      const find = internal._findOccurrence.bind(job);
      let searches = 0;
      internal._findOccurrence = (...args: unknown[]) => {
        searches++;
        return find(...args);
      };

      clock.setNow(firstMs + days * 86_400_000 + 1);
      assertEquals(job.nextRun(), new Date(next));
      assertEquals(searches <= maxSearches, true, `${searches} searches`);
    } finally {
      job.stop();
      clock.restore();
    }
  });
}

test("an interval cannot anchor after a clock jump from before year 1", async () => {
  const clock = useClock(Date.parse("0000-12-31T23:00:00Z"));
  const job = new Cron("*/2 * * * * *", { interval: 2, timezone: "UTC" });
  try {
    await job.trigger();
    clock.setNow(Date.parse("0001-01-01T00:00:00Z"));
    assertEquals(job.nextRun(), null);
  } finally {
    job.stop();
    clock.restore();
  }
});

for (
  const { pattern, interval, skipped, expected } of [
    { pattern: "0 * * * * *", interval: 0, skipped: 120, expected: [60, 180] },
    { pattern: "0,45 * * * * *", interval: 45, skipped: 105, expected: [45, 165] },
  ]
) {
  test(`resuming ${pattern} after a skipped run waits for the next match`, () => {
    const start = Date.UTC(2025, 0, 1);
    const clock = useClock(start);
    const job = new Cron(pattern, { interval, timezone: "UTC" });
    const runs: number[] = [];
    let elapsed = 0;

    try {
      job.schedule(() => {
        runs.push(elapsed);
      });
      for (const timer of clock.timeouts) {
        elapsed += timer.delay / 1000;
        if (elapsed > expected[1]) break;
        clock.setNow(start + elapsed * 1000);
        if (elapsed === skipped) job.pause();
        timer.callback();
        if (elapsed === skipped) job.resume();
      }
      assertEquals(runs, expected);
    } finally {
      clock.restore();
      job.stop();
    }
  });
}

for (const interval of [20, 30, 31, 45, 75]) {
  test(`interval ${interval} runs ${interval} seconds apart`, () => {
    // Timers wait at most 30 seconds (see maxDelay in src/croner.ts). The first run is not
    // delayed by the interval, so it is the first match, 00:00:01, with or without startAt.
    const initialTime = Date.UTC(2025, 0, 1);
    for (const startAt of [undefined, new Date(initialTime + 1000)]) {
      const job = new Cron("* * * * * *", { interval, startAt });
      const runs = runTimes(job, initialTime, initialTime + 10 * interval * 1000, 4);
      assertEquals(
        runs.map((run) => (run - initialTime) / 1000),
        [1, 1 + interval, 1 + 2 * interval, 1 + 3 * interval],
      );
    }
  });
}

test("interval with startAt stays on the startAt grid after a late run", () => {
  // The runs are due at 00:00:01, 00:00:06, 00:00:11 and so on. The first run is a second late.
  // It counts from when it was due, so 00:00:06 is not skipped.
  const initialTime = Date.UTC(2025, 0, 1);
  const job = new Cron("* * * * * *", { interval: 5, startAt: new Date(initialTime + 1000) });
  const runs = runTimes(job, initialTime, initialTime + 60_000, 4, 1000);
  assertEquals(runs.map((run) => (run - initialTime) / 1000), [2, 6, 11, 16]);
});

test("interval with startAt keeps running when every timer is late", () => {
  // Each run is at second 1, 6, 11 and so on, plus the second the timer is late
  const initialTime = Date.UTC(2025, 0, 1);
  const job = new Cron("* * * * * *", { interval: 5, startAt: new Date(initialTime + 1000) });
  const runs = runTimes(job, initialTime, initialTime + 60_000, 4, 1000, Infinity);
  assertEquals(runs.map((run) => (run - initialTime) / 1000), [2, 7, 12, 17]);
});

test("a late run does not skip the next startAt match across capped waits", () => {
  // The run due at second 1 starts at 2. The next ones are at 46 and 91, and the timer waking up
  // every 30 seconds in between must not trigger the job.
  const initialTime = Date.UTC(2025, 0, 1);
  const job = new Cron("* * * * * *", { interval: 45, startAt: new Date(initialTime + 1000) });
  const runs = runTimes(job, initialTime, initialTime + 180_000, 3, 1000);
  assertEquals(runs.map((run) => (run - initialTime) / 1000), [2, 46, 91]);
});

for (
  const { startAtSecond, expected } of [
    { startAtSecond: undefined, expected: [1, 8, 18, 28] },
    { startAtSecond: 1, expected: [1, 8, 21, 31] },
  ]
) {
  test(`the interval counts from a manual trigger, startAt at second ${startAtSecond}`, () => {
    const start = Date.UTC(2025, 0, 1);
    const clock = useClock(start);
    const job = new Cron("* * * * * *", {
      interval: 10,
      startAt: startAtSecond ? new Date(start + startAtSecond * 1000) : undefined,
      timezone: "UTC",
    });
    const runs: number[] = [];
    let elapsed = 0;
    // The second each timer is due at
    const due: number[] = [];
    const act = (second: number, action: () => void) => {
      elapsed = second;
      clock.setNow(start + elapsed * 1000);
      action();
      while (due.length < clock.timeouts.length) {
        due.push(elapsed + clock.timeouts[due.length].delay / 1000);
      }
    };
    const fireLastTimer = () => act(due.at(-1)!, clock.timeouts.at(-1)!.callback);

    try {
      act(0, () => job.schedule(() => void runs.push(elapsed)));
      fireLastTimer();
      act(8, () => job.trigger());
      const next = job.nextRun()?.getTime();
      while (runs.length < 4 && elapsed < 60) fireLastTimer();
      assertEquals(runs, expected);
      assertEquals(next, start + expected[2] * 1000);
    } finally {
      clock.restore();
      job.stop();
    }
  });
}

test("nextRun() with startAt and interval gives the run after a manual trigger", async () => {
  // Every other Friday at 09:00: 2, 16 and 30 January, 13 February
  const every2Weeks = { interval: 14 * 86400, startAt: "2026-01-02T09:00:00Z", timezone: "UTC" };
  type Case = {
    trigger: string;
    now?: string;
    pattern?: string;
    options?: Record<string, string>;
    next: string[];
  };
  const cases: Case[] = [
    // The run the day after is too soon
    { trigger: "2026-01-15T12:00:00Z", next: ["2026-01-30", "2026-02-13"] },
    // The run on 16 January is one second less than the interval away, and exactly the interval
    { trigger: "2026-01-02T09:00:01Z", next: ["2026-01-30", "2026-02-13"] },
    { trigger: "2026-01-02T09:00:00Z", next: ["2026-01-16", "2026-01-30"] },
    // The interval has passed since the manual run
    {
      trigger: "2026-01-15T12:00:00Z",
      now: "2026-01-30T12:00:00Z",
      next: ["2026-02-13", "2026-02-27"],
    },
    // A manual run before startAt does not delay the first run, one after it does
    { trigger: "2026-01-01T12:00:00Z", next: ["2026-01-02", "2026-01-16"] },
    {
      trigger: "2026-01-08T13:00:00Z",
      options: { startAt: "2026-01-08T12:00:00Z" },
      next: ["2026-01-23", "2026-02-06"],
    },
    // The clock went back to before the manual run
    {
      trigger: "2026-01-15T12:00:00Z",
      now: "2026-01-14T12:00:00Z",
      next: ["2026-01-16", "2026-01-30"],
    },
    // The clock goes forward on 29 March, so 10 April is an hour less than the interval after
    // the run that is skipped, 27 March
    {
      trigger: "2026-03-26T12:00:00Z",
      pattern: "0 0 11 * * FRI",
      options: { startAt: "2026-03-13T11:00:00", timezone: "Europe/Paris" },
      next: ["2026-04-17", "2026-05-01"],
    },
    // No run is left after the one that is too soon
    {
      trigger: "2026-01-15T12:00:00Z",
      options: { stopAt: "2026-01-30T00:00:00Z" },
      next: [],
    },
    { trigger: "2026-12-04T09:00:01Z", pattern: "0 0 9 * * FRI 2026", next: [] },
    { trigger: "2026-12-17T12:00:00Z", pattern: "0 0 9 * * FRI 2026", next: [] },
    // The interval does not apply to a one-off date
    { trigger: "2026-01-15T12:00:00Z", pattern: "2026-01-16T09:00:00Z", next: ["2026-01-16"] },
  ];
  for (const { trigger, now = trigger, pattern = "0 0 9 * * FRI", options, next } of cases) {
    const clock = useClock(Date.parse(trigger));
    try {
      const job = new Cron(pattern, { ...every2Weeks, ...options });
      await job.trigger();
      clock.setNow(Date.parse(now));
      const runs = next.map((day) => new Date(`${day}T09:00:00Z`));
      assertEquals(job.nextRun(), runs[0] ?? null);
      assertEquals(job.msToNext(), runs.length ? runs[0].getTime() - Date.parse(now) : null);
      assertEquals(job.nextRuns(2), runs);
      const iterator = job.enumerate();
      assertEquals([iterator.next().value, iterator.next().value], [runs[0], runs[1]]);
    } finally {
      clock.restore();
    }
  }
});

test("nextRun() from a date ignores a manual trigger with startAt and interval", async () => {
  const clock = useClock(Date.UTC(2026, 0, 15, 12));
  try {
    const options = { interval: 14 * 86400, startAt: "2026-01-02T09:00:00Z", timezone: "UTC" };
    const job = new Cron("0 0 9 * * FRI", options);
    await job.trigger();
    const next = new Date("2026-01-16T09:00:00Z");
    assertEquals(job.nextRun(new Date("2026-01-15T12:00:00Z")), next);
    assertEquals(job.nextRuns(1, new Date("2026-01-15T12:00:00Z")), [next]);
  } finally {
    clock.restore();
  }
});

for (
  const { name, pattern, interval, days, maxSearches } of [
    // Every walk step finds a run, without a cycle to skip, so the walk stops at its limit
    {
      name: "many runs",
      pattern: "* 1-59 1-23 1-28 * *",
      interval: 2,
      days: 30,
      maxSearches: 3200,
    },
    // More than the longest time the walk covers
    { name: "a long time", pattern: "* * * * * *", interval: 10, days: 20_000, maxSearches: 100 },
  ]
) {
  test(`nextRun() after a pause with ${name} counts the interval from now`, async () => {
    const firstMs = Date.parse("2026-06-10T12:00:00Z");
    const clock = useClock(firstMs);
    const job = new Cron(pattern, { interval, timezone: "Europe/Stockholm" }, () => {});
    try {
      job.pause();
      await job.trigger();

      const internal = job as unknown as { _findOccurrence: (...args: unknown[]) => unknown };
      const find = internal._findOccurrence.bind(job);
      let searches = 0;
      internal._findOccurrence = (...args: unknown[]) => {
        searches++;
        return find(...args);
      };

      const nowMs = firstMs + days * 86_400_000 + 500;
      clock.setNow(nowMs);
      const next = job.nextRun()!.getTime();
      assertEquals(searches <= maxSearches, true, `${searches} searches`);
      // As 11.2.1 did, the next run is the first match at least the interval from now
      assertEquals(next >= nowMs + (interval - 1) * 1000, true, new Date(next).toISOString());
      assertEquals(next <= nowMs + (interval + 60) * 1000, true, new Date(next).toISOString());
      // Later calls continue from there and give the same run
      clock.setNow(nowMs + 1000);
      assertEquals(job.nextRun()?.getTime(), next);
    } finally {
      job.stop();
      clock.restore();
    }
  });
}

test("a resumed job runs after a long pause when the walk is too long, with an interval over 30 s", async () => {
  const firstMs = Date.parse("2026-06-10T12:00:00Z");
  const clock = useClock(firstMs);
  let runs = 0;
  const job = new Cron("* * * * * *", { interval: 120, timezone: "Europe/Stockholm" }, () => {
    runs++;
  });
  try {
    job.pause();
    await job.trigger();
    assertEquals(runs, 1);
    const nowMs = firstMs + 40 * 86_400_000;
    clock.setNow(nowMs);
    job.resume();
    // Each wakeup, capped at 30 s, keeps the target, so the job runs instead of moving it ahead
    const target = job.nextRun()!.getTime();
    for (let t = nowMs; runs === 1 && t <= target + 30_000; t += 30_000) {
      clock.setNow(Math.min(t, target));
      clock.timeouts.at(-1)!.callback();
      if (t < target) assertEquals(job.nextRun()?.getTime(), target);
    }
    assertEquals(runs, 2);
  } finally {
    job.stop();
    clock.restore();
  }
});

test("a late paused timer preserves an interval reset made by nextRun()", async () => {
  const first = Date.parse("2026-06-10T12:00:00Z");
  const now = first + 31 * 86_400_000 + 1000;
  const interval = 3601;
  const expected = now + interval * 1000;
  const clock = useClock(first - 1000);
  const runs: number[] = [];
  const job = new Cron("* * * * * *", { interval, timezone: "UTC", maxRuns: 2 }, () => {
    runs.push(Date.now());
  });
  try {
    clock.setNow(first);
    clock.timeouts.at(-1)!.callback();
    await Promise.resolve();
    job.pause();
    clock.setNow(now);
    assertEquals(job.nextRun()?.getTime(), expected);

    // The pending poll still has the target from before the clock jump.
    clock.timeouts.at(-1)!.callback();
    assertEquals(runs, [first]);
    assertEquals(job.nextRun()?.getTime(), expected);

    job.resume();
    clock.setNow(expected);
    clock.timeouts.at(-1)!.callback();
    assertEquals(runs, [first, expected]);
  } finally {
    job.stop();
    clock.restore();
  }
});

test("an unpaused job keeps its next run with an interval over 31 days", async () => {
  const first = Date.parse("2026-01-01T00:00:00Z");
  const second = Date.parse("2026-03-01T00:00:00Z");
  const clock = useClock(first - 1000);
  const runs: number[] = [];
  const job = new Cron("0 0 1 * *", { timezone: "UTC", interval: 45 * 86400 }, () => {
    runs.push(Date.now());
  });
  try {
    // Deliver one wakeup per UTC day instead of following every capped timer.
    for (let now = first; now <= second; now += 86_400_000) {
      clock.setNow(now);
      clock.timeouts.at(-1)!.callback();
      if (now < second) assertEquals(job.nextRun(), new Date(second));
      if (runs.at(-1) === now) await Promise.resolve();
    }
    assertEquals(runs, [first, second]);
  } finally {
    job.stop();
    clock.restore();
  }
});

test("nextRun() with a sparse pattern and a short interval does not scan the recent windows", async () => {
  const firstMs = Date.parse("2026-06-10T12:00:00Z");
  const clock = useClock(firstMs);
  const job = new Cron("0 0 * * * *", { interval: 5, timezone: "Europe/Stockholm" });
  try {
    await job.trigger();
    const internal = job as unknown as { _findOccurrence: (...args: unknown[]) => unknown };
    const find = internal._findOccurrence.bind(job);
    let searches = 0;
    internal._findOccurrence = (...args: unknown[]) => {
      searches++;
      return find(...args);
    };
    clock.setNow(firstMs + 30 * 60_000);
    assertEquals(job.nextRun(), new Date("2026-06-10T13:00:00Z"));
    assertEquals(searches <= 4, true, `${searches} searches`);
  } finally {
    job.stop();
    clock.restore();
  }
});

test("nextRun() of a stopped interval job does no lookback", async () => {
  const firstMs = Date.parse("2026-06-10T12:00:00Z");
  const clock = useClock(firstMs);
  const job = new Cron("* * * * * *", { interval: 2, timezone: "Europe/Stockholm" });
  try {
    await job.trigger();
    job.stop();
    const internal = job as unknown as { _findOccurrence: (...args: unknown[]) => unknown };
    let searches = 0;
    const find = internal._findOccurrence.bind(job);
    internal._findOccurrence = (...args: unknown[]) => {
      searches++;
      return find(...args);
    };
    clock.setNow(firstMs + 10 * 86_400_000);
    assertEquals(job.nextRun(), null);
    assertEquals(searches, 0);
  } finally {
    clock.restore();
  }
});

test("a paused one-off job that is due now waits a second between checks", () => {
  const nowMs = Date.parse("2026-06-10T12:00:00Z");
  const clock = useClock(nowMs);
  let runs = 0;
  // Due exactly now, so the wait is 0 rather than negative
  const job = new Cron(new Date(nowMs), { paused: true }, () => {
    runs++;
  });
  try {
    assertEquals(clock.delays.at(-1), 1000);
    // Each check while paused waits a second again, also when the clock has not moved
    clock.timeouts.at(-1)!.callback();
    assertEquals(clock.delays.at(-1), 1000);
    assertEquals(runs, 0);
    assertEquals(clock.timeouts.length, 2);
  } finally {
    job.stop();
    clock.restore();
  }
});

test("isRunning() stays true until an overdue one-off timer fires", () => {
  const targetMs = Date.parse("2026-06-10T12:00:05Z");
  const clock = useClock(targetMs - 1000);
  const runs: number[] = [];
  let runningInCallback: boolean | undefined;
  const job = new Cron(new Date(targetMs), { utcOffset: 0 }, () => {
    runningInCallback = job.isRunning();
    runs.push(Date.now());
  });
  try {
    assertEquals(job.isRunning(), true);
    // The clock is more than a second past the target, but the armed timer has not fired yet.
    clock.setNow(targetMs + 2000);
    assertEquals(job.nextRun(), null);
    assertEquals(job.isRunning(), true);
    job.pause();
    assertEquals(job.isRunning(), false);
    job.resume();
    assertEquals(job.isRunning(), true);

    clock.timeouts.at(-1)!.callback();
    assertEquals(runs, [targetMs + 2000]);
    assertEquals(runningInCallback, false);
    assertEquals(job.isRunning(), false);
    assertEquals(job.isStopped(), true);
  } finally {
    job.stop();
    clock.restore();
  }
});
