import { assertEquals, assertThrows } from "@std/assert";
import { test } from "@cross/test";
import { Cron } from "../src/croner.ts";

// Basic slash/stepping syntax tests
test("Slash in pattern should not throw", function () {
  let scheduler = new Cron("* */5 * * * *");
  scheduler.nextRun();
});

test("Slash in pattern with number first should throw", function () {
  assertThrows(() => {
    let scheduler = new Cron("* 5/* * * * *");
    scheduler.nextRun();
  });
});

test("Slash in pattern without following number should throw", function () {
  assertThrows(() => {
    let scheduler = new Cron("* */ * * * *");
    scheduler.nextRun();
  });
});

test("Slash in pattern with preceding number should throw (strict vixie cron parsing)", function () {
  assertThrows(() => {
    let scheduler = new Cron("* 5/5 * * * *");
    scheduler.nextRun();
  });
});

test("Slash in pattern with preceding letter should throw", function () {
  assertThrows(() => {
    let scheduler = new Cron("* a/5 * * * *");
    scheduler.nextRun();
  });
});

test("Slash in pattern with letter after should throw should throw", function () {
  assertThrows(() => {
    let scheduler = new Cron("* */a * * * *");
    scheduler.nextRun();
  });
});

test("Slash in pattern with wildcards both pre and post should throw", function () {
  assertThrows(() => {
    let scheduler = new Cron("* */* * * * *");
    scheduler.nextRun();
  });
});

test("Slash in pattern with range pre should not throw", function () {
  let scheduler = new Cron("* 15-45/15 * * * *");
  scheduler.nextRun();
});

test("Slash in pattern with zero stepping should throw", function () {
  assertThrows(() => {
    let scheduler = new Cron("* */0 * * * *");
    scheduler.nextRun();
  });
});

test("Range with stepping with zero stepping should throw", function () {
  assertThrows(() => {
    let scheduler = new Cron("* 10-20/0 * * * *");
    scheduler.nextRun();
  });
});

test("Range with stepping with illegal upper range should throw", function () {
  assertThrows(() => {
    let scheduler = new Cron("* 10-70/5 * * * *");
    scheduler.nextRun();
  });
});

test("Range with stepping whose step skips past illegal upper bound should throw", function () {
  const patterns = [
    "50-99/55 * * * *",
    "1-60/60 * * * *",
    "50-99/55 * * * * *",
    "0 20-35/20 * * *",
    "0 1-24/24 * * *",
    "0 0 25-40/20 * *",
    "0 0 2-32/31 * *",
    "0 0 1 10-15/10 *",
    "0 0 1 2-13/12 *",
    "0 0 * * 5-9/5",
    "0 0 0 1 1 * 9999-10005/10",
  ];
  for (const pattern of patterns) {
    assertThrows(() => new Cron(pattern), RangeError);
  }
  assertThrows(() => new Cron("0 0 * * 7-8/2", { alternativeWeekdays: true }), RangeError);
});

test("Range with stepping keeps valid Sunday 7 and wrapped weekday bounds", function () {
  const std = new Cron("0 0 * * 5-7/3", { timezone: "UTC" });
  assertEquals(std.nextRun("2025-01-01T00:00:00Z")?.toISOString(), "2025-01-03T00:00:00.000Z");

  const alt = new Cron("0 0 * * SAT-SUN/2", { alternativeWeekdays: true, timezone: "UTC" });
  assertEquals(alt.nextRun("2025-01-01T00:00:00Z")?.toISOString(), "2025-01-04T00:00:00.000Z");
});

test("Range with stepping with illegal range should throw", function () {
  assertThrows(() => {
    let scheduler = new Cron("* 50-40/5 * * * *");
    scheduler.nextRun();
  });
});

test("Slash in pattern with too high stepping should throw", function () {
  assertThrows(() => {
    let scheduler = new Cron("* */61 * * * *");
    scheduler.nextRun();
  });
});

