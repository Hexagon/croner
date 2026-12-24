import { assertThrows } from "@std/assert";
import { test } from "@cross/test";
import { Cron } from "../src/croner.ts";
import { shouldNotThrow, shouldThrow } from "./utils.ts";

// Note: Slash/stepping tests have been moved to stepping.test.ts

shouldNotThrow([
  ["Range separated by comma should not throw", () => new Cron("* 1-15,17 * * * *").nextRun()],
  ["Valid range should not throw", () => new Cron("* 0-9 * * * *").nextRun()],
  ["Valid seconds should not throw", () => new Cron("0-59 * * * * *").nextRun()],
  ["Valid minutes should not throw", () => new Cron("* 0-59 * * * *").nextRun()],
  ["Valid hours should not throw", () => new Cron("* * 0-23 * * *").nextRun()],
  ["Valid days should not throw", () => new Cron("* * * 1-31 * *").nextRun()],
  [
    "Sunday as lower value of range should not throw",
    () => new Cron("* * * * * SUN-MON").nextRun(),
  ],
  [
    "Sunday as upper value of range should not throw",
    () => new Cron("* * * * * MON-SUN").nextRun(),
  ],
]);

shouldThrow([
  ["Missing lower range should throw", () => new Cron("* -9 * * * *").nextRun()],
  ["Missing upper range should throw", () => new Cron("* 0- * * * *").nextRun()],
  ["Higher upper range than lower range should throw", () => new Cron("* 12-2 * * * *").nextRun()],
  ["Rangerange should throw", () => new Cron("* 0-0-0 * * * *").nextRun()],
  ["Too high second should throw", () => new Cron("0-60 * * * * *").nextRun()],
  ["Too high minute should throw", () => new Cron("* 0-5,55,60 * * * *").nextRun()],
]);
