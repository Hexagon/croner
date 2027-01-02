import { CronDate } from "./date.ts";
import type { CronFixedTimeRule, CronMode } from "./pattern.ts";
import type { Cron } from "./croner.ts";

type CatchCallbackFn = (e: unknown, job: Cron) => void;
type ProtectCallbackFn = (job: Cron) => void;

/**
 * Options for configuring cron jobs.
 *
 * @interface
 */
interface CronOptions<T = undefined> {
  /**
   * The name of the cron job. If provided, the job will be added to the
   * `scheduledJobs` array, allowing it to be accessed by name.
   */
  name?: string;

  /**
   * If true, the job will be paused initially.
   * @default false
   */
  paused?: boolean;

  /**
   * If true, the job will be stopped permanently.
   * @default false
   */
  kill?: boolean;

  /**
   * If true, errors thrown by the job function will be caught.
   * If a function is provided, it will be called with the error and the job instance.
   * @default false
   */
  catch?: boolean | CatchCallbackFn;

  /**
   * If true, the underlying timer will be unreferenced, allowing the Node.js
   * process to exit even if the job is still running.
   * @default false
   */
  unref?: boolean;

  /**
   * The maximum number of times the job will run. A non-negative integer, or Infinity for no
   * limit. Anything else throws.
   * @default Infinity
   */
  maxRuns?: number;

  /**
   * The minimum interval between job executions, in seconds. With `startAt`, it is counted from when
   * each run was due, so a run that starts late does not skip the next one. Otherwise it is counted
   * from when the last run started.
   * @default 0
   */
  interval?: number;

  /**
   * If true, prevents the job from running if the previous execution is still in progress.
   * If a function is provided, it will be called if the job is blocked.
   * @default false
   */
  protect?: boolean | ProtectCallbackFn;

  /**
   * The date and time at which the job should start running. Inclusive, a run exactly at startAt
   * is included. Strings are read in the timezone or UTC offset of the job.
   */
  startAt?: string | Date | CronDate<T>;

  /**
   * The date and time at which the job should stop running. Exclusive, a run exactly at stopAt
   * is not included. Strings are read in the timezone or UTC offset of the job.
   */
  stopAt?: string | Date | CronDate<T>;

  /**
   * The timezone for the cron job.
   */
  timezone?: string;

  /**
   * The UTC offset for the cron job, in minutes.
   */
  utcOffset?: number;

  /**
   * If true, uses AND logic when combining day-of-month and day-of-week.
   * If false, uses OR logic for combining day-of-month and day-of-week (legacy behavior).
   * @default false
   */
  domAndDow?: boolean;

  /**
   * Offset the scheduled date by a number of days.
   * Positive values shift the date forward, negative values shift it backward.
   * For example, dayOffset: -1 schedules the job one day before the pattern match.
   * The job runs at the same wall clock time, dayOffset calendar days from the match, and the
   * DST rules apply on the day it runs. match() still tests the pattern itself.
   * nextRun(), nextRuns(), previousRuns(), msToNext(), enumerate(), startAt and stopAt all
   * refer to the shifted run time.
   * @default 0
   */
  dayOffset?: number;

  /**
   * @deprecated Use domAndDow instead. This option will be removed in a future version.
   * If true, enables legacy mode (OR logic) for compatibility with older cron implementations.
   * @default true
   */
  legacyMode?: boolean;

  /**
   * Specifies the cron pattern mode to use for parsing and execution.
   *
   * - "auto": Automatically detect pattern format (default behavior)
   * - "5-part": Traditional 5-field cron (minute-level precision, seconds forced to 0, years wildcarded)
   * - "6-part": Extended 6-field cron (second-level precision, years wildcarded)
   * - "7-part": Full 7-field cron (second-level and year-specific precision)
   * - "5-or-6-parts": Accept 5 or 6 field patterns (years wildcarded)
   * - "6-or-7-parts": Accept 6 or 7 field patterns (no additional constraints)
   *
   * @default "auto"
   */
  mode?: CronMode;

  /**
   * An optional context object that will be passed to the job function.
   */
  context?: T;

  /**
   * If true, enables alternative weekday numbering (Quartz mode).
   * In standard mode (false): Sunday=0, Monday=1, ..., Saturday=6
   * In Quartz mode (true): Sunday=1, Monday=2, ..., Saturday=7
   * @default false
   */
  alternativeWeekdays?: boolean;

  /**
   * If true, allows non-standard stepping formats for backward compatibility.
   * When false (default), only wildcard (*\/step) or range (min-max\/step) formats are allowed.
   * When true, allows numeric prefix formats like /10, 5/5, 30/30.
   * @default false
   */
  sloppyRanges?: boolean;

  /**
   * Which jobs count as fixed-time jobs, for DST handling. A fixed-time job in a DST gap runs
   * at the first valid time after the gap, and runs once when a time occurs twice. Other jobs
   * are interval jobs, which skip times in a gap and run on both occurrences of a repeated time.
   * - "single-value" (default): seconds, minutes and hours each have a single value, without
   *   wildcard or step (e.g. `30 2 * * *`). The same rule as croner-rust.
   * - "no-wildcard": seconds, minutes and hours have no wildcard (`*` or `?`) and no step, so a
   *   list or range is fixed-time too (e.g. `30 2,14 * * *` or `30 2-3 * * *`). Close to Vixie
   *   cron, which classifies a job as wild only when its minute or hour field starts with `*`.
   * @default "single-value"
   */
  fixedTimeRule?: CronFixedTimeRule;