test("Year stepping rejects step greater than maximum valid year (9999)", function () {
  const expectedMessage =
    "CronPattern: Syntax error, steps cannot be greater than maximum value of part (9999)";
  const yearStepPatterns = [
    "0 0 0 1 1 * */10000",
    "0 0 0 1 1 * 1-9999/10000",
    "0 0 0 1 1 * 2025-2030/10000",
  ];
  for (const pattern of yearStepPatterns) {
    assertThrows(() => new Cron(pattern), TypeError, expectedMessage);
    assertEquals(Cron.validate(pattern), {
      valid: false,
      message: expectedMessage,
      field: "year",
      value: pattern.split(" ")[6],
    });
  }
  for (const pattern of ["0 0 0 1 1 * /10000", "0 0 0 1 1 * 2025/10000"]) {
    assertThrows(() => new Cron(pattern, { sloppyRanges: true }), TypeError, expectedMessage);
    assertEquals(Cron.validate(pattern, { sloppyRanges: true }), {
      valid: false,
      message: expectedMessage,
      field: "year",
      value: pattern.split(" ")[6],
    });
  }
});

test("Year stepping preserves valid wildcard and boundary steps", function () {
  const maxWildcard = new Cron("0 0 0 1 1 * */9999", { timezone: "UTC" });
  const maxRun = maxWildcard.nextRun("2025-01-01T00:00:00Z");
  assertEquals(maxRun?.toISOString(), "9999-01-01T00:00:00.000Z");

  const maxRange = new Cron("0 0 0 1 1 * 1-9999/9999", { timezone: "UTC" });
  assertEquals(maxRange.match(new Date("0001-01-01T00:00:00Z")), true);
  assertEquals(maxRange.nextRun("0001-01-01T00:00:01Z"), null);

  const everyYear = new Cron("0 0 0 1 1 * */1", { timezone: "UTC" });
  const everyRuns = everyYear.nextRuns(2, "2025-12-31T00:00:00Z").map((d) => d.getUTCFullYear());
  assertEquals(everyRuns, [2026, 2027]);

  const evenYears = new Cron("0 0 0 1 1 * */2", { timezone: "UTC" });
  const evenRuns = evenYears.nextRuns(2, "2025-01-01T00:00:00Z").map((d) => d.getUTCFullYear());
  assertEquals(evenRuns, [2026, 2028]);

  const sloppyYear = new Cron("0 0 0 1 1 * 2025/9999", { sloppyRanges: true, timezone: "UTC" });
  const sloppyRun = sloppyYear.nextRun("2024-01-01T00:00:00Z");
  assertEquals(sloppyRun?.toISOString(), "2025-01-01T00:00:00.000Z");
  assertEquals(sloppyYear.nextRun("2025-01-01T00:00:01Z"), null);
});

test("sloppyRanges stepping with out-of-range start should throw RangeError", function () {
  const cases: Array<[string, string, string]> = [
    ["60/5 * * * * *", "second", "CronPattern: Invalid value for second: 60"],
    ["60/5 * * * *", "minute", "CronPattern: Invalid value for minute: 60"],
    ["1,60/5 * * * *", "minute", "CronPattern: Invalid value for minute: 60"],
    ["0 24/2 * * *", "hour", "CronPattern: Invalid value for hour: 24"],
    ["0 0 0/5 * *", "day", "CronPattern: Invalid value for day: 0"],
    ["0 0 32/5 * *", "day", "CronPattern: Invalid value for day: 32"],
    ["0 0 1 0/2 *", "month", "CronPattern: Invalid value for month: 0"],
    ["0 0 1 13/2 *", "month", "CronPattern: Invalid value for month: 13"],
    ["0 0 * * 8/2", "dayOfWeek", "CronPattern: Invalid value for dayOfWeek: 8"],
    ["0 0 0 1 1 * 0/2", "year", "CronPattern: Invalid value for year: 0 (supported range: 1-9999)"],
    [
      "0 0 0 1 1 * 10000/2",
      "year",
      "CronPattern: Invalid value for year: 10000 (supported range: 1-9999)",
    ],
  ];
  for (const [pattern, field, message] of cases) {
    assertThrows(() => new Cron(pattern, { sloppyRanges: true }), RangeError, message);
    const result = Cron.validate(pattern, { sloppyRanges: true });
    assertEquals(result.valid, false, pattern);
    if (!result.valid) {
      assertEquals(result.field, field, pattern);
      assertEquals(result.message, message, pattern);
    }
  }

  const altCases: Array<[string, string]> = [
    ["0 0 * * 0/2", "CronPattern: Invalid value for dayOfWeek: 0"],
    ["0 0 * * 8/2", "CronPattern: Invalid value for dayOfWeek: 8"],
  ];
  for (const [pattern, message] of altCases) {
    const opts = { sloppyRanges: true, alternativeWeekdays: true };
    assertThrows(() => new Cron(pattern, opts), RangeError, message);
    assertEquals(Cron.validate(pattern, opts), {
      valid: false,
      message,
      field: "dayOfWeek",
      value: pattern.split(" ")[4],
    });
  }

  // Syntax errors on step still throw TypeError before value range checks
  assertThrows(() => new Cron("60/0 * * * *", { sloppyRanges: true }), TypeError);
  assertThrows(() => new Cron("60/61 * * * *", { sloppyRanges: true }), TypeError);
});

