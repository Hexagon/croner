// deno-lint-ignore-file ban-types
/* ------------------------------------------------------------------------------------

  Croner - MIT License - Hexagon <github.com/Hexagon>

  Pure JavaScript Isomorphic cron parser and scheduler without dependencies.

  ------------------------------------------------------------------------------------

  License:

	Copyright (c) 2015-2026 Hexagon <github.com/Hexagon>

	Permission is hereby granted, free of charge, to any person obtaining a copy
	of this software and associated documentation files (the "Software"), to deal
	in the Software without restriction, including without limitation the rights
	to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
	copies of the Software, and to permit persons to whom the Software is
	furnished to do so, subject to the following conditions:
	The above copyright notice and this permission notice shall be included in
	all copies or substantial portions of the Software.
	THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
	IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
	FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.  IN NO EVENT SHALL THE
	AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
	LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
	OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
	THE SOFTWARE.

  ------------------------------------------------------------------------------------  */
import { CronDate } from "./date.ts";
import {
  ANY_OCCURRENCE,
  type CronField,
  type CronFixedTimeRule,
  type CronMode,
  CronPattern,
} from "./pattern.ts";
import {
  type CatchCallbackFn,
  type CronOptions,
  CronOptionsHandler,
  type ProtectCallbackFn,
} from "./options.ts";
import { isFunction, unrefTimer } from "./utils.ts";
import { utcTime } from "./helpers/calendar.ts";
import { type CronDescribeLanguage, describePattern, english, swedish } from "./describe.ts";
import {
  createTimePoint,
  findOffsetChange,
  foldOf,
  resolveLocal,
  toTZ,
  utcOffsetMs,
} from "./helpers/timezone.ts";

/**
 * Many JS engines stores the delay as a 32-bit signed integer internally.
 * This causes an integer overflow when using delays larger than 2147483647,
 * resulting in the timeout being executed immediately.
 *
 * All JS engines implements an immediate execution of delays larger that a 32-bit
 * int to keep the behaviour concistent.
 *
 * With this in mind, the absolute maximum value to use is
 *
 * const maxDelay = Math.pow(2, 32 - 1) - 1
 *
 * But due to a problem with certain javascript engines not behaving well when the
 * computer is suspended, we'll never wait more than 30 seconds between each trigger.
 */
const MS_PER_DAY: number = 24 * 60 * 60 * 1000;
const MS_PER_HOUR: number = 60 * 60 * 1000;
const maxDelay: number = 30 * 1000;

/**
 * An array containing all named cron jobs.
 */
// deno-lint-ignore no-explicit-any
const scheduledJobs: Cron<any>[] = [];

/**
 * Encapsulate all internal states in the Cron instance.
 * Duplicate all options that can change to internal states, for example maxRuns and paused.
 */
type CronState<T = undefined> = {
  kill: boolean;
  /**
   * Number of runs that have started and not finished yet. Runs overlap when protect is off,
   * or when trigger() is called during a run.
   */
  running: number;
  /**
   * Start time of previous trigger, updated after each trigger
   *
   * Stored to use as the actual previous run, even while a new trigger
   * is started. Used by the public funtion `.previousRun()`
   */
  previousRun: CronDate<T> | undefined;
  /**
   * Number of runs that have started, and the number of the run previousRun is from. Runs can
   * overlap and finish in another order than they started, and the start times do not tell the
   * order when the clock is set back.
   */
  startedRuns: number;
  previousRunNumber: number;
  /**
   * Start time of current trigger, this is updated just before triggering
   *
   * This is used internally as "previous run", as we mostly want to know
   * when the previous run _started_
   */
  currentRun: CronDate<T> | undefined;
  once: CronDate<T> | undefined;
  //@ts-ignore Cross Runtime
  currentTimeout: NodeJS.Timeout | number | undefined;
  maxRuns: number | undefined;
  paused: boolean | undefined;
  pattern: CronPattern;
};

/**
 * Callback function type
 *
 * @param self - Reference to the Cron instance that triggered the callback
 * @param context - Optional context value passed through options.context
 *
 * @returns void or Promise<void> for async callbacks
 */
export type CronCallback<T = undefined> = (
  self: InstanceType<typeof Cron<T>>,
  context: T,
) => void | Promise<void>;

/**
 * Result of Cron.validate(). When the error is about one field of the pattern, `field` names it
 * and `value` is that field as written.
 */
type CronValidation =
  | { valid: true }
  | { valid: false; message: string; field?: CronField; value?: string };

/**
 * Cron entrypoint
 *
 * @constructor
 * @param pattern - Input pattern, input date, or input ISO 8601 time string
 * @param [fnOrOptions1] - Options or function to be run each iteration of pattern
 * @param [fnOrOptions2] - Options or function to be run each iteration of pattern
 */
class Cron<T = undefined> {
  name: string | undefined;
  options: CronOptions<T>;
  private _states: CronState<T>;
  private fn?: CronCallback<T>;
  /**
   * How far startAt was moved forward to a whole second, in milliseconds. A one-off date is an
   * exact instant, so it is compared with startAt as given.
   */
  private _startAtRoundingMs = 0;
  /**
   * How far stopAt was moved forward to a whole second, in milliseconds, see _startAtRoundingMs
   */
  private _stopAtRoundingMs = 0;
  /**
   * The last run, if it was started by trigger(). See _nextTarget.
   */
  private _manualRun: CronDate<T> | undefined;
  /**
   * The last timer skip, interval reset and lookback result for the current run.
   */
  private _passedRun: {
    last: CronDate<T>;
    skipped?: CronDate<T>;
    reset?: CronDate<T>;
    run?: CronDate<T>;
  } | undefined;
  /**
   * The last run before now that _calculatePreviousRun found for startAt and interval
   */
  private _lastIntervalRun: { startAtMs: number; run: CronDate<T> } | undefined;
  /**
   * The same for a start date given to nextRun() and the other methods
   */
  private _lastIntervalRunFromDate: { startAtMs: number; run: CronDate<T> } | undefined;
  /**
   * Internal helper to get the timezone or UTC offset for date operations.
   * Reduces duplication of `this.options.timezone || this.options.utcOffset` throughout the codebase.
   *
   * @returns The timezone string or UTC offset number
   * @private
   */
  private getTz(): string | number | undefined {
    return this.options.timezone ?? this.options.utcOffset;
  }

  /**
   * The startAt and stopAt options, which CronOptionsHandler has made CronDates
   */
  private get _startAt(): CronDate<T> | undefined {
    return this.options.startAt as CronDate<T> | undefined;
  }
  private get _stopAt(): CronDate<T> | undefined {
    return this.options.stopAt as CronDate<T> | undefined;
  }

  /**
   * Find the next time the job runs, after a reference (default: now). The reference, startAt
   * and stopAt are all compared with the actual run time, dayOffset included.
   */
  private _nextTarget(
    reference: CronDate<T> | Date | string | null | undefined,
    now: Date,
    fromStartDate = false,
  ): Date | null {
    let next = this._next(reference, now, undefined, fromStartDate);
    // Without a reference, a run on the startAt grid that is too close to a manual run is skipped.
    // A scheduled run counts from when it was due, so starting late does not skip the next one
    const lastRun = this._manualRun;
    if (
      next && !reference && this._startAt && this.options.interval && lastRun &&
      lastRun.getTime() <= now.getTime()
    ) {
      const earliest = this._next(lastRun, now);
      if (!earliest || next.getTime() < earliest.getTime()) {
        next = earliest && this._next(next, now);
      }
    }
    return next ? next.getDate(false) : null;
  }

