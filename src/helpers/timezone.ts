import { utcTime } from "./calendar.ts";

/**
 * Timezone conversion utilities for Croner
 *
 * Based on minitz by Hexagon <hexagon@56k.guru>
 * Integrated as part of Croner for timezone-aware cron scheduling
 */

/**
 * Represents a point in time in a specific timezone
 */
export interface TimePoint {
  y: number; // Year: 1970--
  m: number; // Month: 1-12
  d: number; // Day: 1-31
  h: number; // Hour: 0-23
  i: number; // Minute: 0-59
  s: number; // Second: 0-59
  tz?: string; // Time zone in IANA database format 'Europe/Stockholm'
}

/**
 * Helper function to convert TimePoint components to UTC milliseconds
 *
 * @param tp - TimePoint to convert
 * @returns Milliseconds since epoch (UTC)
 */
function timePointToMs(tp: TimePoint): number {
  return utcTime(tp.y, tp.m - 1, tp.d, tp.h, tp.i, tp.s);
}

/**
 * Helper function to check if two TimePoints represent the same local time
 *
 * @param tp1 - First TimePoint
 * @param tp2 - Second TimePoint
 * @returns True if both represent the same local time components
 */
function timePointsMatch(tp1: TimePoint, tp2: TimePoint): boolean {
  return tp1.y === tp2.y && tp1.m === tp2.m && tp1.d === tp2.d &&
    tp1.h === tp2.h && tp1.i === tp2.i && tp1.s === tp2.s;
}

/**
 * Whether an ISO 8601 string specifies UTC or a UTC offset, and so is an exact instant
 *
 * @param dtStr - an ISO 8601 format date and time string
 */
export function hasUtcDesignator(dtStr: string): boolean {
  // Z-flag (or z, as RFC 3339 allows) included, or + or - included after the date. The date
  // itself contains hyphens, and an expanded year (2026 written +002026) moves them, so look
  // only at what follows it. Other formats keep the old cut, after character 9 (20200101 or
  // 2020-01-0), so the hyphens of a plain date are not read as an offset.
  const date = /^\s*(?:[+-]\d{6}|\d{4})-\d{2}-\d{2}/.exec(dtStr);
  const stringEnd = date ? dtStr.slice(date[0].length) : dtStr.substring(9);
  return /z/i.test(stringEnd) || stringEnd.includes("+") || stringEnd.includes("-");
}

/**
 * Helper function that takes an ISO8601 local date time string and creates a TimePoint.
 * Throws on failure. Throws on invalid date or time.
 *
 * @param dtStr - an ISO 8601 format date and time string with all components, e.g. 2015-11-24T19:40:00
 * @param tz - Optional timezone
 * @returns TimePoint (whole seconds) and milliseconds from parsing the string
 */
