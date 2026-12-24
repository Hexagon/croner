import {
  ANY_OCCURRENCE,
  type CronPattern,
  LAST_OCCURRENCE,
  OCCURRENCE_BITMASKS,
} from "./pattern.ts";

/**
 * The phrases used by `describe()`. Pass your own to describe a pattern in another language, or
 * spread one of the built-in languages and override parts of it:
 *
 * ```ts
 * job.describe({ ...english, timeOfDay: (h, m) => `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}` });
 * ```
 */
export interface CronDescribeLanguage {
  /** "Every minute" */
  everyMinute: string;
  /** "Every second" */
  everySecond: string;
  /** "every 15 minutes" */
  everyXMinutes(step: number): string;
  /** "every 10 seconds" */
  everyXSeconds(step: number): string;
  /** "of every 2 hours" */
  everyXHours(step: number): string;
  /** "every 2 months" */
  everyXMonths(step: number): string;
  /** "every 2 years" */
  everyXYears(step: number): string;

  /** Formats a time of day, "14:00" or "14:00:30". Override for a 12-hour clock. */
  timeOfDay(hour: number, minute: number, second?: number): string;
  /** "At 14:00" */
  atTime(time: string): string;
  /** "At 14:00, every 10 seconds" */
  atTimeAndEveryXSeconds(time: string, step: number): string;
  /** "At 14:00, at second 10-20" */
  atTimeAtSecond(time: string, seconds: string): string;

  /** "At minute 5" */
  atPhrase(phrase: string): string;
  /** "on Monday" */
  onPhrase(phrase: string): string;
  /** "in January" */
  inPhrase(phrase: string): string;

  /** "second 10-20" */
  secondPhrase(list: string): string;
  /** "minute 2, 4, and 6" */
  minutePhrase(list: string): string;
  /** "minute 5 past every hour" */
  minutePastEveryHourPhrase(minutePhrase: string): string;
  /** "of hour 0-6" */
  hourPhrase(list: string): string;
  /** "Every minute past hour 0", from "Every minute" and "hour 0" */
  everyPastPhrase(every: string, hours: string): string;
  /** "hour 0 and 12", used by everyPastPhrase */
  pastHourPhrase(list: string): string;
  /** "year 2025" */
  yearPhrase(list: string): string;
  /** "day 1 and 15" */
  dayPhrase(list: string): string;

  /** "the last day of the month" (L in day-of-month) */
  lastDayOfMonth: string;
  /** "the last weekday of the month" (LW in day-of-month) */
  lastWeekdayOfMonth: string;
  /** "the weekday nearest day 15" (15W) */
  weekdayNearestDay(days: string): string;
  /** "the last Friday of the month" (5L) */
  lastDayOfWeekOfMonth(day: string): string;
  /** "the 3rd Tuesday of the month" (2#3) */
  nthDayOfWeekOfMonth(n: number, day: string): string;

  /** "(if it is also Friday)", for day-of-month AND day-of-week */
  ifAlso(dayOfWeek: string): string;
  /** "(if it is also one of: ...)", for day-of-month AND several day-of-week descriptions */
  ifAlsoOneOf(dayOfWeek: string): string;

  /** "and", between two items */
  and: string;
  /** ", and", before the last of three or more items */
  serialAnd: string;
  /** "or", between day-of-month and day-of-week */
  or: string;

  /** Sunday to Saturday */
  dayNames: string[];
  /** January to December */
  monthNames: string[];
}

const pad = (n: number) => (n < 10 ? "0" : "") + n;

/**
 * English phrases for `describe()`, the default.
 */
