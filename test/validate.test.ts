import { assert, assertEquals, assertThrows } from "@std/assert";
import { test } from "@cross/test";
import { Cron, type CronField, type CronOptions, scheduledJobs } from "../src/croner.ts";

type ErrorClass = typeof Error | typeof TypeError | typeof RangeError;

interface InvalidCase {
  pattern: string;
  options?: CronOptions<unknown>;
  errorClass: ErrorClass;
  message: string;
  field?: CronField;
  value?: string;
}

// One pattern per kind of error. Each one must fail validate() with the message, field and value
// that the error from new Cron() carries, and new Cron() must keep throwing the same class.
const invalidCases: InvalidCase[] = [
  {
    pattern: "* * * *",
    errorClass: TypeError,
    message:
      "CronPattern: invalid configuration format ('* * * *'), exactly five, six, or seven space separated parts are required.",
  },
  {
    pattern: "0 0 * * * * * *",
    errorClass: TypeError,
    message:
      "CronPattern: invalid configuration format ('0 0 * * * * * *'), exactly five, six, or seven space separated parts are required.",
  },
  {
    pattern: "* * * * x",
    errorClass: TypeError,
    message: "CronPattern: configuration entry 5 (x) contains illegal characters.",
    field: "dayOfWeek",
    value: "x",
  },
  {
    pattern: "61 * * * * *",
    errorClass: RangeError,
    message: "CronPattern: Invalid value for second: 61",
    field: "second",
    value: "61",
  },
  {
    pattern: "61 * * * *",
    errorClass: RangeError,
    message: "CronPattern: Invalid value for minute: 61",
    field: "minute",
    value: "61",
  },
  {
    pattern: "0 24 * * *",
    errorClass: RangeError,
    message: "CronPattern: Invalid value for hour: 24",
    field: "hour",
    value: "24",
  },
  {
    pattern: "0 0 32 * *",
    errorClass: RangeError,
    message: "CronPattern: Invalid value for day: 32",
    field: "day",
    value: "32",
  },
  {
    pattern: "0 0 0 * *",
    errorClass: RangeError,
    message: "CronPattern: Invalid value for day: 0",
    field: "day",
    value: "0",
  },
  {
    pattern: "0 0 * 13 *",
    errorClass: RangeError,
    message: "CronPattern: Invalid value for month: 13",
    field: "month",
    value: "13",
  },
  {
    pattern: "0 0 * 0-5 *",
    errorClass: RangeError,
    message: "CronPattern: Invalid value for month: 0",
    field: "month",
    value: "0-5",
  },
  {
    pattern: "0 0 * * 8",
    errorClass: RangeError,
    message: "CronPattern: Invalid value for dayOfWeek: 8",
    field: "dayOfWeek",
    value: "8",
  },
  {
    pattern: "0 0 * * 1,8",
    errorClass: RangeError,
    message: "CronPattern: Invalid value for dayOfWeek: 8",
    field: "dayOfWeek",
    value: "1,8",
  },
  {
    pattern: "0 0 0 1 1 * 10000",
    errorClass: RangeError,
    message: "CronPattern: Invalid value for year: 10000 (supported range: 1-9999)",
    field: "year",
    value: "10000",
  },
  {
    pattern: "0 0 0 1 1 * 0",
    errorClass: RangeError,
    message: "CronPattern: Invalid value for year: 0 (supported range: 1-9999)",
    field: "year",
    value: "0",
  },
  {
    pattern: "0 0 * * 5-1",
    errorClass: TypeError,
    message: "CronPattern: From value is larger than to value: '5-1'",
    field: "dayOfWeek",
    value: "5-1",
  },
  {
    pattern: "*/0 * * * *",
    errorClass: TypeError,
    message: "CronPattern: Syntax error, illegal stepping: 0",
    field: "minute",
    value: "*/0",
  },
  {
    pattern: "5/5 * * * *",
    errorClass: TypeError,
    message:
      "CronPattern: Syntax error, stepping with numeric prefix ('5/5') is not allowed. Use wildcard (*/step) or range (min-max/step) instead.",
    field: "minute",
    value: "5/5",
  },
  {
    pattern: "0 0 5L * *",
    errorClass: TypeError,
    message:
      "CronPattern: Syntax error, L and LW have to be values of their own in day-of-month ('5L').",
    field: "day",
    value: "5L",
  },
  {
    pattern: "0 0 32W * *",
    errorClass: RangeError,
    message: "CronPattern: Invalid value for day: 32W",
    field: "day",
    value: "32W",
  },
  {
    pattern: "0 0 W * *",
    errorClass: TypeError,
    message: "CronPattern: day is not a number: 'W'",
    field: "day",
    value: "W",
  },
  {
    pattern: "0 0 1W-5 * *",
    errorClass: TypeError,
    message: "CronPattern: Syntax error, W is not allowed in a range.",
    field: "day",
    value: "1W-5",
  },
  {
    pattern: "0 0 LW-5 * *",
    errorClass: TypeError,
    message:
      "CronPattern: Syntax error, L and LW have to be values of their own in day-of-month ('LW-5').",
    field: "day",
    value: "LW-5",
  },
  {
    pattern: "0 0 * * 1#6",
    errorClass: TypeError,
    message: "CronPattern: nth weekday out of range, should be 1-5 or L. Value: 6, Type: string",
    field: "dayOfWeek",
    value: "1#6",
  },
  {
    pattern: "0 0 * * 1#",
    errorClass: TypeError,
    message: "CronPattern: Syntax error, illegal nth weekday: '1#'",
    field: "dayOfWeek",
    value: "1#",
  },
  // A # or an L suffix outside day-of-week is rejected before the nth parsing that would throw a
  // plain Error, so these get the TypeError of the earlier check.
  {
    pattern: "0 0 5#2 * *",
    errorClass: TypeError,
    message: "CronPattern: configuration entry 3 (5#2) contains illegal characters.",
    field: "day",
    value: "5#2",
  },
  {
    pattern: "0 0 * 5L *",
    errorClass: TypeError,
    message: "CronPattern: configuration entry 4 (5L) contains illegal characters.",
    field: "month",
    value: "5L",
  },
  {
    pattern: "0 0 * JANFEB *",
    errorClass: TypeError,
    message: "CronPattern: Syntax error, a month or day name has to stand alone ('JANFEB').",
    field: "month",
    value: "JANFEB",
  },
  {
    pattern: "0 0 * * +",
    errorClass: TypeError,
    message: "CronPattern: Day-of-week field cannot be empty after '+' modifier.",
    field: "dayOfWeek",
    value: "+",
  },
  {
    pattern: "0 0 ? * 8",
    errorClass: RangeError,
    message: "CronPattern: Invalid value for dayOfWeek: 8",
    field: "dayOfWeek",
    value: "8",
  },
  {
    pattern: "@daily * * * *",
    errorClass: TypeError,
    message: "CronPattern: configuration entry 1 (@daily) contains illegal characters.",
    field: "minute",
    value: "@daily",
  },
  {
    pattern: "@reboot",
    errorClass: TypeError,
    message:
      "CronPattern: @reboot is not supported in this environment. This is an event-based trigger that requires system startup detection.",
  },
  {
    pattern: "2026-13-40T12:00:00",
    errorClass: Error,
    message: "Invalid ISO8601 passed to timezone parser.",
  },
  {
    pattern: "2026-02-30T09:00:00",
    options: { timezone: "UTC" },
    errorClass: Error,
    message: "Invalid ISO8601 passed to timezone parser.",
  },
  // Options that change what is valid
  {
    pattern: "0 * * * * *",
    options: { mode: "5-part" },
    errorClass: TypeError,
    message:
      "CronPattern: mode '5-part' requires exactly 5 parts, but pattern '0 * * * * *' has 6 parts.",
  },
  {
    pattern: "0 0 * * 8",
    options: { alternativeWeekdays: true },
    errorClass: RangeError,
    message: "CronPattern: Invalid value for dayOfWeek: 8",
    field: "dayOfWeek",
    value: "8",
  },
  {
    pattern: "0 0 * * 0",
    options: { alternativeWeekdays: true },
    errorClass: RangeError,
    message: "CronPattern: Invalid value for dayOfWeek: 0",
    field: "dayOfWeek",
    value: "0",
  },
  {
    pattern: "* * * * *",
    options: { utcOffset: 1000 },
    errorClass: Error,
    message: "CronOptions: utcOffset out of bounds.",
  },
  {
    pattern: "* * * * *",
    options: { maxRuns: NaN },
    errorClass: Error,
    message: "CronOptions: maxRuns must be a non-negative integer or Infinity.",
  },
  {
    pattern: "* * * * *",
    options: { maxRuns: -1 },
    errorClass: Error,
    message: "CronOptions: maxRuns must be a non-negative integer or Infinity.",
  },
  {
    pattern: "* * * * *",
    options: { maxRuns: 1.5 },
    errorClass: Error,
    message: "CronOptions: maxRuns must be a non-negative integer or Infinity.",
  },
];