function parseISOLocal(dtStr: string, tz?: string): { tp: TimePoint; ms: number } {
  // Parse date using built in Date.parse
  const pd = new Date(Date.parse(dtStr));

  // Check for completeness
  if (isNaN(pd as unknown as number)) {
    throw new Error("Invalid ISO8601 passed to timezone parser.");
  }

  // Date.parse may accept a day up to 31 in any month and roll it over into the next month, as in
  // 2026-02-30. The day must be within the length of its month (RFC 3339 section 5.7). Date.parse
  // skips leading whitespace, so the check does too.
  const date = /^\s*([+-]\d{6}|\d{4})-(\d{2})-(\d{2})/.exec(dtStr);
  if (
    date && Number(date[3]) > new Date(utcTime(Number(date[1]), Number(date[2]), 0)).getUTCDate()
  ) {
    throw new Error("Invalid ISO8601 passed to timezone parser.");
  }

  // If date/time is specified in UTC or with a UTC offset, return time in UTC,
  // else return local time and include timezone identifier.
  // A TimePoint holds whole seconds, so the milliseconds are returned separately.
  if (hasUtcDesignator(dtStr)) {
    return {
      tp: createTimePoint(
        pd.getUTCFullYear(),
        pd.getUTCMonth() + 1,
        pd.getUTCDate(),
        pd.getUTCHours(),
        pd.getUTCMinutes(),
        pd.getUTCSeconds(),
        "Etc/UTC",
      ),
      ms: pd.getUTCMilliseconds(),
    };
  }

  // Date.parse reads a local time in the system timezone, which moves a time that is in a DST
  // gap there, and reads a date without a time as UTC. In the standard format, read the date and
  // time as UTC instead, to keep the wall clock time. A date without a time means 00:00:00.
  const m = /^\s*((?:[+-]\d{6}|\d{4})-\d{2}-\d{2})(?:[Tt ](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?))?\s*$/
    .exec(
      dtStr,
    );
  const wall = m ? new Date(Date.parse(`${m[1]}T${m[2] ?? "00:00:00"}Z`)) : undefined;
  if (wall && !isNaN(wall.getTime())) {
    return {
      tp: createTimePoint(
        wall.getUTCFullYear(),
        wall.getUTCMonth() + 1,
        wall.getUTCDate(),
        wall.getUTCHours(),
        wall.getUTCMinutes(),
        wall.getUTCSeconds(),
        tz,
      ),
      ms: wall.getUTCMilliseconds(),
    };
  } else {
    return {
      tp: createTimePoint(
        pd.getFullYear(),
        pd.getMonth() + 1,
        pd.getDate(),
        pd.getHours(),
        pd.getMinutes(),
        pd.getSeconds(),
        tz,
      ),
      ms: pd.getMilliseconds(),
    };
  }
}

/**
 * Converts a date/time from a specific timezone to a normal date object using the system local time
 *
 * @param y - Year: 1970--
 * @param m - Month: 1-12
 * @param d - Day: 1-31
 * @param h - Hour: 0-23
 * @param i - Minute: 0-59
 * @param s - Second: 0-59
 * @param tz - Time zone in IANA database format 'Europe/Stockholm'
 * @param throwOnInvalid - Default is to return the adjusted time if the call happens during a Daylight-Saving-Time switch
 * @returns Normal date object with correct UTC and system local time
 */
export function fromTimezone(
  y: number,
  m: number,
  d: number,
  h: number,
  i: number,
  s: number,
  tz: string,
  throwOnInvalid?: boolean,
): Date {
  return fromTZ(createTimePoint(y, m, d, h, i, s, tz), throwOnInvalid);
}

/**
 * Converts a date/time from a specific timezone to a normal date object using the system local time
 *
 * @param localTimeStr - ISO8601 formatted local time string, non UTC
 * @param tz - Time zone in IANA database format 'Europe/Stockholm'
 * @param throwOnInvalid - Default is to return the adjusted time if the call happens during a DST switch
 * @returns Normal date object
 */
export function fromTZISO(localTimeStr: string, tz?: string, throwOnInvalid?: boolean): Date {
  const { tp, ms } = parseISOLocal(localTimeStr, tz);
  // Keep the milliseconds of the string, so it is the same instant as the equivalent Date
  return new Date(fromTZ(tp, throwOnInvalid).getTime() + ms);
}

/**
 * Converts a date/time from a specific timezone to a normal date object using the system local time
 *
 * @param tp - TimePoint with specified timezone
 * @param throwOnInvalid - Default is to return the adjusted time if the call happens during a DST switch
 * @returns Normal date object, the first occurrence if the time occurs twice
 */
export function fromTZ(tp: TimePoint, throwOnInvalid?: boolean): Date {
  const resolved = resolveLocal(tp);
  if (resolved.kind === "single") return resolved.date;
  if (resolved.kind === "ambiguous") return resolved.earlier;
  if (throwOnInvalid) throw new Error("Invalid date passed to fromTZ()");
  return resolved.after;
}