test("sloppyRanges stepping treats 7 as end-of-week Sunday only", function () {
  // In standard mode, 7 is Sunday at the end of the week (like 5-7/2): 7/N matches Sunday only
  const std7 = new Cron("0 0 * * 7/2", { sloppyRanges: true, timezone: "UTC" });
  const std7Runs = std7.nextRuns(2, "2025-01-04T00:00:00Z");
  assertEquals(std7Runs.map((d) => d.getUTCDay()), [0, 0]);
  assertEquals(std7Runs.map((d) => d.toISOString()), [
    "2025-01-05T00:00:00.000Z",
    "2025-01-12T00:00:00.000Z",
  ]);

  // While 0/2 steps across the week from Sunday (Sun, Tue, Thu, Sat)
  const std0 = new Cron("0 0 * * 0/2", { sloppyRanges: true, timezone: "UTC" });
  assertEquals(std0.nextRuns(4, "2025-01-04T00:00:00Z").map((d) => d.getUTCDay()), [0, 2, 4, 6]);

  // Sunday 7 stepping with nth/L modifiers sets Sunday and still validates nth
  const std7Nth = new Cron("0 0 * * 7/2#1", { sloppyRanges: true, timezone: "UTC" });
  assertEquals(
    std7Nth.nextRuns(2, "2025-01-01T00:00:00Z").map((d) => d.toISOString()),
    ["2025-01-05T00:00:00.000Z", "2025-02-02T00:00:00.000Z"],
  );
  const std7Last = new Cron("0 0 * * 7/2L", { sloppyRanges: true, timezone: "UTC" });
  assertEquals(std7Last.nextRun("2025-01-01T00:00:00Z")?.toISOString(), "2025-01-26T00:00:00.000Z");
  assertThrows(() => new Cron("0 0 * * 7/2#6", { sloppyRanges: true }), TypeError);
  assertThrows(() => new Cron("0 0 * * 7/0", { sloppyRanges: true }), TypeError);
  assertThrows(() => new Cron("0 0 * * 7/8", { sloppyRanges: true }), TypeError);

  // With alternativeWeekdays: true, 1 is Sunday (Sun/Tue/Thu/Sat) and 7 is Saturday (Sat only)
  const altOpts = { sloppyRanges: true, alternativeWeekdays: true, timezone: "UTC" };
  const alt1 = new Cron("0 0 * * 1/2", altOpts);
  const alt1Days = alt1.nextRuns(4, "2025-01-04T00:00:00Z").map((d) => d.getUTCDay());
  assertEquals(alt1Days, [0, 2, 4, 6]);

  const alt7 = new Cron("0 0 * * 7/2", altOpts);
  const alt7Days = alt7.nextRuns(2, "2025-01-01T00:00:00Z").map((d) => d.getUTCDay());
  assertEquals(alt7Days, [6, 6]);

  const altWildcard = new Cron("0 0 * * */2", { alternativeWeekdays: true, timezone: "UTC" });
  const altWildcardDays = altWildcard.nextRuns(4, "2025-01-04T00:00:00Z").map((d) => d.getUTCDay());
  assertEquals(altWildcardDays, [0, 2, 4, 6]);

  // 1-based offset fields (day, month) and year boundaries with sloppyRanges
  const days = new Cron("0 0 1/15 * *", { sloppyRanges: true, timezone: "UTC" });
  const dayRuns = days.nextRuns(3, "2024-12-31T00:00:00Z").map((d) => d.getUTCDate());
  assertEquals(dayRuns, [1, 16, 31]);

  const day31 = new Cron("0 0 31/5 * *", { sloppyRanges: true, timezone: "UTC" });
  assertEquals(day31.nextRun("2025-01-01T00:00:00Z")?.getUTCDate(), 31);

  const months = new Cron("0 0 1 1/6 *", { sloppyRanges: true, timezone: "UTC" });
  const monthRuns = months.nextRuns(2, "2024-12-31T00:00:00Z").map((d) => d.getUTCMonth());
  assertEquals(monthRuns, [0, 6]);

  const month12 = new Cron("0 0 1 12/2 *", { sloppyRanges: true, timezone: "UTC" });
  assertEquals(month12.nextRun("2025-01-01T00:00:00Z")?.getUTCMonth(), 11);

  const oddYears = new Cron("0 0 0 1 1 * 1/2", { sloppyRanges: true, timezone: "UTC" });
  const oddYearRuns = oddYears.nextRuns(2, "2024-01-01T00:00:00Z").map((d) => d.getUTCFullYear());
  assertEquals(oddYearRuns, [2025, 2027]);

  const year9999 = new Cron("0 0 0 1 1 * 9999/2", { sloppyRanges: true, timezone: "UTC" });
  assertEquals(year9999.nextRun("2025-01-01T00:00:00Z")?.getUTCFullYear(), 9999);
});