  /**
   * Find the previous time the job ran, before a reference (default: now). See _nextTarget.
   */
  private _previousTarget(
    reference: CronDate<T> | Date | string | null | undefined,
    now: Date,
  ): Date | null {
    // Pass the exact instant, so that a run earlier in the same second as the reference counts
    const previous = this._previous(new Date(this._toMs(reference ?? now)), {
      startAt: this._startAt,
      stopAt: this._stopAt,
    });
    return previous ? previous.getDate(false) : null;
  }

  /**
   * The wall clock time the pattern is matched against, for an instant the job could run at:
   * the wall clock time of the instant, moved back dayOffset calendar days.
   */
  private _patternDate(ms: number): CronDate<T> {
    return shiftDays(new CronDate<T>(new Date(ms), this.getTz()), -(this.options.dayOffset ?? 0));
  }

  /**
   * When a one-off job runs: the date it was created with, moved dayOffset calendar days at the
   * same wall clock time. If that time doesn't exist (spring forward) it runs at the end of the
   * gap, and if it occurs twice (fall back) at the first occurrence.
   */
  private _onceRun(): CronDate<T> | undefined {
    const once = this._states.once;
    const days = this.options.dayOffset ?? 0;
    if (!once || !days) return once;
    const run = shiftDays(once, days);
    const tz = run.tz;
    if (typeof tz === "number") return new CronDate<T>(run.getDate(), tz);
    const resolved = resolveLocal(
      createTimePoint(run.year, run.month + 1, run.day, run.hour, run.minute, run.second, tz),
    );
    const runAt = resolved.kind === "single"
      ? resolved.date
      : resolved.kind === "ambiguous"
      ? resolved.earlier
      : new Date(findOffsetChange(resolved.before.getTime(), resolved.after.getTime(), tz));
    return new CronDate<T>(new Date(runAt.getTime() + run.ms), tz);
  }

  /**
   * Whether a one-off run is before startAt. A one-off date is an exact instant, so it is
   * compared with startAt as given, see _startAtRoundingMs.
   */
  private _isBeforeStartAt(onceMs: number, startAt: CronDate<T> | undefined): boolean {
    return !!startAt && onceMs < startAt.getTime() - this._startAtRoundingMs;
  }

  /**
   * Whether a one-off run is at or after stopAt, which is exclusive. Compared with stopAt as
   * given, see _isBeforeStartAt.
   */
  private _isAtOrAfterStopAt(onceMs: number, stopAt: CronDate<T> | undefined): boolean {
    return !!stopAt && onceMs >= stopAt.getTime() - this._stopAtRoundingMs;
  }

  /**
   * Check a pattern without creating a job. The pattern string and options are read as `new Cron()`
   * reads them, so a string with a `:` is an ISO 8601 date. The timezone is checked too, which
   * `new Cron()` only does at the first run. Never throws, and leaves `scheduledJobs` as it is.
   *
   * @param pattern - Cron pattern, ISO 8601 date string or Date, as for `new Cron()`
   * @param [options] - Options, as for `new Cron()`. The name is not checked.
   * @returns `{ valid: true }`, or `{ valid: false, message }` with the message `new Cron()` throws.
   * When the error is about one field of the pattern, `field` names it and `value` is that field
   * as written.
   */
  static validate(pattern: string | Date, options?: CronOptions<unknown>): CronValidation {
    try {
      if (options !== void 0 && typeof options !== "object" && !isFunction(options)) {
        throw new Error(
          "Cron: Invalid argument passed for optionsIn. Should be one of function, or object (options).",
        );
      }
      const handled = CronOptionsHandler(options);
      if (isDatePattern(pattern)) {
        new CronDate(pattern, handled.timezone ?? handled.utcOffset);
      } else {
        new CronPattern(pattern as string, handled.timezone, handled);
      }
      if (handled.timezone) new CronDate(new Date(), handled.timezone);
      return { valid: true };
    } catch (error) {
      const { message: errorMessage, field, value } = (error ?? {}) as Partial<Error> & {
        field?: CronField;
        value?: string;
      };
      const message = typeof errorMessage === "string" ? errorMessage : String(error);
      return field === undefined
        ? { valid: false, message }
        : { valid: false, message, field, value };
    }
  }

  constructor(
    pattern: string | Date,
    fnOrOptions1?: CronOptions<T> | CronCallback<T>,
    fnOrOptions2?: CronOptions<T> | CronCallback<T>,
  ) {
    // Make options and func optional and interchangable
    let options: CronOptions<T> | undefined;
    let func: CronCallback<T> | undefined;

    if (isFunction(fnOrOptions1)) {
      func = fnOrOptions1 as CronCallback<T>;
    } else if (typeof fnOrOptions1 === "object") {
      options = fnOrOptions1 as CronOptions<T>;
    } else if (fnOrOptions1 !== void 0) {
      throw new Error(
        "Cron: Invalid argument passed for optionsIn. Should be one of function, or object (options).",
      );
    }

    if (isFunction(fnOrOptions2)) {
      func = fnOrOptions2 as CronCallback<T>;
    } else if (typeof fnOrOptions2 === "object") {
      options = fnOrOptions2 as CronOptions<T>;
    } else if (fnOrOptions2 !== void 0) {
      throw new Error(
        "Cron: Invalid argument passed for funcIn. Should be one of function, or object (options).",
      );
    }

    this.name = options?.name;
    const startAtIn = options?.startAt;
    const stopAtIn = options?.stopAt;
    this.options = CronOptionsHandler<T>(options);
    if (startAtIn && this._startAt) {
      this._startAtRoundingMs = this._startAt.getTime() - this._toMs(startAtIn);
    }
    if (stopAtIn && this._stopAt) {
      this._stopAtRoundingMs = this._stopAt.getTime() - this._toMs(stopAtIn);
    }

    // Check if we got a date, or a pattern supplied as first argument
    // Then set either this._states.once or this._states.pattern
    const isDate = isDatePattern(pattern);

    this._states = {
      kill: false,
      running: 0,
      previousRun: void 0,
      startedRuns: 0,
      previousRunNumber: 0,
      currentRun: void 0,
      once: void 0,
      currentTimeout: void 0,
      maxRuns: options ? this.options.maxRuns : void 0,
      paused: this.options.paused,
      // A one-off job gets a placeholder pattern, in "auto" mode to avoid validation issues
      pattern: isDate
        ? new CronPattern("* * * * *", undefined, { mode: "auto" })
        : new CronPattern(pattern as string, this.options.timezone, this.options),
    };

    if (isDate) {
      this._states.once = new CronDate<T>(pattern, this.getTz());
    }

    // Only store the job in scheduledJobs if a name is specified in the options.
    if (this.name) {
      const existing = scheduledJobs.find((j) => j.name === this.name);
      if (existing) {
        throw new Error(
          "Cron: Tried to initialize new named job '" + this.name + "', but name already taken.",
        );
      } else {
        scheduledJobs.push(this as Cron<unknown>);
      }
    }

    // Allow shorthand scheduling
    if (func !== void 0) {
      this.fn = func;
      try {
        this.schedule();
      } catch (error) {
        // The caller never receives the job, so release its name and any timer here.
        this.stop();
        throw error;
      }
    }

    return this;
  }

  /**
   * Find next runtime, based on supplied date. Strips milliseconds.
   *
   * @param prev - Optional. Date to start from. Can be a CronDate, Date object, or a string representing a date.
   * @returns The next run time as a Date object, or null if there is no next run.
   */
  public nextRun(prev?: CronDate<T> | Date | string | null): Date | null {
    return this._nextTarget(prev, new Date(), !!prev);
  }