for (const c of invalidCases) {
  const label = `'${c.pattern}'` + (c.options ? ` with ${JSON.stringify(c.options)}` : "");

  test(`validate() reports ${label} as new Cron() throws it`, function () {
    const expected = c.field === undefined
      ? { valid: false, message: c.message }
      : { valid: false, message: c.message, field: c.field, value: c.value };
    assertEquals(Cron.validate(c.pattern, c.options), expected);

    const error = assertThrows(
      () => new Cron(c.pattern, { ...c.options, paused: true }),
      c.errorClass,
      c.message,
    ) as Error & { field?: CronField; value?: string };
    assertEquals(error.constructor, c.errorClass);
    assertEquals(error.message, c.message);
    assertEquals(error.field, c.field);
    assertEquals(error.value, c.value);
  });
}

const validCases: [string, CronOptions<unknown>?][] = [
  ["* * * * *"],
  ["0 0 12 * * *"],
  ["0 0 0 1 1 * 2030"],
  ["0 0 L * *"],
  ["0 0 LW * *"],
  ["0 0 15W * *"],
  ["0 0 * * FRI#2"],
  ["0 0 * * 5L"],
  ["0 0 ? * MON-FRI"],
  ["@daily"],
  ["@weekly"],
  ["2099-01-01T12:00:00"],
  ["2099-01-01T12:00:00Z"],
  // Statically impossible patterns stay valid, as in OCPS 1.0
  ["0 0 31 2 *"],
  ["0 0 * * 5-1", { alternativeWeekdays: true }],
  ["5/5 * * * *", { sloppyRanges: true }],
  ["* * * * *", { mode: "5-part" }],
  ["* * * * *", { timezone: "America/New_York" }],
  ["2099-01-01T12:00:00", { timezone: "Asia/Tokyo" }],
];

