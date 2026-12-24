import { assertEquals } from "@std/assert";
import { test } from "@cross/test";
import { Cron, type CronDescribeLanguage, english, swedish } from "../src/croner.ts";

const describe = (
  pattern: string,
  options: { domAndDow?: boolean; alternativeWeekdays?: boolean } = {},
  language?: CronDescribeLanguage,
) => new Cron(pattern, { paused: true, ...options }).describe(language);

test("describe() - time", function () {
  assertEquals(describe("* * * * *"), "Every minute.");
  assertEquals(describe("*/15 * * * *"), "At every 15 minutes.");
  assertEquals(describe("0 * * * *"), "At minute 0 past every hour.");
  assertEquals(describe("0 14 * * *"), "At 14:00.");
  assertEquals(describe("2,4,6 * * * *"), "At minute 2, 4, and 6 past every hour.");
  assertEquals(describe("0 0-6 * * *"), "At minute 0, of hour 0-6.");
  assertEquals(describe("0 */2 * * *"), "At minute 0, of every 2 hours.");
  assertEquals(describe("* 0 * * *"), "Every minute past hour 0.");
  assertEquals(describe("* 0,12 * * *"), "Every minute past hour 0 and 12.");
  assertEquals(describe("* 0-5 * * *"), "Every minute past hour 0-5.");
  assertEquals(describe("* */2 * * *"), "Every minute, of every 2 hours.");
  assertEquals(
    describe("0-30/5 * * * *"),
    "At minute 0, 5, 10, 15, 20, 25, and 30 past every hour.",
  );
});

test("describe() - seconds", function () {
  assertEquals(describe("* * * * * *"), "Every second.");
  assertEquals(describe("*/10 * * * * *"), "At every 10 seconds.");
  assertEquals(describe("30 0 14 * * *"), "At 14:00:30.");
  assertEquals(describe("*/10 0 14 * * *"), "At 14:00, every 10 seconds.");
  assertEquals(describe("10-20 0 14 * * *"), "At 14:00, at second 10-20.");
  assertEquals(describe("* * 0 * * *"), "Every second past hour 0.");
  assertEquals(describe("* * 0,12 * * *"), "Every second past hour 0 and 12.");
  assertEquals(describe("* */2 * * * *"), "Every second, every 2 minutes.");
  assertEquals(describe("18-28/2 * * * * *"), "At second 18, 20, 22, 24, 26, and 28.");
});

test("describe() - days", function () {
  assertEquals(describe("0 12 * * MON"), "At 12:00, on Monday.");
  assertEquals(
    describe("0 12 * * 1-5"),
    "At 12:00, on Monday, Tuesday, Wednesday, Thursday, and Friday.",
  );
  assertEquals(describe("0 12 15 * *"), "At 12:00, on day 15.");
  assertEquals(describe("0 12 L * *"), "At 12:00, on the last day of the month.");
  assertEquals(describe("0 12 1,15 * *"), "At 12:00, on day 1 and 15.");
  assertEquals(describe("* * * * 5L"), "Every minute, on the last Friday of the month.");
  assertEquals(describe("* * * * TUE#3"), "Every minute, on the 3rd Tuesday of the month.");
  assertEquals(describe("* * 15W * *"), "Every minute, on the weekday nearest day 15.");
  assertEquals(
    describe("0 0 L,LW * *"),
    "At 00:00, on the last day of the month and the last weekday of the month.",
  );
  assertEquals(describe("@weekly"), "At 00:00, on Sunday.");
  assertEquals(describe("0 0 * * 7"), "At 00:00, on Sunday.");
  assertEquals(
    describe("0 0 * * SAT-SUN", { alternativeWeekdays: true }),
    "At 00:00, on Sunday and Saturday.",
  );
});