  /**
   * Find next n runs, based on supplied date. Strips milliseconds.
   *
   * @param n - Number of runs to enumerate
   * @param previous - Date to start from
   * @returns - Next n run times
   */
  public nextRuns(n: number, previous?: Date | string): Date[] {
    if (this._states.maxRuns !== undefined && n > this._states.maxRuns) {
      n = this._states.maxRuns;
    }
    // Without a date, start from now like nextRun(), which counts the interval from the last run
    return this._enumerateRuns(n, previous || undefined, "next", !!previous);
  }

  /**
   * Find previous n runs before the supplied date. A run earlier in the same second as the
   * reference is included. With `interval`, the runs are counted from `startAt`, or without it at
   * least `interval` seconds back from the supplied date.
   *
   * @param n - Number of runs to enumerate
   * @param reference - Date to start from (defaults to now)
   * @returns - Previous n run times in reverse chronological order (most recent first)
   */
  public previousRuns(n: number, reference?: Date | string): Date[] {
    if (this._startAt && this.options.interval && !this._states.once) {
      return this._previousIntervalRuns(n, this._toMs(reference || new Date()), this._startAt);
    }
    return this._enumerateRuns(n, reference || undefined, "previous");
  }

  /**
   * Create a stateful iterator for sequential date traversal of this schedule.
   *
   * Returns a {@link CronIterator} that implements both the ECMAScript Iterator and
   * Iterable protocols, enabling `for...of` loops and destructuring assignment.
   *
   * The iterator yields runs strictly after the given start date. A run exactly at the start date
   * is not included, unlike the inclusive `startAt` option.
   *
   * @param startAt - Optional. The date to start iterating from (exclusive). Defaults to now.
   * @returns A new CronIterator instance
   */
  public enumerate(startAt?: Date | string | null): CronIterator<T> {
    return new CronIterator<T>(this, startAt);
  }

  /**
   * Internal helper to enumerate runs in either direction.
   *
   * @param n - Number of runs to enumerate
   * @param startDate - Date to start from
   * @param direction - Direction to enumerate ("next" or "previous")
   * @returns Array of run times
   * @private
   */
  private _enumerateRuns(
    n: number,
    startDate: CronDate<T> | Date | string | undefined | null,
    direction: "next" | "previous",
    fromStartDate = false,
  ): Date[] {
    const enumeration: Date[] = [];
    const now = new Date();
    let current: CronDate<T> | Date | string | undefined | null = startDate;
    while (n-- > 0) {
      const run = direction === "next"
        ? this._nextTarget(current, now, fromStartDate)
        : this._previousTarget(current, now);
      if (!run) break;
      enumeration.push(run);
      current = run;
      // Only the supplied start date is a start date, the runs after it are previous runs
      fromStartDate = false;
    }
    return enumeration;
  }

  /**
   * Check if a given date matches the cron pattern
   *
   * @param date - Date to check. Can be a Date object or a string representing a date.
   * @returns true if the date matches the pattern, false otherwise
   */
  public match(date: Date | string): boolean {
    // Strip milliseconds (Croner operates on second precision)
    const cronDate = new CronDate<T>(date, this.getTz());
    cronDate.ms = 0;

    // A one-off job (created with a specific date/time) matches its date only
    if (this._states.once) {
      const onceDate = new CronDate<T>(this._states.once);
      onceDate.ms = 0;
      return cronDate.getTime() === onceDate.getTime();
    }

    return cronDate.match(this._states.pattern, this.options);
  }

  /**
   * Return the original pattern, if there was one.
   * Returns undefined when the job was created with a Date or ISO 8601 string instead of a cron pattern.
   *
   * @returns Original cron pattern, or undefined for date-based jobs
   */
  public getPattern(): string | undefined {
    // A one-off job (created with a date) has no pattern
    return this._states.once ? void 0 : this._states.pattern.pattern;
  }

  /**
   * Describe the pattern in words, such as "At 12:00, on Monday, Tuesday, Wednesday, Thursday,
   * and Friday." for "0 12 * * MON-FRI".
   * Returns undefined when the job was created with a Date or ISO 8601 string instead of a cron pattern.
   *
   * @param language - Phrases to use, `english` (default), `swedish` or your own
   * @returns Description of the pattern, or undefined for date-based jobs
   */
  public describe(language: CronDescribeLanguage = english): string | undefined {
    if (this._states.once) return void 0;
    return describePattern(this._states.pattern, !!this.options.domAndDow, language);
  }

  /**
   * Return the original run-once date, if there was one
   *
   * @returns Original run-once date, or null if not a run-once job
   */
  public getOnce(): Date | null {
    return this._states.once ? this._states.once.getDate() : null;
  }

  /**
   * Indicates whether or not the cron job is scheduled and running, e.g. awaiting next trigger
   *
   * @returns Running or not
   */
  public isRunning(): boolean {
    if (this._states.paused || this._states.kill || this.fn === void 0) return false;

    // A pending timer can still fire after its target is no longer in the future.
    if (this._states.currentTimeout !== undefined) return true;

    const reference = this._states.once ? this._states.currentRun : undefined;
    return this._nextTarget(reference, new Date()) !== null;
  }

  /**
   * Indicates whether or not the cron job is permanently stopped
   *
   * @returns Running or not
   */
  public isStopped(): boolean {
    return this._states.kill;
  }

  /**
   * Indicates whether or not the cron job is currently working
   *
   * @returns Running or not
   */
  public isBusy(): boolean {
    return this._states.running > 0;
  }

  /**
   * Return current/previous run start time
   *
   * @returns Current (if running) or previous run time
   */
  public currentRun(): Date | null {
    return this._states.currentRun ? this._states.currentRun.getDate() : null;
  }

  /**
   * Return previous run start time
   *
   * @returns Previous run time
   */
  public previousRun(): Date | null {
    return this._states.previousRun ? this._states.previousRun.getDate() : null;
  }

  /**
   * Returns number of milliseconds to next run
   *
   * @param prev Starting date, defaults to now - minimum interval
   */
  public msToNext(prev?: CronDate<T> | Date | string): number | null {
    const now = new Date();
    const next = this._nextTarget(prev, now, !!prev);
    return next ? next.getTime() - this._toMs(prev ?? now) : null;
  }

  /**
   * Clear any pending timer without changing job state
   */
  private _clearTimeout(): void {
    if (this._states.currentTimeout !== undefined) {
      clearTimeout(this._states.currentTimeout as number);
      this._states.currentTimeout = undefined;
    }
  }

  /**
   * Stop execution
   *
   * Running this will forcefully stop the job, and prevent furter exection. `.resume()` will not work after stopping.
   * It will also be removed from the scheduledJobs array if it were named.
   */
  public stop(): void {
    // If there is a job in progress, it will finish gracefully ...

    // Flag as killed
    this._states.kill = true;

    // Stop any waiting timer
    this._clearTimeout();

    // Remove job from the scheduledJobs array to free up the name, and allow the job to be
    // garbage collected
    const jobIndex = scheduledJobs.indexOf(this as Cron<unknown>);
    if (jobIndex >= 0) {
      scheduledJobs.splice(jobIndex, 1);
    }
  }

  /**
   * Pause execution
   *
   * @returns Wether pause was successful
   */
  public pause(): boolean {
    this._states.paused = true;

    return !this._states.kill;
  }

  /**
   * Resume execution
   *
   * @returns Wether resume was successful
   */
  public resume(): boolean {
    this._states.paused = false;

    return !this._states.kill;
  }

  /**
   * Schedule a new job
   *
   * @param func - Function to be run each iteration of pattern
   */
  public schedule(func?: CronCallback<T>): Cron<T> {
    return this._schedule(func);
  }