for (const [pattern, options] of validCases) {
  const label = `'${pattern}'` + (options ? ` with ${JSON.stringify(options)}` : "");

  test(`validate() accepts ${label}`, function () {
    assertEquals(Cron.validate(pattern, options), { valid: true });
    new Cron(pattern, { ...options, paused: true }).stop();
  });
}

test("validate() reports an unknown timezone, which new Cron() reports at the first run", function () {
  const job = new Cron("* * * * *", { timezone: "Foo/Bar", paused: true });
  const error = assertThrows(() => job.nextRun(), TypeError);
  job.stop();

  assertEquals(Cron.validate("* * * * *", { timezone: "Foo/Bar" }), {
    valid: false,
    message: error.message,
  });
});

test("validate() reports a pattern error before a timezone error, as new Cron() does", function () {
  assertEquals(Cron.validate("61 * * * *", { timezone: "Foo/Bar" }), {
    valid: false,
    message: "CronPattern: Invalid value for minute: 61",
    field: "minute",
    value: "61",
  });
});

test("validate() does not touch scheduledJobs, even with a name", function () {
  const before = scheduledJobs.length;
  assertEquals(Cron.validate("* * * * *", { name: "validate-only" }), { valid: true });
  assertEquals(scheduledJobs.length, before);
  assert(!scheduledJobs.some((job) => job.name === "validate-only"));

  // A name that is taken does not make a pattern invalid
  const job = new Cron("* * * * *", { name: "validate-taken", paused: true });
  try {
    assertEquals(Cron.validate("* * * * *", { name: "validate-taken" }), { valid: true });
    assertEquals(scheduledJobs.length, before + 1);
  } finally {
    job.stop();
  }
});

test("validate() does not throw for a pattern that is not a string", function () {
  assertEquals(Cron.validate(5 as unknown as string), {
    valid: false,
    message: "CronPattern: Pattern has to be of type string.",
  });
});

test("validate() reports options that are not an object, as new Cron() does", function () {
  const message =
    "Cron: Invalid argument passed for optionsIn. Should be one of function, or object (options).";
  for (const options of ["Europe/Stockholm", 5, true]) {
    const notAnObject = options as unknown as CronOptions<unknown>;
    assertEquals(Cron.validate("* * * * *", notAnObject), { valid: false, message });
    assertThrows(() => new Cron("* * * * *", notAnObject), Error, message);
  }
});

test("validate() does not throw when reading an option throws something other than an error", function () {
  for (const thrown of [null, "not an error"]) {
    const options = {
      get mode(): "auto" {
        throw thrown;
      },
    };
    assertEquals(Cron.validate("* * * * *", options), { valid: false, message: String(thrown) });
  }
});

test("validate() does not change the options object", function () {
  const options = Object.freeze({ timezone: "Europe/Stockholm", name: "frozen" });
  assertEquals(Cron.validate("* * * * *", options), { valid: true });
});

test("validate() accepts a Date, as new Cron() does", function () {
  const date = new Date("2030-01-01T00:00:00Z");
  assertEquals(Cron.validate(date), { valid: true });
  assertEquals(Cron.validate(date, { timezone: "Europe/Stockholm" }), { valid: true });
  assertEquals(Cron.validate(date, { timezone: "Mars/Olympus" }).valid, false);

  const invalid = new Date("not a date");
  const result = Cron.validate(invalid);
  assertEquals(result.valid, false);
  assertThrows(() => new Cron(invalid));
});