/**
 * The real instants of a local time:
 * - single: the time occurs once
 * - ambiguous: the time occurs twice, as the clock goes back (DST fall back)
 * - gap: the time does not exist, as the clock jumps forward (DST spring forward).
 *   The clock change happens between `before` and `after`, and `after` is the
 *   instant the time would have had with the offset from before the change.
 */
export type LocalResolution =
  | { kind: "single"; date: Date }
  | { kind: "ambiguous"; earlier: Date; later: Date }
  | { kind: "gap"; before: Date; after: Date };

/**
 * Resolves a local time in a timezone to its real instants
 *
 * @param tp - TimePoint with specified timezone, or without timezone for system local time
 */
export function resolveLocal(tp: TimePoint): LocalResolution {
  const targetMs = timePointToMs(tp);
  const offsetAt = (ms: number) => utcOffsetMs(new Date(ms), tp.tz);

  // First guess: the target local time, adjusted by the offset at the target time read as UTC
  const guessMs = targetMs - offsetAt(targetMs);
  const guessLocal = toTZ(new Date(guessMs), tp.tz);

  if (timePointsMatch(guessLocal, tp)) {
    // The time exists. It occurs twice if the offset drops within a few hours,
    // and the same local time is found one offset change earlier or later.
    const offset = timePointToMs(guessLocal) - guessMs;
    const earlierMs = guessMs - (offsetAt(guessMs - DST_PROBE_MS) - offset);
    if (earlierMs < guessMs && timePointsMatch(toTZ(new Date(earlierMs), tp.tz), tp)) {
      return { kind: "ambiguous", earlier: new Date(earlierMs), later: new Date(guessMs) };
    }
    const laterMs = guessMs + (offset - offsetAt(guessMs + DST_PROBE_MS));
    if (laterMs > guessMs && timePointsMatch(toTZ(new Date(laterMs), tp.tz), tp)) {
      return { kind: "ambiguous", earlier: new Date(guessMs), later: new Date(laterMs) };
    }
    return { kind: "single", date: new Date(guessMs) };
  }

  // First guess didn't match, refine with the offset at the first guess
  const guess2Ms = targetMs - (timePointToMs(guessLocal) - guessMs);
  if (timePointsMatch(toTZ(new Date(guess2Ms), tp.tz), tp)) {
    return { kind: "single", date: new Date(guess2Ms) };
  }

  // Neither guess matches - we're in a DST gap (spring forward)
  return {
    kind: "gap",
    before: new Date(Math.min(guessMs, guess2Ms)),
    after: new Date(Math.max(guessMs, guess2Ms)),
  };
}

/**
 * No DST transition moves the clock more than this, so it is far enough to look for one
 */
const DST_PROBE_MS = 3 * 3600000;

/**
 * Helper function to get the UTC offset of a timezone at an instant
 *
 * @returns Offset in milliseconds, local time minus UTC
 */
export function utcOffsetMs(date: Date, tz?: string): number {
  return timePointToMs(toTZ(date, tz)) - (date.getTime() - date.getUTCMilliseconds());
}

/**
 * Finds the instant the UTC offset changes, between two instants with different offsets
 *
 * @param fromMs - Instant before the change, whole seconds
 * @param toMs - Instant after the change, whole seconds
 * @param tz - Timezone, or undefined for system local time
 * @returns The first whole second with the new offset
 */
export function findOffsetChange(fromMs: number, toMs: number, tz?: string): number {
  const fromOffset = utcOffsetMs(new Date(fromMs), tz);
  while (toMs - fromMs > 1000) {
    const middle = fromMs + Math.floor((toMs - fromMs) / 2000) * 1000;
    if (utcOffsetMs(new Date(middle), tz) === fromOffset) {
      fromMs = middle;
    } else {
      toMs = middle;
    }
  }
  return toMs;
}

/**
 * Which pass of a repeated local time an instant is on, as the clock goes back (DST fall back)
 *
 * @returns "earlier" or "later", or undefined if the local time of the instant occurs only once
 */
