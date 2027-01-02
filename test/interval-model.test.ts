import { assertEquals } from "@std/assert";
import { test } from "@cross/test";
import { Cron, type CronOptions } from "../src/croner.ts";

/**
 * Compares jobs with `interval` to a model of the rules, through random schedules and events.
 *
 * The rules, where a match is a time the job would run at without `interval`:
 *
 * 1. With `startAt`, the runs are the first match from `startAt` on, then each first match at
 *    least `interval` seconds after the one before. A run that starts late, or is skipped because
 *    the job is paused or blocked, does not move the ones after it.
 * 2. Without `startAt`, the same is counted from when the last run started.
 * 3. A manual `trigger()` counts as a run: with `startAt`, times on the grid less than `interval`
 *    seconds after it are skipped. One made before `startAt` does not count.
 * 4. `nextRun()`, `nextRuns(n)`, `msToNext()` and `enumerate()` without a date say when the job
 *    runs next.
 *
 * If one of these tests fails, either the change breaks a rule or the rule is meant to change. In
 * the second case, change it here and in the README, not only in one method.
 */

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

/** Pseudorandom numbers from a seed, so that a failure can be repeated (mulberry32) */
function random(seed: number): () => number {
  return () => {
    seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

/** A fake clock that runs the timers of one job in order */
function useClock(initialTime: number) {
  const RealDate = Date;
  const realSetTimeout = globalThis.setTimeout;
  const realClearTimeout = globalThis.clearTimeout;
  const timers = new Map<number, { callback: () => void; at: number }>();
  let id = 0;
  const clock = {
    now: initialTime,
    /** The next timer */
    timer() {
      let first: [number, { callback: () => void; at: number }] | undefined;
      for (const entry of timers) if (!first || entry[1].at < first[1].at) first = entry;
      return first;
    },
    fire(late = 0) {
      const [key, timer] = clock.timer()!;
      timers.delete(key);
      clock.now = Math.max(clock.now, timer.at) + late;
      timer.callback();
    },
    /** Moves the clock back. The timers wait as long as before. */
    back(ms: number) {
      clock.now -= ms;
      for (const timer of timers.values()) timer.at -= ms;
    },
    restore() {
      globalThis.Date = RealDate;
      globalThis.setTimeout = realSetTimeout;
      globalThis.clearTimeout = realClearTimeout;
    },
  };
  globalThis.Date = new Proxy(RealDate, {
    construct(target, args, newTarget) {
      return Reflect.construct(target, args.length === 0 ? [clock.now] : args, newTarget);
    },
    get(target, property, receiver) {
      return property === "now" ? () => clock.now : Reflect.get(target, property, receiver);
    },
  }) as DateConstructor;
  globalThis.setTimeout = ((callback: () => void, delay = 0) => {
    timers.set(++id, { callback, at: clock.now + delay });
    return id;
  }) as unknown as typeof setTimeout;
  globalThis.clearTimeout =
    ((key: number) => void timers.delete(key)) as unknown as typeof clearTimeout;
  return clock;
}

/** Lets the job finish what it does after a run */
async function settle() {
  for (let i = 0; i < 6; i++) await Promise.resolve();
}

for (const skipWith of ["pause", "protect"]) {
  test(`interval counts a run skipped by ${skipWith} after a late start`, async () => {
    const start = Date.UTC(2026, 0, 1);
    const clock = useClock(start);
    const runs: number[] = [];
    let finish!: () => void;
    const busy = new Promise<void>((resolve) => finish = resolve);
    const job = new Cron("* * * * * *", {
      utcOffset: 0,
      interval: 5,
      protect: skipWith === "protect",
    });
    try {
      job.schedule(async () => {
        runs.push(clock.now - start);
        if (skipWith === "protect" && runs.length === 1) await busy;
      });
      clock.fire(5); // The first run starts just after 00:00:01.
      if (skipWith === "pause") job.pause();
      assertEquals(clock.timer()![1].at, start + 6000);
      clock.fire(); // Skip 00:00:06 on time, then unblock before the next timer fires.
      if (skipWith === "pause") job.resume();
      finish();
      await settle();

      const next = job.nextRun();
      const following = job.nextRuns(2);
      const wait = job.msToNext();
      const iterator = job.enumerate();
      const enumerated = [iterator.next().value, iterator.next().value];
      clock.fire(1); // Node delivers a zero-delay timer at least 1 ms later.
      assertEquals(runs, [1005, 11001]);
      const expected = [new Date(start + 11000), new Date(start + 16000)];
      assertEquals(next, expected[0]);
      assertEquals(following, expected);
      assertEquals(wait, 5000);
      assertEquals(enumerated, expected);
    } finally {
      finish();
      job.stop();
      clock.restore();
    }
  });
}

for (const skipWith of ["pause", "protect"]) {
  test(`an interval remembers a run skipped by ${skipWith} after a clock correction`, async () => {
    for (const jump of [10_000, 200_000]) {
      const start = Date.UTC(2026, 0, 1);
      const clock = useClock(start);
      const runs: number[] = [];
      let finish!: () => void;
      const busy = new Promise<void>((resolve) => finish = resolve);
      const job = new Cron("* * * * * *", {
        interval: 5,
        utcOffset: 0,
        protect: skipWith === "protect",
      });
      try {
        job.schedule(() => {
          runs.push(clock.now - start);
          if (skipWith === "protect" && runs.length === 1) return busy;
        });
        clock.fire(5); // First run starts at 00:00:01.005.
        if (skipWith === "pause") job.pause();
        clock.fire(); // Skip 00:00:06; the next target is 00:00:11.
        if (skipWith === "pause") job.resume();
        finish();
        await settle();

        clock.back(-jump);
        assertEquals(job.nextRun(), new Date(start + 11_000 + jump));
        clock.now += 4999;
        clock.back(jump + 4999); // Correct the wall clock to 00:00:06, not before the skipped run.
        clock.fire(); // The previously armed timer wakes at 00:00:06.001, before its target.
        const next = job.nextRun();
        clock.fire();

        assertEquals({ next, runs }, { next: new Date(start + 11_000), runs: [1005, 11_000] });
      } finally {
        finish();
        job.stop();
        clock.restore();
      }
    }
  });
}

for (const withStopAt of [false, true]) {
  test(`a time due during the callback still runs ${withStopAt ? "with" : "without"} stopAt`, async () => {
    const start = Date.UTC(2026, 0, 1);
    const clock = useClock(start);
    const runs: number[] = [];
    const predictions: unknown[] = [];
    const job = new Cron("* * * * * *", {
      utcOffset: 0,
      interval: 1,
      stopAt: withStopAt ? new Date(start + 2500) : undefined,
    });
    const predict = () => {
      const iterator = job.enumerate();
      return [job.nextRun(), job.nextRuns(2), job.msToNext(), [
        iterator.next().value,
        iterator.next().value,
      ]];
    };
    try {
      job.schedule(() => {
        runs.push(clock.now - start);
        if (runs.length !== 1) return;
        predictions.push(predict());
        clock.now += 5;
        predictions.push(predict());
      });
      clock.fire(995);
      predictions.push(predict());
      if (clock.timer()) clock.fire(1);
      await settle();

      assertEquals(runs, [1995, 2001]);
      const next = new Date(start + 2000);
      const following = withStopAt ? [next] : [next, new Date(start + 3000)];
      const enumerated = [next, following[1]];
      assertEquals(predictions, [5, 0, 0].map((wait) => [next, following, wait, enumerated]));
    } finally {
      job.stop();
      clock.restore();
    }
  });
}

test("a run due during the callback still runs in a named timezone", async () => {
  const start = Date.UTC(2026, 0, 1, 9, 30); // 11:30 in Sofia. First coffee, double espresso.
  const clock = useClock(start);
  const shots: number[] = [];
  const job = new Cron("* * * * * *", {
    timezone: "Europe/Sofia",
    interval: 1,
    stopAt: new Date(start + 2500),
  });
  try {
    job.schedule(() => {
      shots.push(clock.now - start);
      if (shots.length === 1) clock.now += 5;
    });
    clock.fire(995); // Starts at 1.995s and finishes just as the last run is due.
    const next = job.nextRun();
    if (clock.timer()) clock.fire(1);
    await settle();
    assertEquals(shots, [1995, 2001]);
    assertEquals(next, new Date(start + 2000));
  } finally {
    job.stop();
    clock.restore();
  }
});

test("a sub-second run does not corrupt short-cycle interval skipping", async () => {
  // 3 ms shifts localMs - ms by -3_000_000 in the key, colliding :50:00.003 with :00:00.000.
  for (const useLocal of [false, true]) {
    const wall = (hour: number, minute: number, second = 0) =>
      useLocal
        ? new Date(2026, 0, 1, hour, minute, second).getTime()
        : Date.UTC(2026, 0, 1, hour, minute, second);
    const clock = useClock(wall(0, 49, 59));
    const options: CronOptions = useLocal ? { interval: 4200 } : { interval: 4200, utcOffset: 0 };
    const job = new Cron("0,50 * * * *", options);
    try {
      job.schedule(() => {});
      clock.fire(3); // Starts at 00:50:00.003; grid runs are 02:00, 03:50, 05:00, 06:50, 08:00.
      job.pause();
      await settle();

      clock.now = wall(6, 0);
      const expected = [new Date(wall(6, 50)), new Date(wall(8, 0))];
      assertEquals(job.nextRun(), expected[0]);
      assertEquals(job.nextRuns(2), expected);
      assertEquals(job.msToNext(), 50 * MINUTE);
      const iterator = job.enumerate();
      assertEquals([iterator.next().value, iterator.next().value], expected);

      clock.now = wall(6, 40);
      assertEquals(job.nextRun(), expected[0]);
    } finally {
      job.stop();
      clock.restore();
    }
  }
});

test("a sub-second run does not corrupt daily interval cycle skipping", async () => {
  // 1-day period: 50 ms shifts the key by 13h 53m 20s, colliding 13:53:20.050 with 00:00:00.000.
  const clock = useClock(Date.UTC(2026, 0, 1, 13, 53, 20, 50));
  const job = new Cron("0 0 * * *", { interval: 129600, utcOffset: 0, paused: true }, () => {});
  try {
    await job.trigger();
    // Grid runs: Jan 4, 6, 8, 10, 12, 14 -> next run after Jan 15 12:00 is Jan 16 00:00.
    clock.now = Date.UTC(2026, 0, 15, 12, 0, 0);
    assertEquals(job.nextRun(), new Date(Date.UTC(2026, 0, 16, 0, 0, 0)));
  } finally {
    job.stop();
    clock.restore();
  }
});

test("a sub-second run does not corrupt weekly interval cycle skipping", async () => {
  // 7-day period: 432 ms shifts the key by 5 days, colliding Tue 00:00:00.432 with Thu 00:00:00.
  const clock = useClock(Date.UTC(2026, 0, 5, 23, 59, 59));
  const job = new Cron("0 0 * * MON-FRI", { interval: 129600, utcOffset: 0 });
  try {
    job.schedule(() => {});
    clock.fire(432); // Tuesday Jan 6 00:00:00.432.
    job.pause();
    await settle();

    // Grid runs: Jan 6, 8, 12, 14, 16, 19, 21 -> next run after Jan 22 18:00 is Fri Jan 23.
    clock.now = Date.UTC(2026, 0, 22, 18, 0, 0);
    assertEquals(job.nextRun(), new Date(Date.UTC(2026, 0, 23, 0, 0, 0)));
  } finally {
    job.stop();
    clock.restore();
  }
});

test("isRunning() stays true when the next startAt slot is armed after a late run", async () => {
  const startAt = Date.UTC(2026, 0, 1, 0, 0, 5);
  const clock = useClock(startAt - SECOND);
  const job = new Cron("*/5 * * * * *", {
    utcOffset: 0,
    interval: 5,
    startAt: new Date(startAt),
    stopAt: new Date(startAt + 10 * SECOND),
  });
  const runs: number[] = [];
  try {
    job.schedule(() => void runs.push(clock.now));
    assertEquals(job.isRunning(), true);
    clock.fire(SECOND);

    assertEquals(job.nextRun(), new Date(startAt + 5 * SECOND));
    assertEquals(clock.timer()![1].at - clock.now, 4 * SECOND);
    const running = job.isRunning();
    clock.fire();
    await settle();
    assertEquals(runs, [startAt + SECOND, startAt + 5 * SECOND]);
    assertEquals(job.isRunning(), false);
    assertEquals(running, true);
  } finally {
    job.stop();
    clock.restore();
  }
});

test("isRunning() stays true until the overdue last recurring timer is delivered", async () => {
  const startAt = Date.UTC(2026, 0, 1, 0, 0, 5);
  const clock = useClock(startAt - SECOND);
  const job = new Cron("*/5 * * * * *", {
    utcOffset: 0,
    interval: 5,
    startAt: new Date(startAt),
    stopAt: new Date(startAt + 10 * SECOND),
  });
  const runs: number[] = [];
  try {
    job.schedule(() => void runs.push(clock.now));
    clock.fire();
    assertEquals(clock.timer()![1].at, startAt + 5 * SECOND);
    // The clock has passed the last target, but its timer has not fired yet.
    clock.now = startAt + 6 * SECOND;
    assertEquals(job.nextRun(), null);
    const running = job.isRunning();
    clock.fire();
    await settle();
    assertEquals(runs, [startAt, startAt + 6 * SECOND]);
    assertEquals(clock.timer(), undefined);
    assertEquals(job.isRunning(), false);
    assertEquals(running, true);
  } finally {
    job.stop();
    clock.restore();
  }
});

const shapes = [
  {
    patterns: ["* * * * * *", "*/7 * * * * *", "0,45 * * * * *"],
    intervals: [2, 5, 31, 45, 75],
    length: 4 * MINUTE,
  },
  {
    patterns: ["* * * * *", "*/20 * * * *", "7,8,30 * * * *"],
    intervals: [60, 90, 300, 1200, 3600],
    length: 4 * HOUR,
  },
  { patterns: ["0 * * * *", "30 1,2,3 * * *"], intervals: [5400, 7200, 82800], length: 30 * HOUR },
];
// Two of these are shortly before a DST change in Europe/Stockholm
const starts = ["2026-01-10T00:00:00Z", "2026-03-28T22:00:00Z", "2026-10-24T22:00:00Z"];

for (const event of ["nothing", "trigger", "late", "pause", "protect", "back"]) {
  for (const withStartAt of [true, false]) {
    const title = `interval follows its rules: ${event}, ${withStartAt ? "with" : "no"} startAt`;
    test(title, async () => {
      for (let seed = 1; seed <= 6; seed++) await compare(event, withStartAt, seed);
    });
  }
}

async function compare(event: string, withStartAt: boolean, seed: number) {
  const next = random(seed * 7919);
  const pick = <V>(values: V[]) => values[Math.floor(next() * values.length)];
  const upTo = (n: number) => Math.floor(next() * n);

  const shape = shapes[seed % shapes.length];
  const pattern = pick(shape.patterns);
  const interval = pick(shape.intervals);
  const intervalMs = interval * SECOND;
  const timezone = pick(["UTC", "Europe/Stockholm"]);
  const begin = Date.parse(pick(starts)) + upTo(2 * HOUR);
  const end = begin + shape.length;
  // Mostly in the past
  const startAt = begin + (next() < 0.8 ? -upTo(shape.length) : upTo(shape.length / 4));
  const firstMs = Math.ceil(startAt / SECOND) * SECOND;

  // Every match, from the same pattern without interval
  const from = Math.min(begin, startAt) - 2 * shape.length;
  const matches: number[] = [];
  for (const run of new Cron(pattern, { timezone }).enumerate(new Date(from))) {
    matches.push(run.getTime());
    if (run.getTime() > end + 3 * intervalMs + 2 * shape.length) break;
  }
  const firstMatch = (ms: number) => {
    let low = 0, high = matches.length;
    while (low < high) {
      const middle = low + high >> 1;
      if (matches[middle] < ms) low = middle + 1;
      else high = middle;
    }
    return matches[low];
  };
  const wholeSecond = (ms: number) => Math.floor(ms / SECOND) * SECOND;

  /** The next run after now according to the rules */
  function expected(now: number, last: { ms: number; manual: boolean } | undefined): number {
    if (withStartAt) {
      let run = firstMatch(firstMs);
      const tooSoon = last?.manual && last.ms >= firstMs && last.ms <= now
        ? wholeSecond(last.ms) + intervalMs
        : -Infinity;
      while (run <= now || run < tooSoon) run = firstMatch(run + intervalMs);
      return run;
    }
    if (!last || last.ms > now) return firstMatch(now + 1);
    let run = firstMatch(wholeSecond(last.ms) + intervalMs);
    while (run <= now) run = firstMatch(run + intervalMs);
    return run;
  }

  const clock = useClock(begin);
  const describe = (what: string) =>
    `${what}: seed ${seed}, "${pattern}", interval ${interval}, ${timezone}, startAt ${
      withStartAt ? new Date(startAt).toISOString() : "none"
    }, now ${new Date(clock.now).toISOString()}`;
  let job: Cron | undefined;
  try {
    let last: { ms: number; manual: boolean } | undefined;
    let manual = false;
    // What the job is expected to do, until something happens
    let promised: number | undefined;
    let finish: (() => void) | undefined;
    const check = () => {
      const run = expected(clock.now, last);
      assertEquals(job!.nextRun()?.getTime(), run, describe("nextRun()"));
      assertEquals(job!.msToNext(), run - clock.now, describe("msToNext()"));
      const following = [run, firstMatch(run + intervalMs)];
      assertEquals(job!.nextRuns(2).map(Number), following, describe("nextRuns(2)"));
      const iterator = job!.enumerate();
      const enumerated = [iterator.next().value, iterator.next().value].map(Number);
      assertEquals(enumerated, following, describe("enumerate()"));
      promised = run;
    };

    const options: CronOptions = { timezone, interval, protect: event === "protect" };
    if (withStartAt) options.startAt = new Date(startAt);
    const late = event === "late" ? 5000 : 0;
    const errors: unknown[] = [];
    job = new Cron(pattern, options, async () => {
      try {
        if (!manual) {
          // It starts when the timer wakes up, at most 5 seconds late
          if (promised !== undefined && !(clock.now >= promised && clock.now <= promised + late)) {
            assertEquals(clock.now, promised, describe("run"));
          }
        }
        last = { ms: clock.now, manual };
        check();
      } catch (error) {
        errors.push(error);
      }
      if (event === "protect" && next() < 0.4) {
        await new Promise<void>((resolve) => finish = resolve);
      }
    });
    check();

    let paused = false;
    let eventAt = begin + upTo(shape.length / 5);
    let stepsBack = 2;
    while (clock.now < end && errors.length === 0) {
      if (eventAt < clock.timer()![1].at) {
        clock.now = Math.max(clock.now, eventAt);
        if (event === "trigger") {
          manual = true;
          job.trigger();
          manual = false;
        } else if (event === "pause") {
          paused = !paused;
          if (paused) job.pause();
          else job.resume();
        } else if (event === "back") {
          if (stepsBack-- > 0) clock.back(upTo(shape.length / 5));
        } else if (finish) {
          finish();
          finish = undefined;
        }
        await settle();
        check();
        // The timer that is already waiting does not notice that the clock went back until it
        // wakes up, which can be up to 30 seconds later
        if (event === "back") promised = undefined;
        eventAt = clock.now + 1 + upTo(shape.length / 5);
      } else {
        // A run that is due while the job is paused or blocked is skipped
        if (paused || finish) promised = undefined;
        clock.fire(late && next() < 0.3 ? pick([300, 1500, late]) : 0);
        await settle();
        if (promised === undefined && errors.length === 0 && next() < 0.1) check();
      }
    }
    if (errors.length) throw errors[0];
  } finally {
    clock.restore();
    job?.stop();
  }
}
