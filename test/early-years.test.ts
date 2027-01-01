import { assertEquals } from "@std/assert";
import { test } from "@cross/test";
import { Cron } from "../src/croner.ts";

function utcDate(year: number, month: number, day: number): Date {
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  return date;
}

for (const year of [1, 4, 96, 99, 100, 2000]) {
  test(`Weekday searches keep the requested year ${year}`, () => {
    const cron = new Cron("0 0 0 * * MON", { timezone: "Etc/UTC" });
    const start = utcDate(year, 1, 1);
    const expected = utcDate(year, 1, 2);
    while (expected.getUTCDay() !== 1) expected.setUTCDate(expected.getUTCDate() + 1);

    assertEquals(cron.nextRun(start), expected);
    assertEquals(cron.nextRuns(2, start), [expected, new Date(expected.getTime() + 7 * 86400000)]);
    assertEquals(cron.previousRuns(1, new Date(expected.getTime() + 1000)), [expected]);
    assertEquals(cron.match(expected), true);
    assertEquals(cron.match(new Date(expected.getTime() + 86400000)), false);
  });
}

test("Leap day remains in the first century with an explicit year field", () => {
  const cron = new Cron("0 0 0 29 FEB * 4", { timezone: "Etc/UTC" });
  assertEquals(cron.nextRun(utcDate(4, 2, 28)), utcDate(4, 2, 29));
  assertEquals(cron.previousRuns(1, utcDate(4, 3, 1)), [utcDate(4, 2, 29)]);
});

test("Last February day uses the actual early year's leap status", () => {
  const cron = new Cron("0 0 0 L FEB *", { timezone: "Etc/UTC" });
  assertEquals(cron.nextRun(utcDate(4, 2, 1)), utcDate(4, 2, 29));
  assertEquals(cron.nextRun(utcDate(99, 2, 1)), utcDate(99, 2, 28));
});

test("Weekday modifiers use the actual early-year calendar", () => {
  const cases: Array<[string, number]> = [
    ["0 0 0 1W JAN *", 2],
    ["0 0 0 LW JAN *", 31],
    ["0 0 0 * JAN MON#1", 2],
    ["0 0 0 * JAN FRI#L", 27],
  ];
  for (const [pattern, day] of cases) {
    const cron = new Cron(pattern, { timezone: "Etc/UTC" });
    const expected = utcDate(96, 1, day);
    assertEquals(cron.nextRun(utcDate(96, 1, 1)), expected, pattern);
    assertEquals(cron.previousRuns(1, utcDate(96, 2, 1)), [expected], pattern);
    assertEquals(cron.match(expected), true, pattern);
  }
});

for (const utcOffset of [0, 90, -90]) {
  test(`Fixed offset ${utcOffset} preserves first-century wall dates`, () => {
    const cron = new Cron("0 0 0 2 JAN *", { utcOffset });
    const expected = new Date(utcDate(96, 1, 2).getTime() - utcOffset * 60000);
    assertEquals(cron.nextRun(utcDate(96, 1, 1)), expected);
    assertEquals(cron.previousRuns(1, utcDate(96, 1, 3)), [expected]);
    assertEquals(cron.match(expected), true);
  });
}

test("Local dates retain an early year after their fields advance", () => {
  const start = new Date(0);
  start.setFullYear(96, 0, 1);
  start.setHours(0, 0, 0, 0);
  const expected = new Date(start);
  expected.setDate(2);
  const cron = new Cron("0 0 0 2 JAN *");
  assertEquals(cron.nextRun(start), expected);
  assertEquals(cron.match(expected), true);
});

test("Traversal crosses the first-century boundary in both directions", () => {
  const cron = new Cron("0 0 0 * * *", { timezone: "Etc/UTC" });
  assertEquals(cron.nextRuns(2, utcDate(99, 12, 30)), [
    utcDate(99, 12, 31),
    utcDate(100, 1, 1),
  ]);
  assertEquals(cron.previousRuns(2, utcDate(100, 1, 2)), [
    utcDate(100, 1, 1),
    utcDate(99, 12, 31),
  ]);
});

test("IANA timezone conversion preserves an early-year wall date", () => {
  const timeZone = "Europe/Stockholm";
  const cron = new Cron("0 0 0 2 JAN *", { timezone: timeZone });
  const next = cron.nextRun(utcDate(96, 1, 1))!;
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
    hourCycle: "h23",
  });
  const fields = Object.fromEntries(formatter.formatToParts(next).map((p) => [p.type, p.value]));
  assertEquals([fields.year, fields.month, fields.day].map(Number), [96, 1, 2]);
  assertEquals([fields.hour, fields.minute, fields.second].map(Number), [0, 0, 0]);
  assertEquals(cron.match(next), true);
});