export function foldOf(ms: number, tz?: string): "earlier" | "later" | undefined {
  const resolved = resolveLocal(toTZ(new Date(ms), tz));
  if (resolved.kind !== "ambiguous") return undefined;
  return ms < resolved.later.getTime() ? "earlier" : "later";
}

/** The start of year 1 in UTC, and the length of a day */
const YEAR_ONE_MS = utcTime(1, 0, 1);
const DAY_MS = 86400000;

/**
 * What is kept of a timezone.
 *
 * Creating an Intl.DateTimeFormat is expensive, so keep one per timezone.
 *
 * Formatting a date is slow too, and finding one run takes about ten conversions. So keep one
 * known UTC offset per timezone and UTC day, and start over after MAX_KNOWN_DAYS days. No timezone
 * changes its offset twice within two days (the shortest time between two changes in the IANA
 * database is almost four days), so between two instants on neighboring days with the same
 * offset, every instant has that offset.
 */
interface KnownZone {
  formatter: Intl.DateTimeFormat;
  days: Map<number, { ms: number; offset: number }>;
}
const MAX_KNOWN_DAYS = 1000;

/**
 * The known timezones, by the name Intl gives them and by every name they were asked for with. Intl
 * accepts any letter case, so there is no end to the names. Start over after about MAX_ZONE_NAMES,
 * which is more than the IANA database has.
 */
const knownZones = new Map<string, KnownZone>();
const MAX_ZONE_NAMES = 1000;

/** The last instant of a Date, in milliseconds since 1970 */
const MAX_DATE_MS = 8.64e15;

/**
 * Converts a date object to a TimePoint in the specified timezone
 *
 * @param d - Date to convert
 * @param tzStr - Target timezone in IANA database format
 * @returns TimePoint representing the date in the target timezone
 */
export function toTZ(d: Date, tzStr?: string): TimePoint {
  // System local time
  if (tzStr === undefined) {
    return createTimePoint(
      d.getFullYear(),
      d.getMonth() + 1,
      d.getDate(),
      d.getHours(),
      d.getMinutes(),
      d.getSeconds(),
    );
  }

  // An invalid date, or one at the very end of the range of Date, which has no day after it
  const ms = d.getTime();
  if (!(Math.abs(ms) < MAX_DATE_MS - DAY_MS)) return formatInTZ(d, tzStr);

  const day = Math.floor(ms / DAY_MS);
  const days = knownZones.get(tzStr)?.days;
  const known = days?.get(day);
  if (!known) return formatAndRemember(d, tzStr);

  // The offset is known at another instant on this day. Compare with the day on the other side
  const otherDay = known.ms <= ms ? day + 1 : day - 1;
  let other = days?.get(otherDay)?.offset;
  if (other === undefined) {
    const start = new Date(otherDay * DAY_MS);
    other = timePointToMs(formatAndRemember(start, tzStr)) - start.getTime();
  }
  // The offset changes around this time
  if (other !== known.offset) return formatInTZ(d, tzStr);

  const local = new Date(ms + known.offset);
  return createTimePoint(
    local.getUTCFullYear(),
    local.getUTCMonth() + 1,
    local.getUTCDate(),
    local.getUTCHours(),
    local.getUTCMinutes(),
    local.getUTCSeconds(),
    tzStr,
  );
}

/**
 * Converts a date object with formatInTZ, and keeps the UTC offset for its day
 */
function formatAndRemember(d: Date, tzStr: string): TimePoint {
  const tp = formatInTZ(d, tzStr);
  const days = knownZones.get(tzStr)!.days;
  if (days.size >= MAX_KNOWN_DAYS) days.clear();
  // A TimePoint holds whole seconds
  const ms = Math.floor(d.getTime() / 1000) * 1000;
  days.set(Math.floor(ms / DAY_MS), { ms, offset: timePointToMs(tp) - ms });
  return tp;
}