export const english: CronDescribeLanguage = {
  everyMinute: "Every minute",
  everySecond: "Every second",
  everyXMinutes: (s) => `every ${s} minutes`,
  everyXSeconds: (s) => `every ${s} seconds`,
  everyXHours: (s) => `of every ${s} hours`,
  everyXMonths: (s) => `every ${s} months`,
  everyXYears: (s) => `every ${s} years`,
  timeOfDay: (h, m, s) => `${pad(h)}:${pad(m)}` + (s === undefined ? "" : `:${pad(s)}`),
  atTime: (t) => `At ${t}`,
  atTimeAndEveryXSeconds: (t, s) => `At ${t}, every ${s} seconds`,
  atTimeAtSecond: (t, s) => `At ${t}, at second ${s}`,
  atPhrase: (p) => `At ${p}`,
  onPhrase: (p) => `on ${p}`,
  inPhrase: (p) => `in ${p}`,
  secondPhrase: (s) => `second ${s}`,
  minutePhrase: (s) => `minute ${s}`,
  minutePastEveryHourPhrase: (s) => `${s} past every hour`,
  hourPhrase: (s) => `of hour ${s}`,
  everyPastPhrase: (e, h) => `${e} past ${h}`,
  pastHourPhrase: (s) => `hour ${s}`,
  yearPhrase: (s) => `year ${s}`,
  dayPhrase: (s) => `day ${s}`,
  lastDayOfMonth: "the last day of the month",
  lastWeekdayOfMonth: "the last weekday of the month",
  weekdayNearestDay: (d) => `the weekday nearest day ${d}`,
  lastDayOfWeekOfMonth: (d) => `the last ${d} of the month`,
  nthDayOfWeekOfMonth: (n, d) => `the ${n}${["st", "nd", "rd"][n - 1] ?? "th"} ${d} of the month`,
  ifAlso: (d) => `(if it is also ${d})`,
  ifAlsoOneOf: (d) => `(if it is also one of: ${d})`,
  and: "and",
  serialAnd: ", and",
  or: "or",
  dayNames: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
  monthNames: [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ],
};

/**
 * A Swedish ordinal number, "2:a" or "3:e". Numbers ending in 1 or 2 take ":a" (första, andra),
 * except 11 and 12 (elfte, tolfte).
 */
const swedishOrdinal = (n: number) =>
  `${n}:${(n % 10 === 1 || n % 10 === 2) && n % 100 !== 11 && n % 100 !== 12 ? "a" : "e"}`;

/**
 * Swedish phrases for `describe()`.
 */
export const swedish: CronDescribeLanguage = {
  everyMinute: "Varje minut",
  everySecond: "Varje sekund",
  everyXMinutes: (s) => `var ${swedishOrdinal(s)} minut`,
  everyXSeconds: (s) => `var ${swedishOrdinal(s)} sekund`,
  everyXHours: (s) => `var ${swedishOrdinal(s)} timme`,
  everyXMonths: (s) => `var ${swedishOrdinal(s)} månad`,
  everyXYears: (s) => `var ${swedishOrdinal(s)} år`,
  timeOfDay: english.timeOfDay,
  atTime: (t) => `Klockan ${t}`,
  atTimeAndEveryXSeconds: (t, s) => `Klockan ${t}, var ${swedishOrdinal(s)} sekund`,
  atTimeAtSecond: (t, s) => `Klockan ${t}, på sekund ${s}`,
  atPhrase: (p) => `Vid ${p}`,
  onPhrase: (p) => `på ${p}`,
  inPhrase: (p) => `i ${p}`,
  secondPhrase: (s) => `sekund ${s}`,
  minutePhrase: (s) => `minut ${s}`,
  minutePastEveryHourPhrase: (s) => `${s} över varje heltimme`,
  hourPhrase: (s) => `timme ${s}`,
  everyPastPhrase: (e, h) => `${e} under ${h}`,
  pastHourPhrase: (s) => `timme ${s}`,
  yearPhrase: (s) => `år ${s}`,
  dayPhrase: (s) => `dag ${s}`,
  lastDayOfMonth: "sista dagen i månaden",
  lastWeekdayOfMonth: "sista vardagen i månaden",
  weekdayNearestDay: (d) => `vardagen närmast dag ${d}`,
  lastDayOfWeekOfMonth: (d) => `sista ${d} i månaden`,
  nthDayOfWeekOfMonth: (n, d) =>
    `${["första", "andra", "tredje", "fjärde", "femte"][n - 1]} ${d} i månaden`,
  ifAlso: (d) => `(om det också är ${d})`,
  ifAlsoOneOf: (d) => `(om det också är en av: ${d})`,
  and: "och",
  serialAnd: " och",
  or: "eller",
  dayNames: ["söndag", "måndag", "tisdag", "onsdag", "torsdag", "fredag", "lördag"],
  monthNames: [
    "januari",
    "februari",
    "mars",
    "april",
    "maj",
    "juni",
    "juli",
    "augusti",
    "september",
    "oktober",
    "november",
    "december",
  ],
};

/** Indices of the set values of a field, plus offset */
function setValues(field: number[], offset = 0, from = 0): number[] {
  const values: number[] = [];
  for (let i = from; i < field.length; i++) if (field[i]) values.push(i + offset);
  return values;
}

/**
 * The step of values that are exactly what `*` with a step gives, such as 0, 15, 30 and 45 for
 * minutes (*\/15), or 0 if they are not. Two values are listed instead, so 0 and 12 for hours
 * stays "0 and 12".
 *
 * @param values Sorted values
 * @param origin First value of the stepping, 0 for most fields and 1 for months
 * @param min Smallest valid value
 * @param max Largest valid value
 */
