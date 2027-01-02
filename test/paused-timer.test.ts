import { assertEquals } from "@std/assert";
import { test } from "@cross/test";
import { Cron } from "../src/croner.ts";
import { sleep } from "./utils.ts";

// deno-lint-ignore no-explicit-any
const timer = (job: Cron) => (job as any)._states.currentTimeout;

test("The timer of a paused job does not keep the process alive", () => {
  const job = new Cron("0 0 12 * * *", () => {});
  // Timers are numbers in Deno and in browsers
  if (typeof timer(job)?.hasRef !== "function") {
    job.stop();
    return;
  }

  assertEquals(timer(job).hasRef(), true);
  job.pause();
  assertEquals(timer(job).hasRef(), false);
  job.resume();
  assertEquals(timer(job).hasRef(), true);
  job.stop();

  const paused = new Cron("0 0 12 * * *", { paused: true }, () => {});
  assertEquals(timer(paused).hasRef(), false);
  paused.resume();
  assertEquals(timer(paused).hasRef(), true);
  paused.stop();

  // The unref option is kept when a job is resumed
  const unref = new Cron("0 0 12 * * *", { unref: true }, () => {});
  unref.pause();
  unref.resume();
  assertEquals(timer(unref).hasRef(), false);
  unref.stop();
});

test("A paused job is still paused, and runs again after resume, when its timer has fired", async () => {
  let runs = 0;
  const job = new Cron("* * * * * *", { paused: true }, () => {
    runs++;
  });
  await sleep(1100);
  assertEquals(runs, 0);
  if (typeof timer(job)?.hasRef === "function") {
    assertEquals(timer(job).hasRef(), false);
  }
  job.resume();
  // It runs at the next second, give a loaded machine time to get there
  for (let i = 0; i < 50 && runs === 0; i++) await sleep(100);
  assertEquals(runs >= 1, true);
  job.stop();
});