/**
 * Keeps a timezone under the name given. Throws if Intl does not know it
 */
function addZone(tzStr: string): KnownZone {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: tzStr,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
    hour12: false,
  });
  if (knownZones.size >= MAX_ZONE_NAMES) knownZones.clear();
  const name = formatter.resolvedOptions().timeZone;
  const zone = knownZones.get(name) ?? { formatter, days: new Map() };
  knownZones.set(name, zone).set(tzStr, zone);
  return zone;
}

/**
 * Converts a date object to a TimePoint in the specified timezone with Intl.DateTimeFormat
 */
function formatInTZ(d: Date, tzStr: string): TimePoint {
  // Use Intl.DateTimeFormat.formatToParts to extract date components in the target timezone
  // This avoids DST-related bugs that occur when parsing date strings in the local timezone
  let parts: Intl.DateTimeFormatPart[];

  try {
    const zone = knownZones.get(tzStr) ?? addZone(tzStr);
    parts = zone.formatter.formatToParts(d);
  } catch (e) {
    const errorMessage = e instanceof Error ? e.message : String(e);
    throw new RangeError(
      `toTZ: Invalid timezone '${tzStr}' or date. ` +
        `Please provide a valid IANA timezone (e.g., 'America/New_York', 'Europe/Stockholm'). ` +
        `Original error: ${errorMessage}`,
    );
  }
  const dateComponents: Record<
    "year" | "month" | "day" | "hour" | "minute" | "second",
    number
  > = {
    year: 0,
    month: 0,
    day: 0,
    hour: 0,
    minute: 0,
    second: 0,
  };

  for (const part of parts) {
    if (
      part.type === "year" || part.type === "month" || part.type === "day" ||
      part.type === "hour" || part.type === "minute" || part.type === "second"
    ) {
      dateComponents[part.type] = parseInt(part.value, 10);
    }
  }

  // Validate that we got all required components
  if (
    isNaN(dateComponents.year) || isNaN(dateComponents.month) || isNaN(dateComponents.day) ||
    isNaN(dateComponents.hour) || isNaN(dateComponents.minute) || isNaN(dateComponents.second)
  ) {
    throw new Error(
      `toTZ: Failed to parse all date components from timezone '${tzStr}'. ` +
        `This may indicate an invalid date or timezone configuration. ` +
        `Parsed components: ${JSON.stringify(dateComponents)}`,
    );
  }

  // Intl gives a year before year 1 as a year BC without a sign, where 1 BC is year 0. A timezone
  // is less than a day from UTC, so within a day of the start of year 1 the month tells the era.
  const sinceYearOne = d.getTime() - YEAR_ONE_MS;
  if (sinceYearOne < -DAY_MS || (sinceYearOne < DAY_MS && dateComponents.month === 12)) {
    dateComponents.year = 1 - dateComponents.year;
  }

  // Node.js may return hour 24 for midnight (24:00 = 00:00 of same day in this context)
  // Normalize to hour 0 to match expected behavior
  if (dateComponents.hour === 24) {
    dateComponents.hour = 0;
  }

  return {
    y: dateComponents.year,
    m: dateComponents.month,
    d: dateComponents.day,
    h: dateComponents.hour,
    i: dateComponents.minute,
    s: dateComponents.second,
    tz: tzStr,
  };
}

/**
 * Creates a TimePoint object for use with fromTZ
 *
 * @param y - Year: 1970--
 * @param m - Month: 1-12
 * @param d - Day: 1-31
 * @param h - Hour: 0-23
 * @param i - Minute: 0-59
 * @param s - Second: 0-59
 * @param tz - Time zone in IANA database format 'Europe/Stockholm'
 * @returns TimePoint object
 */
export function createTimePoint(
  y: number,
  m: number,
  d: number,
  h: number,
  i: number,
  s: number,
  tz?: string,
): TimePoint {
  return { y, m, d, h, i, s, tz };
}