function wildcardStep(
  values: number[],
  origin: number,
  min: number,
  max: number,
  wraps = true,
): number {
  if (values.length < 3) return 0;
  const step = values[1] - values[0];
  if (step < 2) return 0;
  let expected = origin;
  while (expected < min) expected += step;
  for (const value of values) {
    if (value !== expected) return 0;
    expected += step;
  }
  if (wraps) return expected === max + 1 ? step : 0;
  return expected > max ? step : 0;
}

function textList(items: string[], lang: CronDescribeLanguage): string {
  if (items.length < 2) return items[0] ?? "";
  if (items.length === 2) return `${items[0]} ${lang.and} ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}${lang.serialAnd} ${items[items.length - 1]}`;
}

/** Number list, with ranges for three or more consecutive values: "1-5, 7, and 9" */
function numberList(values: number[], lang: CronDescribeLanguage): string {
  const items: string[] = [];
  let i = 0;
  while (i < values.length) {
    let j = i;
    while (j + 1 < values.length && values[j + 1] === values[j] + 1) j++;
    if (j > i + 1) {
      items.push(`${values[i]}-${values[j]}`);
    } else {
      for (let k = i; k <= j; k++) items.push(String(values[k]));
    }
    i = j + 1;
  }
  return textList(items, lang);
}

function describeTime(pattern: CronPattern, lang: CronDescribeLanguage): string {
  const sec = setValues(pattern.second);
  const min = setValues(pattern.minute);
  const hour = setValues(pattern.hour);

  const allSec = sec.length === 60;
  const allMin = min.length === 60;
  const allHour = hour.length === 24;
  const defaultSec = sec.length === 1 && sec[0] === 0;
  const secStep = wildcardStep(sec, 0, 0, 59);
  const minStep = wildcardStep(min, 0, 0, 59);
  const hourStep = wildcardStep(hour, 0, 0, 23);

  if (allSec && allMin && allHour) return lang.everySecond;
  if (defaultSec && allMin && allHour) return lang.everyMinute;
  if (defaultSec && minStep && allHour) return lang.atPhrase(lang.everyXMinutes(minStep));

  // A specific time of day, HH:MM
  if (!allSec && hour.length === 1 && min.length === 1) {
    const time = lang.timeOfDay(hour[0], min[0]);
    if (defaultSec) return lang.atTime(time);
    if (secStep) return lang.atTimeAndEveryXSeconds(time, secStep);
    if (sec.length === 1) return lang.atTime(lang.timeOfDay(hour[0], min[0], sec[0]));
    return lang.atTimeAtSecond(time, numberList(sec, lang));
  }

  // Every minute or second during some hours, "Every minute past hour 0"
  if ((defaultSec || allSec) && allMin && !allHour) {
    const every = allSec ? lang.everySecond : lang.everyMinute;
    if (hourStep) return `${every}, ${lang.everyXHours(hourStep)}`;
    return lang.everyPastPhrase(every, lang.pastHourPhrase(numberList(hour, lang)));
  }

  const parts: string[] = [];
  if (allSec) {
    parts.push(lang.everySecond);
  } else if (!defaultSec) {
    parts.push(secStep ? lang.everyXSeconds(secStep) : lang.secondPhrase(numberList(sec, lang)));
  }

  if (minStep) {
    parts.push(lang.everyXMinutes(minStep));
  } else if (!allMin) {
    const minutes = lang.minutePhrase(numberList(min, lang));
    parts.push(allHour ? lang.minutePastEveryHourPhrase(minutes) : minutes);
  }

  if (!allHour) {
    parts.push(hourStep ? lang.everyXHours(hourStep) : lang.hourPhrase(numberList(hour, lang)));
  }

  if (parts.length === 0) return lang.everyMinute;
  if (parts.length > 1 && parts[0] === lang.everySecond) return parts.join(", ");
  return lang.atPhrase(parts.join(", "));
}

function describeDayOfMonth(pattern: CronPattern, lang: CronDescribeLanguage): string {
  const parts: string[] = [];
  const days = setValues(pattern.day, 1);
  if (days.length) parts.push(lang.dayPhrase(numberList(days, lang)));
  if (pattern.lastDayOfMonth) parts.push(lang.lastDayOfMonth);
  const nearest = setValues(pattern.nearestWeekdays, 1);
  if (nearest.length) parts.push(lang.weekdayNearestDay(numberList(nearest, lang)));
  if (pattern.lastWeekday) parts.push(lang.lastWeekdayOfMonth);
  return textList(parts, lang);
}