test("previousRuns() stops at year 1 in a named timezone", () => {
  // Before year 1, Intl gives the year as a year BC, which was read as a year after year 0 and
  // made the search walk through a year of seconds
  const cron = new Cron("* * * * * *", { timezone: "UTC" });
  assertEquals(
    cron.previousRuns(3, new Date("0001-01-01T00:00:02Z")).map((d) => d.toISOString()),
    ["0001-01-01T00:00:01.000Z", "0001-01-01T00:00:00.000Z"],
  );
  // 21:00:10 on December 31 of year 0 in New York, which has no earlier run
  const newYork = new Cron("* * * * * *", { timezone: "America/New_York" });
  assertEquals(newYork.previousRuns(3, new Date("0001-01-01T02:00:10Z")), []);
});

test("previousRuns() stops at year 1 with a UTC offset and in local time", () => {
  const offset = new Cron("* * * * * *", { utcOffset: 0 });
  assertEquals(
    offset.previousRuns(3, new Date("0001-01-01T00:00:02Z")).map((d) => d.toISOString()),
    ["0001-01-01T00:00:01.000Z", "0001-01-01T00:00:00.000Z"],
  );
  const local = new Cron("0 0 0 1 JAN *");
  const reference = new Date(0);
  reference.setFullYear(2, 5, 1);
  reference.setHours(0, 0, 0, 0);
  const runs = local.previousRuns(3, reference);
  assertEquals(runs.map((d) => d.getFullYear()), [2, 1]);
});

test("the interval option uses the year in the timezone of the job at the first year", () => {
  // 00:00:10 on January 1 of year 1 at UTC+01:30, which is still year 0 in UTC
  const cron = new Cron("* * * * * *", { utcOffset: 90, interval: 2 });
  const reference = new Date("0000-12-31T22:30:10Z");
  assertEquals(cron.nextRun(reference)?.toISOString(), "0000-12-31T22:30:12.000Z");
  assertEquals(
    cron.previousRuns(2, reference).map((d) => d.toISOString()),
    ["0000-12-31T22:30:08.000Z", "0000-12-31T22:30:06.000Z"],
  );
  // The same in a named timezone, Tokyo is more than nine hours ahead of UTC
  const tokyo = new Cron("* * * * * *", { timezone: "Asia/Tokyo", interval: 2 });
  const tokyoReference = new Date("0000-12-31T20:00:10Z");
  assertEquals(tokyo.nextRun(tokyoReference)?.toISOString(), "0000-12-31T20:00:12.000Z");
});

test("an interval that ends before year 1 or after year 9999 has no run", () => {
  const years = 86400 * 365 * 2100;
  const reference = new Date("2025-01-01T00:00:10Z");
  for (const options of [{ timezone: "Europe/Stockholm" }, { utcOffset: 60 }, {}]) {
    const cron = new Cron("* * * * * *", { ...options, interval: years });
    assertEquals(cron.previousRuns(1, reference), []);
  }
  const far = new Cron("* * * * * * 9999", { timezone: "UTC", interval: years * 4 });
  assertEquals(far.nextRun(reference), null);
});

test("previousRuns() clamps wall dates past year 9999 to supported years", () => {
  const tokyoExplicit = new Cron("0 0 0 1 1 * 2025", { timezone: "Asia/Tokyo" });
  const tokyoRuns = tokyoExplicit.previousRuns(1, "9999-12-31T23:30:00Z");
  assertEquals(tokyoRuns.map((d) => d.toISOString()), ["2024-12-31T15:00:00.000Z"]);
  assertEquals(tokyoExplicit.match(tokyoRuns[0]), true);

  const offsetExplicit = new Cron("0 0 0 1 1 * 2025", { utcOffset: 60 });
  assertEquals(
    offsetExplicit.previousRuns(1, "9999-12-31T23:30:00Z").map((d) => d.toISOString()),
    ["2024-12-31T23:00:00.000Z"],
  );

  const dayOffsetExplicit = new Cron("0 0 0 1 1 * 2025", { utcOffset: 0, dayOffset: -1 });
  assertEquals(
    dayOffsetExplicit.previousRuns(1, "9999-12-31T12:00:00Z").map((d) => d.toISOString()),
    ["2024-12-31T00:00:00.000Z"],
  );

  const tokyoWildcard = new Cron("0 0 0 1 1 *", { timezone: "Asia/Tokyo" });
  assertEquals(
    tokyoWildcard.previousRuns(2, "9999-12-31T23:30:00Z").map((d) => d.toISOString()),
    ["9998-12-31T15:00:00.000Z", "9997-12-31T15:00:00.000Z"],
  );
  assertEquals(tokyoWildcard.nextRun("9999-12-31T14:59:59Z"), null);

  const lastSecond = new Cron("59 59 23 31 12 * 9999", { timezone: "Asia/Tokyo" });
  const lastRuns = lastSecond.previousRuns(1, "9999-12-31T23:30:00Z");
  assertEquals(lastRuns.map((d) => d.toISOString()), ["9999-12-31T14:59:59.000Z"]);
  assertEquals(lastSecond.match(lastRuns[0]), true);
});