  private _schedule(func?: CronCallback<T>, now?: Date): Cron<T> {
    // If a function is already scheduled, bail out
    if (func && this.fn) {
      throw new Error(
        "Cron: It is not allowed to schedule two functions using the same Croner instance.",
      );

      // Update function if passed
    } else if (func) {
      this.fn = func;
    }

    // Cancel any existing timer before arming a new one
    this._clearTimeout();

    // The job runs when nextRun() says. That does not depend on when it is asked: a wakeup before
    // the run, as when the wait is capped at maxDelay, gives the same run again.
    const currentTime = now ?? new Date();
    const next = this._nextTarget(undefined, currentTime);

    // Bail out early if there is no next run
    if (next === null || isNaN(next.getTime())) {
      if (this.fn !== undefined) {
        this.stop();
      }
      return this;
    }

    let waitMs = next.getTime() - currentTime.getTime();
    // setTimeout cant handle more than Math.pow(2, 32 - 1) - 1 ms
    if (waitMs > maxDelay) {
      waitMs = maxDelay;
    }

    // Clamp negative delays to 0 - some runtimes (e.g. Deno) treat large negative values
    // as large positive delays due to 32-bit integer overflow, causing jobs with allowPast:true
    // and a far-past date to never fire. Use a backoff when paused, or while protect blocks a
    // one-off job, to avoid a tight loop.
    // A one-off run that is due now stays due, so a wait of 0 would check again at once too
    const isBlocked = this._states.running > 0 && this.options.protect;
    const backoff = this._states.paused || isBlocked;
    if (waitMs < 0 || (waitMs === 0 && backoff)) {
      waitMs = backoff ? 1000 : 0;
    }

    // Start the timer loop
    // _checkTrigger will either call _trigger (if it's time, croner isn't paused and whatever),
    // or recurse back to this function to wait for next trigger
    this._states.currentTimeout = setTimeout(() => this._checkTrigger(next), waitMs);

    // If unref option is set - unref the current timeout, which allows the process to exit even if there is a pending schedule
    if (this._states.currentTimeout && this.options.unref) {
      unrefTimer(this._states.currentTimeout);
    }

    return this;
  }

  /**
   * Internal function to trigger a run, used by both scheduled and manual trigger
   */
  private async _trigger(initiationDate: Date) {
    this._states.running++;
    const runNumber = ++this._states.startedRuns;

    this._states.currentRun = new CronDate<T>(
      initiationDate,
      this.getTz(),
    );

    // Without the catch option, an error from the function is thrown to the caller. The option
    // is read before the call, and the catch callback after the error.
    const catchErrors = this.options.catch;
    try {
      if (this.fn !== undefined) {
        await this.fn(this, this.options.context as T);
      }
    } catch (e) {
      if (!catchErrors) throw e;
      if (isFunction(this.options.catch)) {
        try {
          Promise.resolve((this.options.catch as Function)(e, this)).catch(() => {
            // Ignore asynchronous callback errors without waiting for the callback to finish.
          });
        } catch (_catchError) {
          // Silently ignore errors thrown by the catch callback so they do not disrupt the job execution flow or leave the blocking state stuck (including when protect is enabled).
        }
      }
    } finally {
      // A run that started later and has already finished stays the previous run
      if (runNumber > this._states.previousRunNumber) {
        this._states.previousRunNumber = runNumber;
        this._states.previousRun = new CronDate<T>(
          initiationDate,
          this.getTz(),
        );
      }

      this._states.running--;
    }
  }

  /**
   * Trigger a run manually
   */
  public async trigger() {
    const now = new Date();
    this._manualRun = new CronDate<T>(now, this.getTz());
    const run = this._trigger(now);
    // The interval counts from this run too, so move a waiting run that would come too early
    if (this.options.interval && this._states.currentTimeout !== undefined) this._schedule();
    await run;
  }

  /**
   * Returns number of runs left, undefined = unlimited
   */
  public runsLeft(): number | undefined {
    return this._states.maxRuns;
  }

  /**
   * Called when it's time to trigger.
   * Checks if all conditions are currently met,
   * then instantly triggers the scheduled function.
   */
  private _checkTrigger(target: Date) {
    this._states.currentTimeout = undefined;
    if (this._states.kill) {
      return;
    }

    const now = new Date(),
      isDue = now.getTime() >= target.getTime(),
      shouldRun = isDue && !this._states.paused,
      isBlocked = this._states.running > 0 && this.options.protect;

    if (shouldRun && !isBlocked) {
      if (this._states.maxRuns !== undefined) {
        this._states.maxRuns--;
      }

      // We do not await this
      this._manualRun = undefined;
      this._trigger(now);
    } else if (isDue) {
      // Count the skipped target itself. A late previous start can place this target just
      // outside the lookback even though the timer has already reached it.
      const last = this._states.currentRun;
      if (
        this.options.interval && !this._startAt && !this._states.once && last &&
        target.getTime() > last.getTime()
      ) {
        // Invalidate the lookback result, but a late timer skip must not erase an interval reset.
        const reset = this._passedRun?.last === last ? this._passedRun.reset : undefined;
        this._passedRun = { last, skipped: new CronDate<T>(target, this.getTz()), reset };
      }
      // If this trigger were blocked, and protect is a function, trigger protect (without awaiting it, even if it's an synchronous function)
      if (shouldRun && isBlocked && isFunction(this.options.protect)) {
        setTimeout(() => (this.options.protect as Function)(this), 0);
      }
    }

    // Always reschedule
    this._schedule(undefined, shouldRun ? undefined : now);
  }