  /**
   * If true, date-based jobs scheduled in the past will fire immediately.
   * If false, only jobs scheduled within the past second will fire immediately (to handle timing edge cases).
   * Jobs scheduled more than 1 second in the past will be rejected unless this is true.
   * @default false
   */
  allowPast?: boolean;
}

/**
 * Processes and validates cron options.
 *
 * @param options The cron options to handle.
 * @returns The processed and validated cron options.
 * @throws {Error} If any of the options are invalid.
 */
function CronOptionsHandler<T = undefined>(options?: CronOptions<T>): CronOptions<T> {
  // Work on a copy, so that the object passed in is not changed, and can be frozen or reused
  options = { ...options };
  delete options.name;

  // Handle backward compatibility: legacyMode is deprecated in favor of domAndDow
  // domAndDow: true = AND logic, false = OR logic (legacy behavior)
  // legacyMode is the inverse
  if (options.domAndDow === void 0) {
    options.domAndDow = options.legacyMode !== void 0 ? !options.legacyMode : false;
  }
  options.legacyMode = !options.domAndDow;

  // Apply simple defaults using a helper for readability
  const d = <T>(v: T | undefined, fallback: T): T => v === void 0 ? fallback : v;
  options.paused = d(options.paused, false);
  options.maxRuns = d(options.maxRuns, Infinity);
  options.catch = d(options.catch, false);
  options.unref = d(options.unref, false);
  options.mode = d(options.mode, "auto");
  options.alternativeWeekdays = d(options.alternativeWeekdays, false);
  options.sloppyRanges = d(options.sloppyRanges, false);
  options.fixedTimeRule = d(options.fixedTimeRule, "single-value");
  options.allowPast = d(options.allowPast, false);

  // A numeric string is accepted, as for interval, utcOffset and dayOffset. It is not read with
  // parseInt, which would make 1.5 one run, 1e21 one run and "5abc" five runs
  const rawMaxRuns: unknown = options.maxRuns;
  if (typeof rawMaxRuns === "string") {
    options.maxRuns = rawMaxRuns.trim() === "" ? NaN : Number(rawMaxRuns);
  }

  options.interval = options.interval === void 0 ? 0 : parseInt(options.interval.toString(), 10);
  options.utcOffset = options.utcOffset === void 0
    ? void 0
    : parseInt(options.utcOffset.toString(), 10);
  options.dayOffset = options.dayOffset === void 0 ? 0 : parseInt(options.dayOffset.toString(), 10);

  // Validate mode option
  if (
    !["auto", "5-part", "6-part", "7-part", "5-or-6-parts", "6-or-7-parts"].includes(options.mode)
  ) {
    throw new Error(
      "CronOptions: mode must be one of 'auto', '5-part', '6-part', '7-part', '5-or-6-parts', or '6-or-7-parts'.",
    );
  }

  // Validate fixedTimeRule option
  if (!["single-value", "no-wildcard"].includes(options.fixedTimeRule)) {
    throw new Error("CronOptions: fixedTimeRule must be one of 'single-value' or 'no-wildcard'.");
  }

  // An empty timezone is the same as no timezone
  if (options.timezone === "") {
    options.timezone = void 0;
  }

  // Read startAt and stopAt in the timezone (or UTC offset) of the job
  const tz = options.timezone ?? options.utcOffset;
  if (options.startAt) {
    options.startAt = toWholeSecond(new CronDate(options.startAt, tz));
  }
  if (options.stopAt) {
    options.stopAt = toWholeSecond(new CronDate(options.stopAt, tz));
  }

  if (isNaN(options.interval)) {
    throw new Error("CronOptions: Supplied value for interval is not a number");
  } else if (options.interval < 0) {
    throw new Error("CronOptions: Supplied value for interval can not be negative");
  }

  if (
    options.maxRuns !== Infinity &&
    (!Number.isInteger(options.maxRuns) || (options.maxRuns as number) < 0)
  ) {
    throw new Error("CronOptions: maxRuns must be a non-negative integer or Infinity.");
  }

  if (options.utcOffset !== void 0) {
    if (isNaN(options.utcOffset)) {
      throw new Error(
        "CronOptions: Invalid value passed for utcOffset, should be number representing minutes offset from UTC.",
      );
    } else if (options.utcOffset < -870 || options.utcOffset > 870) {
      throw new Error("CronOptions: utcOffset out of bounds.");
    }

    if (options.timezone) {
      throw new Error("CronOptions: Combining 'utcOffset' with 'timezone' is not allowed.");
    }
  }

  if (options.unref !== true && options.unref !== false) {
    throw new Error("CronOptions: Unref should be either true, false or undefined(false).");
  }

  if (isNaN(options.dayOffset)) {
    throw new Error(
      "CronOptions: Invalid value passed for dayOffset, should be a number representing days to offset.",
    );
  }

  return options;
}

/**
 * Runs are on whole seconds, so a time between two seconds counts as the next second
 */
function toWholeSecond<T>(date: CronDate<T>): CronDate<T> {
  if (!date.ms) return date;
  date.ms = 0;
  return new CronDate<T>(new Date(date.getTime() + 1000), date.tz);
}

export { type CatchCallbackFn, type CronOptions, CronOptionsHandler, type ProtectCallbackFn };
