import { assertEquals, assertThrows } from "@std/assert";
import { test } from "@cross/test";
import { Cron, CronDate, CronPattern } from "../src/croner.ts";

// The fields of a CronDate are public, changing them must change the instant it represents

test("CronDate with timezone reflects field changes in getDate and getTime", () => {
  const date = new CronDate(new Date("2026-03-10T10:00:00Z"), "Europe/Stockholm");
  date.day = 20;
  assertEquals(date.getDate().toISOString(), "2026-03-20T10:00:00.000Z");
  date.hour = 3;
  assertEquals(date.getTime(), Date.parse("2026-03-20T02:00:00Z"));
  date.month = 5;
  assertEquals(date.getDate().toISOString(), "2026-06-20T01:00:00.000Z");
});

test("CronDate without timezone reflects field changes in getDate and getTime", () => {
  const date = new CronDate(new Date(2026, 2, 10, 10, 0, 0));
  date.hour = 3;
  assertEquals(date.getTime(), new Date(2026, 2, 10, 3, 0, 0).getTime());
  date.day = 20;
  date.minute = 15;
  date.second = 30;
  assertEquals(date.getDate().getTime(), new Date(2026, 2, 20, 3, 15, 30).getTime());
  date.year = 2027;
  assertEquals(date.getTime(), new Date(2027, 2, 20, 3, 15, 30).getTime());
});

test("CronDate reflects a changed timezone", () => {
  const date = new CronDate(new Date("2026-03-10T10:00:00Z"), "Europe/Stockholm");
  date.tz = "America/New_York";
  assertEquals(date.getDate().toISOString(), "2026-03-10T15:00:00.000Z");
});

test("CronDate copied after a field change keeps the change", () => {
  const date = new CronDate(new Date("2026-03-10T10:00:00Z"), "Europe/Stockholm");
  date.day = 20;
  const copy = new CronDate(date, "Europe/Stockholm");
  assertEquals(copy.getDate().toISOString(), "2026-03-20T10:00:00.000Z");
});

test("CronDate keeps the second DST occurrence when fields are changed back", () => {
  // 02:30 occurs twice in Europe/Stockholm on 2026-10-25, this is the second pass
  const date = new CronDate(new Date("2026-10-25T01:30:00Z"), "Europe/Stockholm");
  date.minute = 45;
  assertEquals(date.getDate().toISOString(), "2026-10-25T00:45:00.000Z");
  date.minute = 30;
  assertEquals(date.getDate().toISOString(), "2026-10-25T01:30:00.000Z");
});

test("nextRun and msToNext use a changed CronDate with timezone", () => {
  const job = new Cron("0 0 12 * * *", { paused: true, timezone: "Europe/Stockholm" });
  const date = new CronDate(new Date("2026-03-10T10:00:00Z"), "Europe/Stockholm");
  date.day = 20;
  assertEquals(job.nextRun(date)?.toISOString(), "2026-03-20T11:00:00.000Z");
  assertEquals(job.msToNext(date), 60 * 60 * 1000);
  assertEquals(job.nextRuns(1, date.getDate())[0].toISOString(), "2026-03-20T11:00:00.000Z");
});

test("nextRun and msToNext use a changed CronDate without timezone", () => {
  const job = new Cron("0 0 12 * * *", { paused: true });
  const date = new CronDate(new Date(2026, 2, 10, 10, 0, 0));
  date.day = 20;
  assertEquals(job.nextRun(date)?.getTime(), new Date(2026, 2, 20, 12, 0, 0).getTime());
  assertEquals(job.msToNext(date), 2 * 60 * 60 * 1000);
});

test("startAt uses a changed CronDate", () => {
  const startAt = new CronDate(new Date("2026-03-10T10:00:00Z"), "Europe/Stockholm");
  startAt.day = 20;
  const job = new Cron("0 0 12 * * *", { paused: true, timezone: "Europe/Stockholm", startAt });
  const next = job.nextRun(new Date("2026-03-01T00:00:00Z"));
  assertEquals(next?.toISOString(), "2026-03-20T11:00:00.000Z");
});