  /**
   * Internal version of next. Cron needs millseconds internally, hence _next.
   */
  private _next(
    previousRun?: CronDate<T> | Date | string | null,
    now?: Date,
    bounds?: { startAt?: CronDate<T>; stopAt?: CronDate<T> },
    fromStartDate = false,
  ) {
    // A stopped job, or one that has used up maxRuns, has no next run. Return before any lookback
    if (this._states.kill || this._states.maxRuns !== undefined && this._states.maxRuns <= 0) {
      return null;
    }
    const startAt = bounds ? bounds.startAt : this._startAt;
    const stopAt = bounds ? bounds.stopAt : this._stopAt;
    const isEnumerating = !!previousRun;
    let hasPreviousRun = !!(previousRun || this._states.currentRun);

    // For a recurring job with startAt and interval, find the last scheduled run.
    // A one-off job checks allowPast against the current time.
    if (!previousRun && startAt && this.options.interval && !this._states.once) {
      previousRun = this._calculatePreviousRun(startAt, now);
      // With startAt in the future there is none, and the first run is the first match from startAt
      // on, not delayed by the interval
      hasPreviousRun = !!previousRun;
    } else if (
      fromStartDate && previousRun && startAt && this.options.interval && !this._states.once
    ) {
      // A reference date is a start date, not a run: with startAt, the runs sit on the grid
      // counted from startAt, so find the last of them at or before the reference and count
      // the interval from there, as the scheduler does
      const referenceMs = this._toMs(previousRun);
      if (referenceMs >= startAt.getTime()) {
        const lastRun = this._calculatePreviousRun(startAt, new Date(referenceMs), true);
        if (lastRun) {
          previousRun = lastRun;
          hasPreviousRun = true;
        } else {
          // The first run is still ahead of the reference, so the interval does not delay it
          hasPreviousRun = false;
        }
      }
    } else if (
      !previousRun && this.options.interval && this._states.currentRun && !this._states.once
    ) {
      // Without a reference, the interval counts from the last run. Runs that have passed since
      // then without starting, as when paused or blocked by protect, count as if they had run, as
      // they do on the startAt grid
      const nowMs = (now ?? new Date()).getTime();
      // Continue from the last one found, so that a job paused for long does not walk them all again
      const last = this._states.currentRun;
      const cached = this._passedRun?.last === last ? this._passedRun : undefined;
      const skipped = cached?.skipped;
      let reset = cached?.reset;
      if (reset && reset.getTime() > nowMs) reset = undefined;
      let passed = cached?.run && cached.run.getTime() <= nowMs ? cached.run : last;
      if (reset && reset.getTime() > passed.getTime()) passed = reset;
      // The clock can go back past the lookback result without going back past a timer skip.
      if (skipped && skipped.getTime() <= nowMs && skipped.getTime() > passed.getTime()) {
        passed = skipped;
      }
      previousRun = this._lastPassedIntervalRun(passed, nowMs);
      if (previousRun === null) {
        previousRun = reset = new CronDate<T>(new Date(nowMs), this.getTz());
      }
      this._passedRun = previousRun || skipped
        ? { last, skipped, reset, run: previousRun }
        : undefined;
      // If the clock went back to before the last run there is none, and the next match runs
      hasPreviousRun = !!previousRun;
    }

    // Search from the exact reference instant
    let referenceMs = this._toMs(previousRun ?? now ?? new Date());

    // Only pattern searches need the rounded startAt. A one-off run can be earlier in that
    // same second, so moving the reference back would return it again.
    if (startAt && !this._states.once && referenceMs < startAt.getTime()) {
      referenceMs = startAt.getTime() - 1000;
      // A run before startAt does not count, so the interval does not delay the first run
      hasPreviousRun = false;
    }

    // Calculate next run according to pattern or one-off timestamp
    const onceRun = this._onceRun();
    const nextRun = onceRun ?? this._findOccurrence(referenceMs, 1, hasPreviousRun);

    // For "once" jobs, return null if:
    // - the once time is before startAt
    // - the job has already executed
    // - searching from a reference at or after the once time
    // - the once time is more than 1 second in the past, unless allowPast is set
    // The once time is when the job runs, dayOffset included. In a named timezone that is on a
    // whole second, up to 999 ms before the date as given, and how late a job is counts from the
    // date as given
    if (onceRun) {
      const onceMs = onceRun.getTime();
      if (
        this._isBeforeStartAt(onceMs, startAt) || this._isAtOrAfterStopAt(onceMs, stopAt) ||
        (this._states.currentRun && onceMs <= this._states.currentRun.getTime()) ||
        (isEnumerating
          ? referenceMs >= onceMs
          : referenceMs - this._toMs(onceRun) > 1000 && !this.options.allowPast)
      ) {
        return null;
      }
    }

    if (
      nextRun === null || this._states.maxRuns !== undefined && this._states.maxRuns <= 0 ||
      this._states.kill || stopAt && nextRun.getTime() >= stopAt.getTime()
    ) {
      return null;
    }
    return nextRun;
  }

  /** Find the last run at or before now, or return null when the interval must count from now. */
  private _lastPassedIntervalRun(
    first: CronDate<T>,
    nowMs: number,
  ): CronDate<T> | null | undefined {
    const firstMs = first.getTime();
    const intervalMs = this.options.interval! * 1000;
    const windows = 32;
    // Scan recent interval-sized windows backwards, only when the walk could be long.
    // An anchor must be the first match in its window: any earlier one is too close.
    // The interval walk can end at the supported year boundaries, even if a raw match exists.
    // Skip the scan when no window has a match, as for a sparse pattern with a short interval
    const recent = first.year >= 1 && nowMs - firstMs >= windows * intervalMs
      ? this._findOccurrence(nowMs - windows * intervalMs, 1)
      : null;
    let anchored = false;
    if (recent && recent.getTime() <= nowMs) {
      for (let i = 0; i < windows; i++) {
        const end = nowMs - i * intervalMs;
        const match = this._findOccurrence(end - intervalMs, 1);
        if (!match || match.year > 9999) continue;
        const ms = match.getTime();
        if (ms > end || ms - intervalMs < firstMs) continue;

        // No earlier run can block this match if even the last actual run is old
        // enough and there are no pattern matches in the preceding open interval.
        if (this._findOccurrence(ms - intervalMs, 1)?.getTime() === ms) {
          first = match;
          anchored = true;
          break;
        }
      }
    }
    // Without an anchor, the walk goes through every run since the last one, and the search for
    // UTC offset changes through every hour. Past a limit, as after a long pause or a clock jump
    // with a pattern that matches often, count the interval from now instead, as if a run had
    // started now, as 11.2.1 did. The caller keeps this run, so later calls continue from it and
    // give the same next run.
    if (!anchored && nowMs - firstMs > MAX_PASSED_RUN_MS) {
      // A long gap between scheduled runs is not a missed run.
      if (nowMs - firstMs < intervalMs) return first;
      const next = this._findOccurrence(firstMs, 1, true);
      if (!next || next.getTime() > nowMs) return first;
    } else {
      const runs = this._intervalRunsBefore(first, nowMs + 1, 1, true, MAX_PASSED_RUN_STEPS);
      if (runs) return runs[0];
    }
    return null;
  }

  /**
   * Internal version of previous. Finds the previous scheduled run time.
   *
   * @param referenceDate - Optional reference date to search backwards from (defaults to now)
   * @returns Previous scheduled run time, or null if no previous run exists
   */
  private _previous(
    referenceDate: CronDate<T> | Date | string | null | undefined,
    bounds: { startAt?: CronDate<T>; stopAt?: CronDate<T> },
  ): CronDate<T> | null {
    const referenceMs = this._toMs(referenceDate ?? new Date());

    // For one-off schedules, check if the scheduled time is before the reference. A one-off date
    // before startAt never runs, see _next
    const onceRun = this._onceRun();
    if (onceRun) {
      const onceMs = onceRun.getTime();
      return !this._isBeforeStartAt(onceMs, bounds.startAt) &&
          !this._isAtOrAfterStopAt(onceMs, bounds.stopAt) && onceMs < referenceMs
        ? onceRun
        : null;
    }

    const previousRun = this._findOccurrence(referenceMs, -1, false, bounds.stopAt);

    // Check if previous run is valid
    if (
      previousRun === null || (bounds.startAt && previousRun.getTime() < bounds.startAt.getTime())
    ) {
      return null;
    }
    return previousRun;
  }

  /**
   * The exact instant of a reference date. Strings are read in the timezone of the job.
   */
  private _toMs(reference: CronDate<T> | Date | string): number {
    if (reference instanceof Date) return reference.getTime();
    const date = new CronDate<T>(reference, this.getTz());
    // CronDate.getTime() drops the milliseconds in a named timezone
    return date.getTime() + (typeof date.tz === "string" ? date.ms : 0);
  }