test("Multiple stepping should throw", function () {
  assertThrows(() => {
    let scheduler = new Cron("* */5/5 * * * *");
    scheduler.nextRun();
  });
});

test("Slash in pattern with preceding comma separated entries should throw (strict vixie cron parsing)", function () {
  assertThrows(() => {
    let scheduler = new Cron("* 1,2/5 * * * *");
    scheduler.nextRun();
  });
});

test("Slash in pattern with preceding range separated by comma should not throw", function () {
  let scheduler = new Cron("* 1-15/5,6 * * * *");
  scheduler.nextRun();
});

// Stepping value tests
test("Steps for hours should yield correct hours", function () {
  let nextRuns = new Cron("1 1 */3 * * *").nextRuns(10, "2020-01-01T00:00:00");
  assertEquals(nextRuns[0].getHours(), 0);
  assertEquals(nextRuns[1].getHours(), 3);
  assertEquals(nextRuns[2].getHours(), 6);
  assertEquals(nextRuns[3].getHours(), 9);
  assertEquals(nextRuns[4].getHours(), 12);
  assertEquals(nextRuns[5].getHours(), 15);
  assertEquals(nextRuns[6].getHours(), 18);
  assertEquals(nextRuns[7].getHours(), 21);
  assertEquals(nextRuns[8].getHours(), 0);
  assertEquals(nextRuns[9].getHours(), 3);
});

test("Steps for hours should yield correct hours with range", function () {
  let nextRuns = new Cron("1 1 0-23/3 * * *").nextRuns(10, "2020-01-01T00:00:00");
  assertEquals(nextRuns[0].getHours(), 0);
  assertEquals(nextRuns[1].getHours(), 3);
  assertEquals(nextRuns[2].getHours(), 6);
  assertEquals(nextRuns[3].getHours(), 9);
  assertEquals(nextRuns[4].getHours(), 12);
  assertEquals(nextRuns[5].getHours(), 15);
  assertEquals(nextRuns[6].getHours(), 18);
  assertEquals(nextRuns[7].getHours(), 21);
  assertEquals(nextRuns[8].getHours(), 0);
  assertEquals(nextRuns[9].getHours(), 3);
});

test("Steps for hours should yield correct hours with range and stepping and comma-separated values", function () {
  let nextRuns = new Cron("1 1 0-12/3,1,10 * * *").nextRuns(10, "2020-01-01T00:00:00");
  assertEquals(nextRuns[0].getHours(), 0);
  assertEquals(nextRuns[1].getHours(), 1);
  assertEquals(nextRuns[2].getHours(), 3);
  assertEquals(nextRuns[3].getHours(), 6);
  assertEquals(nextRuns[4].getHours(), 9);
  assertEquals(nextRuns[5].getHours(), 10);
  assertEquals(nextRuns[6].getHours(), 12);
});