test("new CronDate(cronDate, tz) converts to another named timezone or UTC offset", () => {
  const ny = new CronDate(new Date("2026-01-01T12:00:00.500Z"), "America/New_York");
  const tokyo = new CronDate(ny, "Asia/Tokyo");
  assertEquals(tokyo.tz, "Asia/Tokyo");
  const fields = [tokyo.year, tokyo.month, tokyo.day, tokyo.hour, tokyo.minute, tokyo.second];
  assertEquals(fields, [2026, 0, 1, 21, 0, 0]);
  assertEquals(tokyo.ms, 500);
  assertEquals(tokyo.getTime(), Date.parse("2026-01-01T12:00:00Z"));
  assertEquals(tokyo.match(new CronPattern("0 0 21 * * *"), {}), true);
  assertEquals(tokyo.match(new CronPattern("0 0 7 * * *"), {}), false);

  // Source CronDate is untouched
  assertEquals(ny.tz, "America/New_York");
  assertEquals(ny.hour, 7);

  // Numeric UTC offset (including 0) preserves milliseconds from a named timezone
  const utc = new CronDate(ny, 0);
  assertEquals(utc.tz, 0);
  assertEquals(utc.hour, 12);
  assertEquals(utc.ms, 500);
  assertEquals(utc.getTime(), Date.parse("2026-01-01T12:00:00.500Z"));

  // Converting from numeric offset and system local time to a named timezone
  const fromOffset = new CronDate(utc, "Asia/Tokyo");
  assertEquals(fromOffset.tz, "Asia/Tokyo");
  assertEquals(fromOffset.hour, 21);
  assertEquals(fromOffset.ms, 500);

  const local = new CronDate(new Date("2026-01-01T12:00:00.500Z"));
  const fromLocal = new CronDate(local, "Asia/Tokyo");
  assertEquals(fromLocal.tz, "Asia/Tokyo");
  assertEquals(fromLocal.hour, 21);
  assertEquals(fromLocal.ms, 500);

  // Omitting tz still clones with the original timezone
  const clone = new CronDate(ny);
  assertEquals(clone.tz, "America/New_York");
  assertEquals(clone.hour, 7);
  assertEquals(clone.ms, 500);
});

test("new CronDate(cronDate, tz) converts mutated fields, DST folds, and validates tz", () => {
  // Second pass of 02:30 in Europe/Stockholm on 2026-10-25 is 01:30 UTC (not 00:30 UTC)
  const secondPass = new CronDate(new Date("2026-10-25T01:30:00Z"), "Europe/Stockholm");
  const inUtc = new CronDate(secondPass, "UTC");
  assertEquals(inUtc.tz, "UTC");
  assertEquals([inUtc.hour, inUtc.minute], [1, 30]);

  // Mutated fields are reflected when converting to another timezone
  const stockholm = new CronDate(new Date("2026-03-10T10:00:00Z"), "Europe/Stockholm");
  stockholm.day = 20;
  const ny = new CronDate(stockholm, "America/New_York");
  assertEquals(ny.tz, "America/New_York");
  assertEquals([ny.year, ny.month, ny.day, ny.hour], [2026, 2, 20, 6]);

  // Invalid target timezone throws, matching new CronDate(Date, tz)
  assertThrows(() => new CronDate(stockholm, "Invalid/Zone"), TypeError);

  // Cron options normalize startAt/stopAt CronDates into the job's timezone
  const startAt = new CronDate(new Date("2026-01-01T12:00:00.500Z"), "America/New_York");
  const stopAt = new CronDate(new Date("2026-01-02T12:00:00Z"), "America/New_York");
  const job = new Cron("0 0 21 * * *", { paused: true, timezone: "Asia/Tokyo", startAt, stopAt });
  const storedStart = job.options.startAt as CronDate;
  const storedStop = job.options.stopAt as CronDate;
  assertEquals(storedStart.tz, "Asia/Tokyo");
  assertEquals([storedStart.hour, storedStart.second], [21, 1]);
  assertEquals(storedStop.tz, "Asia/Tokyo");
  assertEquals([storedStop.day, storedStop.hour], [2, 21]);
  assertEquals(startAt.tz, "America/New_York");
  assertEquals(startAt.ms, 500);
});