  /**
   * Find the first occurrence after (direction 1) or before (direction -1) referenceMs,
   * walking the wall clock from the reference. Same algorithm as find_occurrence in croner-rust.
   * With dayOffset, the walk is over the wall clock times the pattern is matched against, see
   * _patternDate and _runAt.
   *
   * When the clock goes back (DST fall back), a range of wall clock times repeats, and one
   * walk covers only one pass of it. If the reference is on the pass the search meets first,
   * the other pass still lies ahead, so it is walked too, and the nearer match wins.
   */
  private _findOccurrence(
    referenceMs: number,
    direction: 1 | -1,
    hasPreviousRun = false,
    stopAt?: CronDate<T>,
  ): CronDate<T> | null {
    // The minimum interval is elapsed time from the previous run, which is the reference. Search
    // from the last second that is too soon, so that a DST change in between neither shortens nor
    // stretches it. Backward searches always count the interval. They start on a whole second,
    // because the wall clock of a run in a DST gap is before the second that is too soon.
    const interval = this.options.interval ?? 0;
    const applyInterval = interval > 1 && (direction === -1 || hasPreviousRun);
    if (interval && direction === -1) referenceMs = Math.floor(referenceMs / 1000) * 1000;
    if (applyInterval) referenceMs += (interval - 1) * 1000 * direction;

    // Count back from the supplied date before applying the exclusive stopAt bound.
    if (stopAt) referenceMs = Math.min(referenceMs, stopAt.getTime());

    if (applyInterval) {
      // Years 1-9999 are supported, an interval that ends outside of them has no run. The year
      // is the one in the timezone of the job, which differs from UTC around new year.
      const shifted = new Date(referenceMs);
      if (isNaN(shifted.getTime())) return null;
      const year = new CronDate<T>(shifted, this.getTz()).year;
      if (!(year >= 1 && year <= 9999)) return null;
      hasPreviousRun = false;
    }

    const found = this._walk(
      this._patternDate(referenceMs),
      referenceMs,
      direction,
      hasPreviousRun,
    );

    // A fixed-time job never runs on the later pass, and a fixed UTC offset has no DST
    const tz = this.getTz();
    if ((this._states.pattern.isFixedTime && direction === 1) || typeof tz === "number") {
      return found;
    }
    if (foldOf(referenceMs, tz) !== (direction === 1 ? "earlier" : "later")) return found;

    // The other pass starts when the clock goes back, and ends just before it
    const ms = Math.floor(referenceMs / 1000) * 1000;
    const edgeMs = direction === 1
      ? findOffsetChange(ms, ms + MS_PER_DAY, tz)
      : findOffsetChange(ms - MS_PER_DAY, ms, tz) - 1000;

    // A match before the edge beats anything on the other pass
    if (found && (edgeMs - found.getTime()) * direction > 0) return found;

    const other = this._walk(
      this._patternDate(edgeMs),
      edgeMs - direction,
      direction,
      false,
      true,
    );
    if (!found || !other) return found ?? other;
    return (found.getTime() - other.getTime()) * direction > 0 ? other : found;
  }

  /**
   * Walk the wall clock from `start` until a time matches the pattern, and runs after
   * (direction 1) or before (direction -1) referenceMs. Same algorithm as walk in croner-rust.
   */
  private _walk(
    start: CronDate<T>,
    referenceMs: number,
    direction: 1 | -1,
    hasPreviousRun: boolean,
    inclusive = false,
  ): CronDate<T> | null {
    const pattern = this._states.pattern;
    const step = (date: CronDate<T>, hasPrevious: boolean) =>
      direction === 1
        ? date.increment(pattern, this.options, hasPrevious)
        : date.decrement(pattern, this.options, hasPrevious);

    let candidate: CronDate<T> | null = new CronDate<T>(start, this.getTz());
    if (!inclusive || !candidate.match(pattern, this.options)) {
      candidate = step(candidate, hasPreviousRun);
    }
    // Without a year field, the pattern repeats with the calendar every 400 years, so a forward
    // walk whose matches all fall in a DST gap ends 400 years after it starts
    const startYear = Math.max(1, start.year);
    while (candidate) {
      if (direction === 1 && pattern.starYear && candidate.year - startYear > 400) return null;
      const runAt = this._runAt(candidate, referenceMs, direction);
      if (runAt) return new CronDate<T>(runAt, this.getTz());
      candidate = step(candidate, false);
    }
    return null;
  }

  /**
   * When a matching wall clock time runs, if that is after (direction 1) or
   * before (direction -1) referenceMs. With dayOffset, the job runs at the same wall clock
   * time dayOffset calendar days later, and the DST rules apply on that day.
   * DST rules, shared with croner-rust:
   * - A time that occurs twice (fall back) runs once, at its first occurrence, for
   *   fixed-time jobs, and on both occurrences for interval jobs.
   * - A time that doesn't exist (spring forward) is skipped by interval jobs, and runs
   *   when the clock has jumped forward for fixed-time jobs, if that is on the same day.
   */
  private _runAt(match: CronDate<T>, referenceMs: number, direction: 1 | -1): Date | null {
    const isAhead = (date: Date) => (date.getTime() - referenceMs) * direction > 0;
    const run = shiftDays(match, this.options.dayOffset ?? 0);
    const tz = run.tz;
    if (typeof tz === "number") {
      const date = run.getDate();
      return isAhead(date) ? date : null;
    }

    const local = createTimePoint(
      run.year,
      run.month + 1,
      run.day,
      run.hour,
      run.minute,
      run.second,
      tz,
    );
    const resolved = resolveLocal(local);
    const isFixedTime = this._states.pattern.isFixedTime;

    if (resolved.kind === "single") {
      return isAhead(resolved.date) ? resolved.date : null;
    }
    if (resolved.kind === "ambiguous") {
      const { earlier, later } = resolved;
      const order = isFixedTime ? [earlier] : direction === 1 ? [earlier, later] : [later, earlier];
      return order.find(isAhead) ?? null;
    }
    if (!isFixedTime) return null;
    const gapEnd = new Date(
      findOffsetChange(resolved.before.getTime(), resolved.after.getTime(), tz),
    );
    const gapEndLocal = toTZ(gapEnd, tz);
    const sameDay = gapEndLocal.y === local.y && gapEndLocal.m === local.m &&
      gapEndLocal.d === local.d;
    return sameDay && isAhead(gapEnd) ? gapEnd : null;
  }

  /**
   * When startAt and interval are set and there is no previous run, find the last run there
   * would have been between startAt and now. Returns undefined if the first run, the first
   * match from startAt on, is still ahead.
   */
  private _calculatePreviousRun(
    startAt: CronDate<T>,
    now?: Date,
    fromDate = false,
  ): CronDate<T> | undefined {
    const nowMs = new CronDate<T>(now, this.getTz()).getTime();
    if (startAt.getTime() > nowMs) return undefined;

    // The runs since startAt are the same on every call, so continue from the last one found
    // instead of walking all of them again. Start over if it is after now, as when the clock
    // went back or an iterator searches from an earlier time
    // A start date given to nextRun() and the other methods can also continue from the last run
    // before now, but keeps its own cache, so that it does not move the scheduler back to startAt
    let previous: CronDate<T> | null = null;
    const caches = fromDate
      ? [this._lastIntervalRunFromDate, this._lastIntervalRun]
      : [this._lastIntervalRun];
    for (const found of caches) {
      if (
        found && found.startAtMs === startAt.getTime() && found.run.getTime() <= nowMs &&
        (!previous || found.run.getTime() > previous.getTime())
      ) {
        previous = found.run;
      }
    }
    if (!previous) {
      // startAt is not a run unless the pattern matches it, so start from the first match, as
      // _next does while startAt is still ahead
      previous = this._findOccurrence(startAt.getTime() - 1000, 1);
      if (previous === null || previous.getTime() > nowMs) return undefined;
    }

    // A run after now has not happened yet, it is the next run
    previous = this._intervalRunsBefore(previous, nowMs + 1, 1)![0];
    const cache = { startAtMs: startAt.getTime(), run: previous };
    if (fromDate) this._lastIntervalRunFromDate = cache;
    else this._lastIntervalRun = cache;
    return previous;
  }

  /**
   * The last n runs before a reference when startAt and interval are set, most recent first. Which
   * times those are depends on the runs before them, so walk forward from startAt, as the
   * scheduler does, rather than back from the reference.
   */
  private _previousIntervalRuns(n: number, referenceMs: number, startAt: CronDate<T>): Date[] {
    if (!(n > 0)) return [];
    const startAtMs = startAt.getTime();
    const endMs = Math.min(referenceMs, this._stopAt?.getTime() ?? Infinity);
    const walk = (run: CronDate<T> | null) => this._intervalRunsBefore(run, endMs, n)!;

    // Continue from the first run of an earlier call, if there are enough runs after it
    const cached = this._lastIntervalRunFromDate;
    let runs = cached && cached.startAtMs === startAtMs ? walk(cached.run) : [];
    if (runs.length < n) runs = walk(this._findOccurrence(startAtMs - 1000, 1));
    if (runs.length) this._lastIntervalRunFromDate = { startAtMs, run: runs[0] };
    return runs.reverse().map((run) => run.getDate(false));
  }