test("describe() - day-of-month and day-of-week", function () {
  assertEquals(describe("0 0 15 * FRI"), "At 00:00, on day 15 or Friday.");
  assertEquals(
    describe("0 0 1,15 * FRI"),
    "At 00:00, on day 1 and 15, and on Friday.",
  );
  assertEquals(
    describe("0 0 1 * MON,FRI"),
    "At 00:00, on day 1, and on Monday and Friday.",
  );
  assertEquals(
    describe("0 0 1 * MON-FRI"),
    "At 00:00, on day 1, and on Monday, Tuesday, Wednesday, Thursday, and Friday.",
  );
  assertEquals(
    describe("0 0 1,15 MAR FRI#L,MON#1"),
    "At 00:00, on day 1 and 15, and on the last Friday of the month and the 1st Monday of the month, in March.",
  );
  assertEquals(
    describe("0 0 1 * MON,FRI", { domAndDow: true }),
    "At 00:00, on day 1 (if it is also one of: Monday and Friday).",
  );
  assertEquals(
    describe("0 0 15 * FRI", { domAndDow: true }),
    "At 00:00, on day 15 (if it is also Friday).",
  );
  assertEquals(describe("0 0 15 * +FRI"), "At 00:00, on day 15 (if it is also Friday).");
  assertEquals(
    describe("30 18 15,L MAR FRI", { domAndDow: true }),
    "At 18:30, on day 15 and the last day of the month (if it is also Friday), in March.",
  );
  assertEquals(
    describe("0 0 1 * FRI#L,MON#1", { domAndDow: true }),
    "At 00:00, on day 1 (if it is also one of: the last Friday of the month and the 1st Monday of the month).",
  );
  assertEquals(
    describe("0 0 1 * MON,FRI", { domAndDow: true }),
    "At 00:00, on day 1 (if it is also one of: Monday and Friday).",
  );
  assertEquals(
    describe("0 0 1 * +MON-FRI"),
    "At 00:00, on day 1 (if it is also one of: Monday, Tuesday, Wednesday, Thursday, and Friday).",
  );
  assertEquals(
    describe("0 0 1 * MON#2,FRI#2", { domAndDow: true }),
    "At 00:00, on day 1 (if it is also one of: the 2nd Monday and Friday of the month).",
  );
});

test("describe() - full day ranges", function () {
  assertEquals(describe("0 0 * * 0-6"), "At 00:00.");
  assertEquals(describe("0 0 * * */1"), "At 00:00.");
  assertEquals(describe("0 0 1-31 * *"), "At 00:00.");
  assertEquals(describe("0 0 */1 * *"), "At 00:00.");
  assertEquals(describe("0 0 1-31 * 0-6"), "At 00:00.");
  assertEquals(describe("0 0 1-31 * 0-6", { domAndDow: true }), "At 00:00.");
  assertEquals(describe("0 0 * * 1-7"), "At 00:00.");
  assertEquals(
    describe("0 0 * * 1-7", { alternativeWeekdays: true }),
    "At 00:00.",
  );
  // Under OR logic a full range also makes the other day field irrelevant
  assertEquals(describe("0 0 15 * 0-6"), "At 00:00.");
  assertEquals(describe("0 0 1-31 * MON"), "At 00:00.");
  // Under AND logic the other day field still decides
  assertEquals(describe("0 0 15 * 0-6", { domAndDow: true }), "At 00:00, on day 15.");
  assertEquals(describe("0 0 1-31 * MON", { domAndDow: true }), "At 00:00, on Monday.");
  assertEquals(describe("0 0 15 * +0-6"), "At 00:00, on day 15.");
  assertEquals(describe("0 0 1-31 * +MON"), "At 00:00, on Monday.");
});

test("describe() - months and years", function () {
  assertEquals(describe("* * * JAN *"), "Every minute, in January.");
  assertEquals(describe("* * * 1,3,5 *"), "Every minute, in January, March, and May.");
  assertEquals(describe("0 0 1 */2 *"), "At 00:00, on day 1, in every 2 months.");
  assertEquals(
    describe("30 18 15,L MAR *"),
    "At 18:30, on day 15 and the last day of the month, in March.",
  );
  assertEquals(
    describe("0 0 0 1 1 * 2025"),
    "At 00:00, on day 1, in January, in year 2025.",
  );
  assertEquals(
    describe("0 0 0 1 1 * 2025-2030"),
    "At 00:00, on day 1, in January, in year 2025-2030.",
  );
  assertEquals(describe("0 0 0 1 1 * */2"), "At 00:00, on day 1, in January, in every 2 years.");
});

test("describe() - swedish ordinal steps", function () {
  // 1:a, 2:a, 3:e ... 11:e, 12:e ... 21:a, 22:a
  assertEquals(describe("*/2 * * * *", {}, swedish), "Vid var 2:a minut.");
  assertEquals(describe("*/3 * * * *", {}, swedish), "Vid var 3:e minut.");
  assertEquals(
    describe("0 0 0 1 1 * */11", {}, swedish),
    "Klockan 00:00, på dag 1, i januari, i var 11:e år.",
  );
  assertEquals(describe("*/12 * * * *", {}, swedish), "Vid var 12:e minut.");
  assertEquals(
    describe("0 0 0 1 1 * */22", {}, swedish),
    "Klockan 00:00, på dag 1, i januari, i var 22:a år.",
  );
  assertEquals(
    describe("0 0 0 1 1 * */21", {}, swedish),
    "Klockan 00:00, på dag 1, i januari, i var 21:a år.",
  );
  assertEquals(describe("0 */2 * * *", {}, swedish), "Vid minut 0, var 2:a timme.");
  assertEquals(describe("*/2 0 14 * * *", {}, swedish), "Klockan 14:00, var 2:a sekund.");
  assertEquals(
    describe("0 0 0 1 1 * */111", {}, swedish),
    "Klockan 00:00, på dag 1, i januari, i var 111:e år.",
  );
});