test("nextRun() and nextRuns() clamp wall dates before year 1 to supported years", () => {
  const dayOffsetExplicit = new Cron("0 0 0 1 12 * 2025", { utcOffset: 0, dayOffset: 500 });
  assertEquals(
    dayOffsetExplicit.nextRun("0001-01-05T00:00:00Z")?.toISOString(),
    "2027-04-15T00:00:00.000Z",
  );

  const offsetWildcardEnd = new Cron("59 59 23 31 12 *", { utcOffset: -60 });
  assertEquals(
    offsetWildcardEnd.nextRun("0001-01-01T00:00:00Z")?.toISOString(),
    "0002-01-01T00:59:59.000Z",
  );

  const offsetWildcardStart = new Cron("0 0 0 1 1 *", { utcOffset: -60 });
  assertEquals(
    offsetWildcardStart.nextRuns(2, "0001-01-01T00:00:00Z").map((d) => d.toISOString()),
    ["0001-01-01T01:00:00.000Z", "0002-01-01T01:00:00.000Z"],
  );

  // Starts >400 years before year 1 after dayOffset shift; _walk() must anchor from year 1
  const largeDayOffset = new Cron("0 0 0 1 1 *", { utcOffset: 0, dayOffset: 200000 });
  assertEquals(
    largeDayOffset.nextRun("0001-01-01T00:00:00Z"),
    new Date(utcDate(1, 1, 1).getTime() + 200000 * 86400000),
  );

  // Upper bound: no runs after year 9999
  const upperUtc = new Cron("* * * * * *", { utcOffset: 0 });
  assertEquals(upperUtc.nextRun("9999-12-31T23:59:59Z"), null);
  const upperTokyo = new Cron("* * * * * *", { timezone: "Asia/Tokyo" });
  assertEquals(upperTokyo.nextRun("9999-12-31T23:30:00Z"), null);
});

test("match() enforces supported years 1-9999 for wildcard-year patterns", () => {
  const utcJan1 = new Cron("0 0 0 1 1 *", { utcOffset: 0 });
  assertEquals(utcJan1.match(new Date("0000-01-01T00:00:00Z")), false);
  assertEquals(utcJan1.match(new Date("+010000-01-01T00:00:00Z")), false);
  assertEquals(utcJan1.match(new Date("0001-01-01T00:00:00Z")), true);
  assertEquals(utcJan1.match(new Date("9999-01-01T00:00:00Z")), true);

  // Wall clock shifted across year 9999 / year 1 boundaries by timezone or utcOffset
  const tokyoJan1 = new Cron("0 0 0 1 1 *", { timezone: "Asia/Tokyo" });
  assertEquals(tokyoJan1.match(new Date("9999-12-31T15:00:00Z")), false); // 10000-01-01 00:00:00 JST
  const tokyoDec31 = new Cron("59 59 23 31 12 *", { timezone: "Asia/Tokyo" });
  assertEquals(tokyoDec31.match(new Date("9999-12-31T14:59:59Z")), true); // 9999-12-31 23:59:59 JST

  const minusOneDec31 = new Cron("59 59 23 31 12 *", { utcOffset: -60 });
  assertEquals(minusOneDec31.match(new Date("0001-01-01T00:59:59Z")), false); // 0000-12-31 23:59:59
  const minusOneJan1 = new Cron("0 0 0 1 1 *", { utcOffset: -60 });
  assertEquals(minusOneJan1.match(new Date("0001-01-01T01:00:00Z")), true); // 0001-01-01 00:00:00
});

test("interval searches crossing into years 1-9999 respect supported year boundaries", () => {
  // 10000-01-01 00:00:05 JST shifted back 9s lands at 9999-12-31 23:59:56 JST (inside 1-9999)
  const tokyoWildcard = new Cron("* * * * * *", { timezone: "Asia/Tokyo", interval: 10 });
  assertEquals(
    tokyoWildcard.previousRuns(1, "9999-12-31T15:00:05Z").map((d) => d.toISOString()),
    ["9999-12-31T14:59:55.000Z"],
  );

  // 0000-12-31 23:59:55 at UTC-1 shifted forward 9s lands at 0001-01-01 00:00:04 (inside 1-9999)
  const offsetWildcard = new Cron("* * * * * *", { utcOffset: -60, interval: 10 });
  assertEquals(
    offsetWildcard.nextRun("0001-01-01T00:59:55Z")?.toISOString(),
    "0001-01-01T01:00:05.000Z",
  );
});