  /**
   * The last n runs before endMs, oldest first, when startAt and interval are set. Each run
   * follows from the one before it, so they are found one at a time from a run on that grid.
   *
   * That is slow over a long time, so where the matches of the pattern repeat every day or week
   * (see _repeatDays), whole cycles are skipped: once a run falls on the same time of the day or
   * week as an earlier one, with the same UTC offset, the runs between them repeat for as long
   * as the offset does not change. The interval is elapsed time, and the pattern is matched
   * against the wall clock, so the cycles are only skipped where those two move together.
   *
   * Shorter cycles also repeat within parts of a day (see _repeatTime), up to the segment's end.
   *
   * Returns null if that takes more than maxSteps runs.
   */
  private _intervalRunsBefore(
    first: CronDate<T> | null,
    endMs: number,
    n: number,
    skip = true,
    maxSteps = Infinity,
  ): CronDate<T>[] | null {
    const runs: CronDate<T>[] = [];
    const intervalMs = this.options.interval! * 1000;
    const periodMs = (skip ? this._repeatDays() ?? 0 : 0) * MS_PER_DAY;
    const tz = this.getTz();
    // The runs since the last skip, by UTC offset and time in the period
    let seen: Map<number, { ms: number; index: number }> | undefined = periodMs
      ? new Map()
      : undefined;
    // Keep the existing skips on bounded walks: changing the step count could change when an
    // interval without startAt is reset.
    const extend = maxSteps === Infinity && first !== null && endMs - first.getTime() > MS_PER_HOUR;
    const repeat = skip ? this._repeatTime(extend) : undefined;
    // The runs since the last skip in the current segment, by UTC offset and time in the period
    const near = new Map<number, { ms: number; index: number }>();
    let segment = NaN;
    // While the offset changes, look for a cycle from here on
    let resumeMs = -Infinity;
    let skipped = false;
    let index = 0;
    let steps = 0;
    let run = first;
    while (run && run.getTime() < endMs) {
      if (++steps > maxSteps) return null;
      const ms = run.getTime();
      runs.push(run);
      if (runs.length > n) runs.shift();

      // Cycle keys pack the whole-second UTC offset and the time in the period, so a sub-second
      // first run (from a late start, trigger, or clock reset) cannot anchor a cycle.
      if (seen && !run.ms && ms >= resumeMs) {
        const localMs = utcTime(run.year, run.month, run.day, run.hour, run.minute, run.second);
        const key = (localMs - ms) / 1000 * 1e9 + ((localMs % periodMs) + periodMs) % periodMs;
        const earlier = seen.get(key);
        if (!earlier) {
          if (seen.size < MAX_CYCLE_RUNS) seen.set(key, { ms, index });
          else seen = undefined;
        } else {
          const cycleMs = ms - earlier.ms;
          // Keep enough cycles ahead of endMs to find the last n runs in, and the offset the
          // same from a margin before the cycle to a margin after the run skipped to
          let limitMs = endMs - (Math.ceil(n / (index - earlier.index)) + 1) * cycleMs;
          const changeMs = nextOffsetChange(
            earlier.ms - CYCLE_MARGIN_MS,
            limitMs + CYCLE_MARGIN_MS,
            tz,
          );
          if (changeMs !== undefined) limitMs = Math.min(limitMs, changeMs - CYCLE_MARGIN_MS);
          const cycles = Math.floor((limitMs - ms) / cycleMs);
          seen.clear();
          if (cycles > 0) {
            run = new CronDate<T>(new Date(ms + cycles * cycleMs), tz);
            runs.length = 0;
            skipped = true;
            continue;
          }
          if (changeMs === undefined) seen = undefined;
          else resumeMs = changeMs + CYCLE_MARGIN_MS;
        }
      }

      if (repeat && !run.ms) {
        const localMs = utcTime(run.year, run.month, run.day, run.hour, run.minute, run.second);
        const offsetMs = localMs - ms;
        const slot = repeat.segmentMs === MS_PER_HOUR ? run.hour : run.minute;
        const current = Math.floor(localMs / repeat.segmentMs) + (repeat.spans?.[slot] ?? 1);
        if (current !== segment) {
          near.clear();
          segment = current;
        }
        const key = offsetMs / 1000 * 1e9 +
          ((localMs % repeat.periodMs) + repeat.periodMs) % repeat.periodMs;
        const earlier = near.get(key);
        if (!earlier) {
          if (near.size < MAX_CYCLE_RUNS) near.set(key, { ms, index });
        } else {
          const cycleMs = ms - earlier.ms;
          // Keep enough cycles ahead of endMs to find the last n runs in, the run skipped to in
          // the same segment, and the offset the same from before the cycle to a cycle after
          // that run. Each search for a run then stays within one cycle of the run it starts from
          // endMs can be in an hour without matches after this hour or day, and the last n runs
          // are then the ones before its end, so keep enough cycles before the end for them too
          const runsPerCycle = index - earlier.index;
          let limitMs = Math.min(
            endMs - (Math.ceil(n / runsPerCycle) + 1) * cycleMs,
            current * repeat.segmentMs - offsetMs - 1000 -
              Math.ceil((n - 1) / runsPerCycle) * cycleMs,
          );
          // The wall time read as UTC is off by up to the offset, so keep changes that far away.
          // A repeated local time farther off is never the next run.
          const margin = repeat.spans ? Math.max(3 * MS_PER_HOUR, Math.abs(offsetMs)) : MS_PER_HOUR;
          const changeMs = limitMs - ms < cycleMs
            ? undefined
            : nextOffsetChange(earlier.ms - margin, limitMs + cycleMs + margin, tz);
          // The change is found to within an hour
          if (changeMs !== undefined) {
            limitMs = Math.min(limitMs, changeMs - MS_PER_HOUR - margin - cycleMs);
          }
          const cycles = Math.floor((limitMs - ms) / cycleMs);
          near.clear();
          if (cycles > 0) {
            run = new CronDate<T>(new Date(ms + cycles * cycleMs), tz);
            runs.length = 0;
            skipped = true;
            continue;
          }
        }
      }

      // A late start can put the next whole-second target inside the callback. Count from
      // the actual start here, including milliseconds that getTime() drops in a named timezone.
      const started = run.ms ? this._toMs(run) : ms;
      if (started + intervalMs >= endMs) break;
      run = this._findOccurrence(ms, 1, true);
      index++;
    }
    // Too few runs were left after a skip, as when the offset changed shortly before endMs
    if (skipped && runs.length < n) {
      return this._intervalRunsBefore(first, endMs, n, false, maxSteps - steps);
    }
    return runs;
  }