test("Steps for hours should yield correct hours with wildcard stepping and comma-separated values", function () {
  let nextRuns = new Cron("1 1 */3,1,10 * * *").nextRuns(10, "2020-01-01T00:00:00");
  assertEquals(nextRuns[0].getHours(), 0);
  assertEquals(nextRuns[1].getHours(), 1);
  assertEquals(nextRuns[2].getHours(), 3);
  assertEquals(nextRuns[3].getHours(), 6);
  assertEquals(nextRuns[4].getHours(), 9);
  assertEquals(nextRuns[5].getHours(), 10);
  assertEquals(nextRuns[6].getHours(), 12);
  assertEquals(nextRuns[7].getHours(), 15);
  assertEquals(nextRuns[8].getHours(), 18);
  assertEquals(nextRuns[9].getHours(), 21);
});

test("Steps for hours should yield correct hours with range and comma-separated values", function () {
  let nextRuns = new Cron("1 1 0-6,1,10 * * *").nextRuns(10, "2020-01-01T00:00:00");
  assertEquals(nextRuns[0].getHours(), 0);
  assertEquals(nextRuns[1].getHours(), 1);
  assertEquals(nextRuns[2].getHours(), 2);
  assertEquals(nextRuns[3].getHours(), 3);
  assertEquals(nextRuns[4].getHours(), 4);
  assertEquals(nextRuns[5].getHours(), 5);
  assertEquals(nextRuns[6].getHours(), 6);
  assertEquals(nextRuns[7].getHours(), 10);
});

test("Steps for hours should yield correct hours with offset range and comma-separated values on wednesdays (legacy mode)", function () {
  let nextRuns = new Cron("1 1 3-8/2,1,10 * * sat").nextRuns(10, "2020-01-01T00:00:00");
  assertEquals(nextRuns[0].getFullYear(), 2020);
  assertEquals(nextRuns[0].getMonth(), 0);
  assertEquals(nextRuns[0].getDate(), 4);
  assertEquals(nextRuns[0].getHours(), 1);
  assertEquals(nextRuns[1].getHours(), 3);
  assertEquals(nextRuns[2].getHours(), 5);
  assertEquals(nextRuns[3].getHours(), 7);
  assertEquals(nextRuns[4].getHours(), 10);
  assertEquals(nextRuns[5].getHours(), 1);
});

test("Steps for months should yield correct months", function () {
  let nextRuns = new Cron("1 1 1 */3 *").nextRuns(10, "2020-12-31T23:59:59");
  assertEquals(nextRuns[0].getMonth(), 0);
  assertEquals(nextRuns[1].getMonth(), 3);
  assertEquals(nextRuns[2].getMonth(), 6);
  assertEquals(nextRuns[3].getMonth(), 9);
});

test("Steps for months should yield correct months with range", function () {
  let nextRuns = new Cron("1 1 1 1-12/3 *").nextRuns(10, "2020-12-31T23:59:59");
  assertEquals(nextRuns[0].getMonth(), 0);
  assertEquals(nextRuns[1].getMonth(), 3);
  assertEquals(nextRuns[2].getMonth(), 6);
  assertEquals(nextRuns[3].getMonth(), 9);
});

test("Steps for months should yield correct months with wildcard and start date", function () {
  let nextRuns = new Cron("1 1 1 */2 *").nextRuns(10, "2020-05-01T00:00:00");
  assertEquals(nextRuns[0].getMonth(), 4); // May (current month, as */2 includes 0,2,4,6,8,10)
  assertEquals(nextRuns[1].getMonth(), 6); // July
  assertEquals(nextRuns[2].getMonth(), 8); // September
  assertEquals(nextRuns[3].getMonth(), 10); // November
  assertEquals(nextRuns[4].getMonth(), 0); // January (next year)
});

test("Steps for days should yield correct days with wildcard and start date", function () {
  let nextRuns = new Cron("1 1 */3 * *").nextRuns(10, "2020-12-05T00:00:00");
  assertEquals(nextRuns[0].getDate(), 7); // */3 includes 1,4,7,10,13,... next is 7
  assertEquals(nextRuns[1].getDate(), 10);
  assertEquals(nextRuns[2].getDate(), 13);
});