function describeDayOfWeek(pattern: CronPattern, lang: CronDescribeLanguage): string[] {
  const parts: string[] = [];
  const dow = pattern.dayOfWeek.slice(0, 7);
  const names = (test: (v: number) => boolean) =>
    textList(
      lang.dayNames.filter((_, i) => test(dow[i])),
      lang,
    );

  const last = names((v) => v !== ANY_OCCURRENCE && (v & LAST_OCCURRENCE) !== 0);
  if (last) parts.push(lang.lastDayOfWeekOfMonth(last));

  OCCURRENCE_BITMASKS.forEach((bit, i) => {
    const nth = names((v) => v !== ANY_OCCURRENCE && (v & bit) !== 0);
    if (nth) parts.push(lang.nthDayOfWeekOfMonth(i + 1, nth));
  });

  const regular = names((v) => v === ANY_OCCURRENCE);
  if (regular) parts.push(regular);
  return parts;
}

function describeDay(
  pattern: CronPattern,
  domAndDow: boolean,
  lang: CronDescribeLanguage,
): string {
  // A full range such as "1-31" or "0-6" matches every day, like "*"
  const fullDOM = pattern.day.every((value) => value !== 0);
  const fullDOW = pattern.dayOfWeek.slice(0, 7).every((value) => value === ANY_OCCURRENCE);

  if (pattern.starDOW) {
    return fullDOM ? "" : lang.onPhrase(describeDayOfMonth(pattern, lang));
  }

  const dowParts = describeDayOfWeek(pattern, lang);
  const dow = textList(dowParts, lang);
  if (pattern.starDOM) return fullDOW ? "" : lang.onPhrase(dow);

  const andLogic = domAndDow || pattern.useAndLogic;
  // Under OR logic a full range makes the other day field irrelevant, because every day
  // matches it. Under AND logic it adds no restriction, and the other field still decides.
  if (fullDOM || fullDOW) {
    if (!andLogic || (fullDOM && fullDOW)) return "";
    return lang.onPhrase(fullDOM ? dow : describeDayOfMonth(pattern, lang));
  }

  const dom = lang.onPhrase(describeDayOfMonth(pattern, lang));
  // One part can name several weekdays, "Monday and Friday", and a day is only one of them
  const multipleDow = dowParts.length > 1 ||
    pattern.dayOfWeek.slice(0, 7).filter(Boolean).length > 1;
  if (andLogic) {
    return `${dom} ${multipleDow ? lang.ifAlsoOneOf(dow) : lang.ifAlso(dow)}`;
  }
  const domCount = pattern.day.filter(Boolean).length +
    pattern.nearestWeekdays.filter(Boolean).length +
    Number(pattern.lastDayOfMonth) + Number(pattern.lastWeekday);
  return domCount > 1 || multipleDow
    ? `${dom}, ${lang.and} ${lang.onPhrase(dow)}`
    : `${dom} ${lang.or} ${dow}`;
}

function describeMonth(pattern: CronPattern, lang: CronDescribeLanguage): string {
  const months = setValues(pattern.month, 1);
  if (months.length === 12) return "";
  const step = wildcardStep(months, 1, 1, 12);
  if (step) return lang.inPhrase(lang.everyXMonths(step));
  return lang.inPhrase(textList(months.map((m) => lang.monthNames[m - 1]), lang));
}

function describeYear(pattern: CronPattern, lang: CronDescribeLanguage): string {
  if (pattern.starYear) return "";
  const years = setValues(pattern.year, 0, 1);
  if (years.length === 9999) return "";
  const step = wildcardStep(years, 0, 1, 9999, false);
  if (step) return lang.inPhrase(lang.everyXYears(step));
  return lang.inPhrase(lang.yearPhrase(numberList(years, lang)));
}

/**
 * Describe a parsed pattern in words, such as "At 12:00, on Monday."
 *
 * @param pattern The parsed pattern
 * @param domAndDow True if day-of-month and day-of-week are combined with AND
 * @param lang The phrases to use
 */
export function describePattern(
  pattern: CronPattern,
  domAndDow: boolean,
  lang: CronDescribeLanguage = english,
): string {
  const description = [
    describeTime(pattern, lang),
    describeDay(pattern, domAndDow, lang),
    describeMonth(pattern, lang),
    describeYear(pattern, lang),
  ].filter((part) => part).join(", ");
  if (!description) return "";
  return description.charAt(0).toUpperCase() + description.slice(1) + ".";
}