  /**
   * Short periods of the wall-clock pattern. `spans` gives the number of units left in a segment
   * of consecutive matching hours or minutes. Without it, the segment is one unit long.
   */
  private _repeatTime(
    extend: boolean,
  ): { periodMs: number; segmentMs: number; spans?: number[] } | undefined {
    const pattern = this._states.pattern;
    const all = (field: number[]) => field.every((value) => value === 1);
    const hours = all(pattern.hour);
    const minutes = all(pattern.minute);
    if (hours) return { periodMs: minutes ? 60_000 : MS_PER_HOUR, segmentMs: MS_PER_DAY };
    if (!extend || pattern.isFixedTime || this.options.dayOffset) {
      return minutes ? { periodMs: 60_000, segmentMs: MS_PER_HOUR } : undefined;
    }
    // A minute period that fits in an hour also repeats across consecutive matching hours.
    const repeats = (period: number) =>
      pattern.minute.every((value, i) => value === pattern.minute[i % period]);
    const minutePeriod = minutes ? 1 : [2, 3, 4, 5, 6, 10, 12, 15, 20, 30].find(repeats);
    const withinHour = minutePeriod === undefined &&
      pattern.minute.some((value, i) => value && pattern.minute[i + 1]);
    const field = withinHour ? pattern.minute : pattern.hour;
    const spans = field.slice();
    for (let i = field.length - 1; i >= 0; i--) spans[i] = 1 + (field[i + 1] ? spans[i + 1] : 0);
    const periodMs = (minutePeriod ?? (withinHour ? 1 : 60)) * 60_000;
    return { periodMs, segmentMs: withinHour ? 60_000 : MS_PER_HOUR, spans };
  }

  /**
   * How many days the matches of the pattern repeat after: 1 if every day matches the date
   * fields, 7 if they only pick weekdays, or undefined if they depend on the day of the month, the
   * month or the year
   */
  private _repeatDays(): number | undefined {
    const pattern = this._states.pattern;
    const all = (field: number[]) => field.every((value) => value === 1);
    if (
      !pattern.starYear || pattern.lastDayOfMonth || pattern.lastWeekday ||
      pattern.nearestWeekdays.some((value) => value) || !all(pattern.day) || !all(pattern.month)
    ) {
      return undefined;
    }
    // A weekday matches every week, unlike the nth weekday of the month
    const weekdays = pattern.dayOfWeek.slice(0, 7);
    if (pattern.starDOW || weekdays.every((value) => value === ANY_OCCURRENCE)) return 1;
    if (weekdays.every((value) => value === 0 || value === ANY_OCCURRENCE)) return 7;
    return undefined;
  }
}

/**
 * The most runs _intervalRunsBefore looks through for a cycle, and how long before and after
 * a skipped cycle the UTC offset must stay the same. The search for a run, and the DST rules in
 * it, look up to a day around it.
 */
const MAX_CYCLE_RUNS = 100000;
/**
 * How many runs, and how long a time, _lastPassedIntervalRun walks through to find the last run
 * before now without startAt. Past that, the interval counts from now. This keeps the lookback
 * after a long pause or a clock jump to about 0.2 s at most, from up to 11 s.
 */
const MAX_PASSED_RUN_STEPS = 3000;
const MAX_PASSED_RUN_MS = 31 * MS_PER_DAY;
const CYCLE_MARGIN_MS = 2 * MS_PER_DAY;

/**
 * About when the UTC offset first changes between two instants: the first hour from fromMs with
 * another offset, or toMs if only that has one. Undefined if every hour has the same offset, as
 * no timezone changes its offset and back within an hour.
 */
function nextOffsetChange(
  fromMs: number,
  toMs: number,
  tz: string | number | undefined,
): number | undefined {
  if (typeof tz === "number" || !(toMs > fromMs)) return undefined;
  const offsetAt = (ms: number) => utcOffsetMs(new Date(ms), tz);
  const offset = offsetAt(fromMs);
  for (let ms = fromMs + MS_PER_HOUR;; ms += MS_PER_HOUR) {
    const at = Math.min(ms, toMs);
    if (offsetAt(at) !== offset) return at;
    if (at === toMs) return undefined;
  }
}

/**
 * Whether the first argument of `new Cron()` is a date (a Date, or an ISO 8601 string, which has
 * a `:`) rather than a cron pattern
 */
function isDatePattern(pattern: unknown): boolean {
  return pattern instanceof Date || (typeof pattern === "string" && pattern.indexOf(":") > 0);
}

/**
 * A copy of a date, with its wall clock time moved a number of calendar days
 */
function shiftDays<T>(date: CronDate<T>, days: number): CronDate<T> {
  const shifted = new CronDate<T>(date, date.tz);
  if (days === 0) return shifted;
  const moved = new Date(utcTime(date.year, date.month, date.day + days));
  shifted.year = moved.getUTCFullYear();
  shifted.month = moved.getUTCMonth();
  shifted.day = moved.getUTCDate();
  return shifted;
}

/**
 * Stateful iterator for sequential date traversal of a Cron schedule.
 *
 * Implements both the ECMAScript Iterator and Iterable protocols, which means it can be
 * used directly in `for...of` loops and with destructuring assignment.
 *
 * Obtain an instance via {@link Cron#enumerate}.
 */
class CronIterator<T = undefined> implements Iterator<Date, undefined>, Iterable<Date> {
  private cron: Cron<T>;
  /** Last returned date, or the user supplied start date */
  private cursor!: Date | string | undefined;
  /** Whether the cursor is still the user supplied start date, rather than a returned run */
  private cursorIsStartDate!: boolean;
  /** Time of creation or reset, used as reference while there is no cursor */
  private now!: Date;
  private done!: boolean;
  private initialMaxRuns: number;
  private remainingRuns!: number;

  /**
   * @param cron - The Cron instance to iterate over
   * @param startAt - Optional starting date for iteration. Defaults to current time if omitted.
   */
  constructor(cron: Cron<T>, startAt?: Date | string | null) {
    this.cron = cron;
    this.initialMaxRuns = cron.runsLeft() ?? Infinity;
    this.reset(startAt);
  }

  /**
   * Returns the next scheduled date and advances the cursor.
   * Implements the ECMAScript Iterator protocol.
   *
   * @returns `{ value: Date, done: false }` for the next occurrence,
   *          or `{ value: undefined, done: true }` when the schedule is exhausted.
   */
  public next(): IteratorResult<Date, undefined> {
    if (this.done || this.remainingRuns <= 0) {
      this.done = true;
      return { value: undefined, done: true };
    }
    const nextDate = this.cron["_nextTarget"](this.cursor, this.now, this.cursorIsStartDate);
    if (nextDate === null) {
      this.done = true;
      return { value: undefined, done: true };
    }
    // Keep the cursor independent of the mutable Date returned to the caller.
    this.cursor = new Date(nextDate.getTime());
    this.cursorIsStartDate = false;
    this.remainingRuns--;
    return { value: nextDate, done: false };
  }

  /**
   * Returns the next scheduled date without advancing the cursor.
   *
   * @returns The next scheduled date, or null if the schedule is exhausted.
   */
  public peek(): Date | null {
    if (this.done || this.remainingRuns <= 0) {
      return null;
    }
    return this.cron["_nextTarget"](this.cursor, this.now, this.cursorIsStartDate);
  }

  /**
   * Resets the cursor, optionally to a new starting date.
   *
   * @param newStartAt - New starting date. Defaults to current time if omitted.
   */
  public reset(newStartAt?: Date | string | null): void {
    // Clone Date objects to prevent external mutation. Strings are kept, so that they are
    // parsed in the timezone of the Cron instance, like nextRun() does.
    this.cursor = newStartAt instanceof Date
      ? new Date(newStartAt.getTime())
      : newStartAt ?? undefined;
    this.cursorIsStartDate = !!newStartAt;
    this.now = new Date();
    this.done = false;
    this.remainingRuns = this.initialMaxRuns;
  }

  /**
   * Implements the ECMAScript Iterable protocol, enabling `for...of` and destructuring.
   */
  [Symbol.iterator](): CronIterator<T> {
    return this;
  }
}

export {
  type CatchCallbackFn,
  Cron,
  CronDate,
  type CronDescribeLanguage,
  type CronField,
  type CronFixedTimeRule,
  CronIterator,
  type CronMode,
  type CronOptions,
  CronPattern,
  type CronValidation,
  english,
  type ProtectCallbackFn,
  scheduledJobs,
  swedish,
};