test("describe() - steps that do not divide the field list the values", function () {
  assertEquals(describe("*/21 * * * *"), "At minute 0, 21, and 42 past every hour.");
  assertEquals(describe("*/7 * * * * *"), "At second 0, 7, 14, 21, 28, 35, 42, 49, and 56.");
  assertEquals(describe("0 */5 * * *"), "At minute 0, of hour 0, 5, 10, 15, and 20.");
  assertEquals(describe("0 0 1 */5 *"), "At 00:00, on day 1, in January, June, and November.");
  assertEquals(describe("0 */6 * * *"), "At minute 0, of every 6 hours.");
  assertEquals(
    describe("*/21 * * * *", {}, swedish),
    "Vid minut 0, 21 och 42 över varje heltimme.",
  );
  assertEquals(
    describe("*/11 * * * *", {}, swedish),
    "Vid minut 0, 11, 22, 33, 44 och 55 över varje heltimme.",
  );
  assertEquals(
    describe("*/22 * * * *", {}, swedish),
    "Vid minut 0, 22 och 44 över varje heltimme.",
  );
  assertEquals(
    describe("*/7 * * * * *", {}, swedish),
    "Vid sekund 0, 7, 14, 21, 28, 35, 42, 49 och 56.",
  );
  assertEquals(describe("0 */5 * * *", {}, swedish), "Vid minut 0, timme 0, 5, 10, 15 och 20.");
});

test("describe() - swedish", function () {
  assertEquals(describe("* 0 * * *", {}, swedish), "Varje minut under timme 0.");
  assertEquals(describe("* * 0,12 * * *", {}, swedish), "Varje sekund under timme 0 och 12.");
  assertEquals(
    describe("0 0 1 */2 *", {}, swedish),
    "Klockan 00:00, på dag 1, i var 2:a månad.",
  );
  assertEquals(
    describe("0 0 0 1 1 * */2", {}, swedish),
    "Klockan 00:00, på dag 1, i januari, i var 2:a år.",
  );
  assertEquals(
    describe("0 12 * * 1-5", {}, swedish),
    "Klockan 12:00, på måndag, tisdag, onsdag, torsdag och fredag.",
  );
  assertEquals(
    describe("0 0 1 * MON,FRI", {}, swedish),
    "Klockan 00:00, på dag 1, och på måndag och fredag.",
  );
  assertEquals(describe("0 0 15 * FRI", {}, swedish), "Klockan 00:00, på dag 15 eller fredag.");
  assertEquals(
    describe("0 0 1 * MON-FRI", {}, swedish),
    "Klockan 00:00, på dag 1, och på måndag, tisdag, onsdag, torsdag och fredag.",
  );
  assertEquals(
    describe("0 0 1 * MON,FRI", { domAndDow: true }, swedish),
    "Klockan 00:00, på dag 1 (om det också är en av: måndag och fredag).",
  );
});

test("describe() - custom language", function () {
  const twelveHour: CronDescribeLanguage = {
    ...english,
    timeOfDay: (hour, minute, second) =>
      `${hour % 12 || 12}:${String(minute).padStart(2, "0")}` +
      (second === undefined ? "" : `:${String(second).padStart(2, "0")}`) +
      (hour < 12 ? " AM" : " PM"),
  };
  assertEquals(describe("0 14 * * *", {}, twelveHour), "At 2:00 PM.");
  assertEquals(describe("30 0 0 * * *", {}, twelveHour), "At 12:00:30 AM.");
  assertEquals(
    describe("0 0 15 * FRI", {}, { ...english, or: "OR" }),
    "At 00:00, on day 15 OR Friday.",
  );
});

test("describe() - no grammatical errors", function () {
  for (const pattern of ["* 0 * * *", "* * 0 * * *", "0 * 0 * * *", "* 0 * 1 *", "* 0 * * MON"]) {
    const description = describe(pattern) as string;
    assertEquals(/At of|At ,|^At \.| past of /.test(description), false, description);
  }
});

test("describe() - undefined for date-based jobs", function () {
  assertEquals(new Cron(new Date(Date.now() + 60000), { paused: true }).describe(), undefined);
});
