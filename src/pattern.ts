/**
 * Name for each part of the cron pattern
 */
type CronPatternPart =
  | "second"
  | "minute"
  | "hour"
  | "day"
  | "month"
  | "dayOfWeek"
  | "nearestWeekdays"
  | "year";

/**
 * A field of a cron pattern. An error about one field names it, see Cron.validate().
 */
type CronField = "second" | "minute" | "hour" | "day" | "month" | "dayOfWeek" | "year";

/**
 * The fields in pattern order, after a missing second and year are filled in
 */
const CRON_FIELDS: readonly CronField[] = [
  "second",
  "minute",
  "hour",
  "day",
  "month",
  "dayOfWeek",
  "year",
];

/**
 * Set `field` and `value` on an error about one field: the name of the field, and the field as
 * written in the pattern. The error keeps its class and message.
 *
 * @param error - The error
 * @param index - Index of the field, after a missing second and year are filled in
 * @param written - The fields as written in the pattern
 * @returns The same error
 */
function withField(error: Error, index: number, written: string[]): Error {
  return Object.assign(error, { field: CRON_FIELDS[index], value: written[index] });
}

/**
 * Cron pattern mode for controlling precision level
 */
type CronMode = "auto" | "5-part" | "6-part" | "7-part" | "5-or-6-parts" | "6-or-7-parts";

/**
 * Rule for which jobs count as fixed-time jobs in DST handling, see CronOptions.fixedTimeRule
 */
type CronFixedTimeRule = "single-value" | "no-wildcard";

/**
 * Offset, 0 or -1.
 *
 * 0 offset is used for seconds, minutes, and hours as they start on 1.
 * -1 on days and months, as they start on 0.
 */
type CronIndexOffset = number;

/**
 * Constants to represent different occurrences of a weekday in its month.
 * - `LAST_OCCURRENCE`: The last occurrence of a weekday.
 * - `ANY_OCCURRENCE`: Combines all individual weekday occurrence bitmasks, including the last.
 * - `OCCURRENCE_BITMASKS`: An array of bitmasks, with each index representing the respective occurrence of a weekday (0-indexed).
 */
export const LAST_OCCURRENCE = 0b100000;
export const ANY_OCCURRENCE = 0b00001 | 0b00010 | 0b00100 | 0b01000 | 0b10000 | LAST_OCCURRENCE;
export const OCCURRENCE_BITMASKS = [0b00001, 0b00010, 0b00100, 0b01000, 0b10000];

/**
 * Create a CronPattern instance from pattern string ('* * * * * *')
 * @constructor
 * @param {string} pattern - Input pattern
 * @param {string} timezone - Input timezone, used for '?'-substitution
 * @param {object} options - Cron options including mode
 */
class CronPattern {
  pattern: string;
  timezone?: string;
  mode: CronMode;
  alternativeWeekdays: boolean;
  sloppyRanges: boolean;
  fixedTimeRule: CronFixedTimeRule;
  second: number[];
  minute: number[];
  hour: number[];
  day: number[];
  month: number[];
  dayOfWeek: number[];
  year: number[];
  lastDayOfMonth: boolean;
  lastWeekday: boolean;
  nearestWeekdays: number[];
  starDOM: boolean;
  starDOW: boolean;
  starYear: boolean;
  useAndLogic: boolean; // OCPS 1.4: + modifier for explicit AND logic
  /**
   * True if seconds, minutes and hours each have a single value, without wildcard or step.
   * With fixedTimeRule "no-wildcard", true if they have no wildcard or step, so lists and
   * ranges count too. Fixed-time and interval jobs handle DST transitions differently.
   */
  isFixedTime: boolean;

  constructor(
    pattern: string,
    timezone?: string,
    options?: {
      mode?: CronMode;
      alternativeWeekdays?: boolean;
      sloppyRanges?: boolean;
      fixedTimeRule?: CronFixedTimeRule;
    },
  ) {
    this.pattern = pattern;
    this.timezone = timezone;
    this.mode = options?.mode ?? "auto";
    this.alternativeWeekdays = options?.alternativeWeekdays ?? false;
    this.sloppyRanges = options?.sloppyRanges ?? false;
    this.fixedTimeRule = options?.fixedTimeRule ?? "single-value";

    this.second = Array(60).fill(0); // 0-59
    this.minute = Array(60).fill(0); // 0-59
    this.hour = Array(24).fill(0); // 0-23
    this.day = Array(31).fill(0); // 0-30 in array, 1-31 in config
    this.month = Array(12).fill(0); // 0-11 in array, 1-12 in config
    this.dayOfWeek = Array(7).fill(0); // 0-7 Where 0 = Sunday and 7=Sunday; Value is a bitmask
    this.year = []; // OCPS 1.2: Year field (1-9999, index 0 unused), allocated in parse()

    this.lastDayOfMonth = false;
    this.lastWeekday = false;
    this.nearestWeekdays = Array(31).fill(0); // 0-30 in array, 1-31 in config

    this.starDOM = false; // Asterisk used for dayOfMonth
    this.starDOW = false; // Asterisk used for dayOfWeek
    this.starYear = false; // Asterisk used for year
    this.useAndLogic = false; // OCPS 1.4: Default is OR logic
    this.isFixedTime = false;

    this.parse();
  }

  /**
   * Parse current pattern, will throw on any type of failure
   * @private
   */

  private parse(): void {
    // Sanity check
    //@ts-ignore string check
    if (!(typeof this.pattern === "string" || this.pattern instanceof String)) {
      throw new TypeError("CronPattern: Pattern has to be of type string.");
    }

    // Handle @yearly, @monthly etc
    if (this.pattern.indexOf("@") >= 0) this.pattern = this.handleNicknames(this.pattern).trim();

    // Split pattern on any whitespace, which ensures correct handling of both
    // space and tab delimiters common in the cron pattern format.
    const parts = this.pattern.match(/\S+/g) || [""];
    const originalPartCount = parts.length;

    // Validite number of configuration entries
    // OCPS 1.2: Support 5, 6, or 7 fields (5=no seconds, 6=with seconds, 7=with seconds and year)
    if (parts.length < 5 || parts.length > 7) {
      throw new TypeError(
        "CronPattern: invalid configuration format ('" + this.pattern +
          "'), exactly five, six, or seven space separated parts are required.",
      );
    }

    // Enforce mode-specific pattern length validation
    if (this.mode !== "auto") {
      let expectedParts: number | number[];

      switch (this.mode) {
        case "5-part":
          expectedParts = 5;
          break;
        case "6-part":
          expectedParts = 6;
          break;
        case "7-part":
          expectedParts = 7;
          break;
        case "5-or-6-parts":
          expectedParts = [5, 6];
          break;
        case "6-or-7-parts":
          expectedParts = [6, 7];
          break;
        default:
          expectedParts = 0; // Should not reach here
      }

      const isValid = Array.isArray(expectedParts)
        ? expectedParts.includes(originalPartCount)
        : originalPartCount === expectedParts;

      if (!isValid) {
        const expectedStr = Array.isArray(expectedParts)
          ? expectedParts.join(" or ")
          : expectedParts.toString();
        throw new TypeError(
          `CronPattern: mode '${this.mode}' requires exactly ${expectedStr} parts, but pattern '${this.pattern}' has ${originalPartCount} parts.`,
        );
      }
    }

    // If seconds is omitted, insert 0 for seconds
    if (parts.length === 5) {
      parts.unshift("0");
    }

    // If year is omitted, append * for year (matches all years)
    if (parts.length === 6) {
      parts.push("*");
    }

    // The fields as written, so that an error about one field can name it and show its value
    const written = parts.slice();
    const inField = (index: number, read: () => void) => {
      try {
        read();
      } catch (error) {
        throw withField(error as Error, index, written);
      }
    };

    // OCPS 1.4: Implement '?' as wildcard alias - replace ? with *, before further processing
    // Note: ? is non-portable and should behave as an alias for * (wildcard)
    if (this.pattern.indexOf("?") >= 0) {
      for (let i = 0; i < parts.length; i++) {
        parts[i] = parts[i].replace(/\?/g, "*");
      }
    }

    // A day field is unrestricted when its first list item is a wildcard, so "*,15" counts as
    // "*" when combining day-of-month and day-of-week (OCPS 1.0 section 6.1). Read it before
    // L and LW are taken out of the list, so that "L,*" stays restricted.
    this.starDOM = parts[3].split(",")[0] === "*";

    // Convert 'L' to the lastDayOfMonth flag and 'LW' to the lastWeekday flag in day-of-month.
    // Both are values of their own, and can be items in a list: "L", "LW", "15,L", "1W,15W,LW", "L,LW"
    if (parts[3].toUpperCase().indexOf("L") >= 0) {
      const items = parts[3].split(",");
      if (
        items.some((item) =>
          item === "" ||
          (item.toUpperCase() !== "L" && item.toUpperCase() !== "LW" && /l/i.test(item))
        )
      ) {
        throw withField(
          new TypeError(
            "CronPattern: Syntax error, L and LW have to be values of their own in day-of-month ('" +
              parts[3] + "').",
          ),
          3,
          written,
        );
      }
      if (items.some((item) => item.toUpperCase() === "L")) this.lastDayOfMonth = true;
      if (items.some((item) => item.toUpperCase() === "LW")) this.lastWeekday = true;
      parts[3] = items.filter((item) => !/^LW?$/i.test(item)).join(",");
    }

    // Check for starYear
    if (parts[6] == "*") {
      this.starYear = true;
    }

    // Replace alpha representations
    if (parts[4].length >= 3) {
      inField(4, () => {
        parts[4] = this.replaceAlpha(parts[4], CronPattern.MONTH_NAMES);
      });
    }
    if (parts[5].length >= 3) {
      const names = this.alternativeWeekdays ? CronPattern.DAY_NAMES_QUARTZ : CronPattern.DAY_NAMES;
      inField(5, () => {
        parts[5] = this.replaceAlpha(parts[5], names);
      });
    }

    // OCPS 1.4: Check for + modifier in day-of-week field for explicit AND logic
    if (parts[5].startsWith("+")) {
      this.useAndLogic = true;
      parts[5] = parts[5].substring(1); // Remove the + prefix

      // After removing +, check if the field is empty
      if (parts[5] === "") {
        throw withField(
          new TypeError("CronPattern: Day-of-week field cannot be empty after '+' modifier."),
          5,
          written,
        );
      }
    }

    // Check for starDOW, the first list item decides as for day-of-month
    this.starDOW = parts[5].split(",")[0] === "*";

    // Apply mode-specific overrides
    switch (this.mode) {
      case "5-part":
        // Traditional 5-field cron: minute-level precision
        // Force seconds to 0 and years to wildcard
        parts[0] = "0";
        parts[6] = "*";
        break;
      case "6-part":
        // Extended 6-field cron: second-level precision, but no year constraints
        // Force years to wildcard
        parts[6] = "*";
        break;
      case "5-or-6-parts":
        // Accept 5 or 6 parts: force years to wildcard
        // If original was 5 parts, seconds will be 0 (added by normalization)
        parts[6] = "*";
        break;
      case "6-or-7-parts":
        // Accept 6 or 7 parts: no additional overrides needed
        // Pattern is used as-is
        break;
      case "7-part":
      case "auto":
        // Use pattern as-is
        break;
    }

    // Check part content
    this.throwAtIllegalCharacters(parts, written);

    // Parse parts into arrays, validates as we go
    inField(0, () => this.partToArray("second", parts[0], 0, 1));
    inField(1, () => this.partToArray("minute", parts[1], 0, 1));
    inField(2, () => this.partToArray("hour", parts[2], 0, 1));
    inField(3, () => this.partToArray("day", parts[3], -1, 1));
    inField(4, () => this.partToArray("month", parts[4], -1, 1));

    // For Quartz mode, we need to adjust the offset
    // In Quartz mode: 1=Sunday, 2=Monday, ..., 7=Saturday
    // Internally we use: 0=Sunday, 1=Monday, ..., 6=Saturday
    // So we need an offset of -1 for Quartz mode
    const dayOfWeekOffset = this.alternativeWeekdays ? -1 : 0;
    inField(5, () => this.partToArray("dayOfWeek", parts[5], dayOfWeekOffset, ANY_OCCURRENCE));

    // OCPS 1.2: Parse year field (no offset needed as years are absolute)
    // A wildcard fills the array directly, instead of zero filling it first
    if (parts[6] === "*") {
      this.year = Array(10000).fill(1);
    } else {
      this.year = Array(10000).fill(0);
      inField(6, () => this.partToArray("year", parts[6], 0, 1));
    }

    // 0 = Sunday, 7 = Sunday (only in standard mode)
    // In Quartz mode, this mapping is not needed
    if (!this.alternativeWeekdays && this.dayOfWeek[7]) {
      this.dayOfWeek[0] = this.dayOfWeek[7];
    }

    // A fixed-time job has no wildcard or step in seconds, minutes and hours. By default it
    // also has exactly one value in each, as in croner-rust. With "no-wildcard", lists and
    // ranges count too, close to Vixie cron.
    const singleValue = this.fixedTimeRule === "single-value";
    const isFixed = (part: string, values: number[]) =>
      !part.includes("*") && !part.includes("/") &&
      (!singleValue || values.filter((v) => v).length === 1);
    this.isFixedTime = isFixed(parts[0], this.second) && isFixed(parts[1], this.minute) &&
      isFixed(parts[2], this.hour);
  }

  /**
   * Convert current part (seconds/minutes etc) to an array of 1 or 0 depending on if the part is about to trigger a run or not.
   */
  private partToArray(
    type: CronPatternPart,
    conf: string,
    valueIndexOffset: CronIndexOffset,
    defaultValue: number,
  ) {
    const arr = this[type];

    // Error on empty part (unless L/LW modifier is set on day field)
    if (conf === "" && !(type === "day" && (this.lastDayOfMonth || this.lastWeekday))) {
      throw new TypeError(
        "CronPattern: configuration entry " + type + " (" + conf +
          ") is empty, check for trailing spaces.",
      );
    }

    // First off, handle wildcard
    if (conf === "*") return arr.fill(defaultValue);

    // Handle separated entries (,) by recursion
    const split = conf.split(",");
    if (split.length > 1) {
      for (const part of split) {
        this.partToArray(type, part, valueIndexOffset, defaultValue);
      }
    } else if (conf.includes("-") && conf.includes("/")) {
      this.handleRangeWithStepping(conf, type, valueIndexOffset, defaultValue);
    } else if (conf.includes("-")) {
      this.handleRange(conf, type, valueIndexOffset, defaultValue);
    } else if (conf.includes("/")) {
      this.handleStepping(conf, type, valueIndexOffset, defaultValue);
    } else if (conf !== "") {
      this.handleNumber(conf, type, valueIndexOffset, defaultValue);
    }
  }

  /**
   * After converting JAN-DEC, SUN-SAT only 0-9 * , / - are allowed, throw if anything else pops up
   * @throws On error
   */
  private throwAtIllegalCharacters(parts: string[], written: string[]) {
    for (let i = 0; i < parts.length; i++) {
      const reValidCron = (i === 3)
        ? /[^/*0-9,\-WwLl]+/ // Day-of-month: allow W and L modifiers (case-insensitive)
        : (i === 5 ? /[^/*0-9,\-#Ll]+/ : /[^/*0-9,\-]+/); // Day-of-week: allow # and L modifiers (case-insensitive)
      if (reValidCron.test(parts[i])) {
        throw withField(
          new TypeError(
            "CronPattern: configuration entry " + i + " (" + parts[i] +
              ") contains illegal characters.",
          ),
          i,
          written,
        );
      }
    }
  }

  /**
   * Nothing but a number, potentially with a modifier, left - handle that
   *
   * @param conf Current part, expected to be a number, as a string
   * @param type One of "seconds", "minutes" etc
   * @param valueIndexOffset -1 for day of month, and month, as they start at 1. 0 for seconds, hours, minutes
   */
  private handleNumber(
    conf: string,
    type: CronPatternPart,
    valueIndexOffset: number,
    defaultValue: number,
  ) {
    // Check for existence of a nth-modifier
    const result = this.extractNth(conf, type);

    // Check for existence of a nearest weekday modifier
    const nearestWeekdayModifier = conf.toUpperCase().includes("W");
    if (type !== "day" && nearestWeekdayModifier) {
      throw new TypeError(
        "CronPattern: Nearest weekday modifier (W) only allowed in day-of-month.",
      );
    }
    // - actually change type to nearestWeekdays if the W modifier exists
    if (nearestWeekdayModifier) {
      type = "nearestWeekdays";
    }

    // Nothing but digits, and for a nearest weekday a W after them
    const digits = nearestWeekdayModifier ? result[0].replace(/W$/i, "") : result[0];
    const i = CronPattern.toNumber(digits) + valueIndexOffset;

    if (isNaN(i)) {
      const field = type === "nearestWeekdays" ? "day" : type;
      throw new TypeError("CronPattern: " + field + " is not a number: '" + conf + "'");
    }

    this.setPart(type, i, result[1] || defaultValue);
  }

  /**
   * Validate and normalize an index for a specific part of the CronPattern.
   *
   * @param part The specific part of the CronPattern, e.g., "second", "minute", etc.
   * @param index The index to validate.
   * @returns The normalized index (dayOfWeek 7 -> 0 when not using alternativeWeekdays).
   */
  private validatePartIndex(part: CronPatternPart, index: number): number {
    // Special handling for dayOfWeek
    if (part === "dayOfWeek") {
      // SUN can both be 7 and 0, normalize to 0 here. Not in Quartz mode, where 7 is SAT and
      // index 7 comes from an 8.
      if (index === 7 && !this.alternativeWeekdays) index = 0;
      if (index < 0 || index > 6) {
        throw new RangeError("CronPattern: Invalid value for " + this.writtenValue(part, index));
      }
      return index;
    }

    // Validate the value for the specified part.
    if (part === "second" || part === "minute") {
      if (index < 0 || index >= 60) {
        throw new RangeError("CronPattern: Invalid value for " + this.writtenValue(part, index));
      }
    } else if (part === "hour") {
      if (index < 0 || index >= 24) {
        throw new RangeError("CronPattern: Invalid value for " + this.writtenValue(part, index));
      }
    } else if (part === "day" || part === "nearestWeekdays") {
      if (index < 0 || index >= 31) {
        throw new RangeError("CronPattern: Invalid value for " + this.writtenValue(part, index));
      }
    } else if (part === "month") {
      if (index < 0 || index >= 12) {
        throw new RangeError("CronPattern: Invalid value for " + this.writtenValue(part, index));
      }
    } else if (part === "year") {
      // OCPS 1.2/1.4: Year field with recommended range 1-9999
      if (index < 1 || index >= 10000) {
        throw new RangeError(
          "CronPattern: Invalid value for " + this.writtenValue(part, index) +
            " (supported range: 1-9999)",
        );
      }
    }

    return index;
  }

  /**
   * The field name and value of an index as written in the pattern, for an error message. Day of
   * month and month count from 1 in a pattern, and so do weekdays with alternativeWeekdays.
   *
   * @param part The part the index belongs to
   * @param index The index, after the offset of the part
   * @returns Field name and value, such as "day: 32" or "day: 32W"
   */
  private writtenValue(part: CronPatternPart, index: number): string {
    switch (part) {
      case "day":
      case "month":
        return part + ": " + (index + 1);
      case "nearestWeekdays":
        return "day: " + (index + 1) + "W";
      case "dayOfWeek":
        return part + ": " + (this.alternativeWeekdays ? index + 1 : index);
      default:
        return part + ": " + index;
    }
  }

  /**
   * Set a specific value for a specific part of the CronPattern.
   *
   * @param part The specific part of the CronPattern, e.g., "second", "minute", etc.
   * @param index The index to modify.
   * @param value The value to set, typically 0 or 1, in case of "nth weekday" it will be the weekday number used for further processing
   */
  private setPart(part: CronPatternPart, index: number, value: number | string) {
    // Ensure the part exists in our CronPattern.
    if (!Object.prototype.hasOwnProperty.call(this, part)) {
      throw new TypeError("CronPattern: Invalid part specified: " + part);
    }

    const normalizedIndex = this.validatePartIndex(part, index);
    if (part === "dayOfWeek") {
      this.setNthWeekdayOfMonth(normalizedIndex, value);
      return;
    }

    // Set the value for the specific part and index.
    this[part][normalizedIndex] = value as number;
  }

  /**
   * Read a number that is nothing but digits. parseInt stops at the first other character, so it
   * would read "15W5" as 15 and "3*" as 3.
   *
   * @param text - The text of the number
   * @returns The number, or NaN if there is more than digits
   * @private
   */
  private static toNumber(text: string): number {
    return /^\d+$/.test(text) ? parseInt(text, 10) : NaN;
  }

  /**
   * Validates that a parsed number is not NaN.
   * Throws a TypeError with a descriptive message if the value is NaN.
   *
   * @param value - The value to validate
   * @param errorMessage - The error message to throw if validation fails
   * @throws {TypeError} If the value is NaN
   * @private
   */
  private validateNotNaN(value: number, errorMessage: string): void {
    if (isNaN(value)) {
      throw new TypeError(errorMessage);
    }
  }

  /**
   * Validates that a range is valid (lower <= upper) and that steps are within part bounds.
   *
   * @param lower - Lower bound of range
   * @param upper - Upper bound of range
   * @param steps - Optional step value to validate
   * @param type - The type of pattern part being validated
   * @param conf - The original configuration string for error messages
   * @throws {TypeError} If validation fails
   * @private
   */
  private validateRange(
    lower: number,
    upper: number,
    steps: number | undefined,
    type: CronPatternPart,
    conf: string,
  ): void {
    if (lower > upper) {
      throw new TypeError("CronPattern: From value is larger than to value: '" + conf + "'");
    }

    if (steps !== undefined) {
      if (steps === 0) {
        throw new TypeError("CronPattern: Syntax error, illegal stepping: 0");
      }
      // Year array has index 0 unused (OCPS 1.2: valid years 1-9999)
      const maxSteps = type === "year" ? this[type].length - 1 : this[type].length;
      if (steps > maxSteps) {
        throw new TypeError(
          "CronPattern: Syntax error, steps cannot be greater than maximum value of part (" +
            maxSteps + ")",
        );
      }
    }
  }

  /**
   * With alternativeWeekdays, a day-of-week range whose end is before its start wraps around the
   * week, as in Quartz and croner-rust: SAT-SUN (7-1) is Saturday and Sunday, FRI-MON is Friday
   * to Monday. Standard mode does not wrap, and such a range throws there.
   *
   * @param lower - Lower bound of range, after the offset (0-6 for weekdays)
   * @param upper - Upper bound of range, after the offset
   * @param type - The type of pattern part
   * @returns The upper bound to step to: upper + 7 for a range that wraps, else upper
   * @private
   */
  private rangeEnd(lower: number, upper: number, type: CronPatternPart): number {
    if (
      type === "dayOfWeek" && this.alternativeWeekdays && lower > upper &&
      lower >= 0 && lower <= 6 && upper >= 0 && upper <= 6
    ) {
      return upper + 7;
    }
    return upper;
  }

  /**
   * Take care of ranges with stepping (e.g. 3-23/5)
   *
   * @param conf Current part, expected to be a string like 3-23/5
   * @param type One of "seconds", "minutes" etc
   * @param valueIndexOffset -1 for day of month, and month, as they start at 1. 0 for seconds, hours, minutes
   */
  private handleRangeWithStepping(
    conf: string,
    type: CronPatternPart,
    valueIndexOffset: number,
    defaultValue: number,
  ) {
    if (conf.toUpperCase().includes("W")) {
      throw new TypeError("CronPattern: Syntax error, W is not allowed in ranges with stepping.");
    }

    const result = this.extractNth(conf, type);

    const matches = result[0].match(/^(\d+)-(\d+)\/(\d+)$/);

    if (matches === null) {
      throw new TypeError("CronPattern: Syntax error, illegal range with stepping: '" + conf + "'");
    }

    const [, lowerMatch, upperMatch, stepMatch] = matches;

    const lower = parseInt(lowerMatch, 10) + valueIndexOffset;
    const upper = parseInt(upperMatch, 10) + valueIndexOffset;
    const steps = parseInt(stepMatch, 10);

    this.validateNotNaN(lower, "CronPattern: Syntax error, illegal lower range (NaN)");
    this.validateNotNaN(upper, "CronPattern: Syntax error, illegal upper range (NaN)");
    this.validateNotNaN(steps, "CronPattern: Syntax error, illegal stepping: (NaN)");

    const end = this.rangeEnd(lower, upper, type);
    this.validateRange(lower, end, steps, type, conf);
    this.validatePartIndex(type, lower);
    this.validatePartIndex(type, upper);

    for (let i = lower; i <= end; i += steps) {
      this.setPart(type, end > upper ? i % 7 : i, result[1] || defaultValue);
    }
  }

  /*
   * Break out nth weekday (#) or last occurrence (L) if exists
   * - only allow if type is dayOfWeek
   */
  private extractNth(conf: string, type: string): [string, string | undefined] {
    let rest = conf;
    let nth;
    if (rest.includes("#")) {
      if (type !== "dayOfWeek") {
        throw new Error("CronPattern: nth (#) only allowed in day-of-week field");
      }
      const pieces = rest.split("#");
      if (pieces.length !== 2 || pieces[1] === "") {
        throw new TypeError("CronPattern: Syntax error, illegal nth weekday: '" + conf + "'");
      }
      rest = pieces[0];
      nth = pieces[1];
    } else if (rest.toUpperCase().endsWith("L")) {
      // Handle "L" suffix without "#" (e.g., "5L" or "FRIL")
      if (type !== "dayOfWeek") {
        throw new Error(
          "CronPattern: L modifier only allowed in day-of-week field (use L alone for day-of-month)",
        );
      }
      nth = "L";
      rest = rest.slice(0, -1); // Remove the "L" suffix
    }
    return [rest, nth];
  }

  /**
   * Take care of ranges (e.g. 1-20)
   *
   * @param conf - Current part, expected to be a string like 1-20, can contain L for last
   * @param type - One of "seconds", "minutes" etc
   * @param valueIndexOffset - -1 for day of month, and month, as they start at 1. 0 for seconds, hours, minutes
   */
  private handleRange(
    conf: string,
    type: CronPatternPart,
    valueIndexOffset: number,
    defaultValue: number,
  ) {
    if (conf.toUpperCase().includes("W")) {
      throw new TypeError("CronPattern: Syntax error, W is not allowed in a range.");
    }

    const result = this.extractNth(conf, type);

    const split = result[0].split("-");

    if (split.length !== 2) {
      throw new TypeError("CronPattern: Syntax error, illegal range: '" + conf + "'");
    }

    const lower = CronPattern.toNumber(split[0]) + valueIndexOffset,
      upper = CronPattern.toNumber(split[1]) + valueIndexOffset;

    this.validateNotNaN(lower, "CronPattern: Syntax error, illegal lower range (NaN)");
    this.validateNotNaN(upper, "CronPattern: Syntax error, illegal upper range (NaN)");

    const end = this.rangeEnd(lower, upper, type);
    this.validateRange(lower, end, undefined, type, conf);

    for (let i = lower; i <= end; i++) {
      this.setPart(type, end > upper ? i % 7 : i, result[1] || defaultValue);
    }
  }

  /**
   * Handle stepping (e.g. * / 14)
   *
   * @param conf Current part, expected to be a string like * /20 (without the space)
   * @param type One of "seconds", "minutes" etc
   */
  private handleStepping(
    conf: string,
    type: CronPatternPart,
    _valueIndexOffset: number,
    defaultValue: number,
  ) {
    if (conf.toUpperCase().includes("W")) {
      throw new TypeError("CronPattern: Syntax error, W is not allowed in parts with stepping.");
    }
    const result = this.extractNth(conf, type);

    const split = result[0].split("/");

    if (split.length !== 2) {
      throw new TypeError("CronPattern: Syntax error, illegal stepping: '" + conf + "'");
    }

    // OCPS: Strict range parsing - disallow numeric/step format (e.g., 0/10, 30/30) and empty prefix (/10)
    // Only allow wildcard (*/10) or range (0-59/10) formats unless sloppyRanges is enabled
    if (!this.sloppyRanges) {
      // Reject patterns with empty prefix like /10
      if (split[0] === "") {
        throw new TypeError(
          "CronPattern: Syntax error, stepping with missing prefix ('" + conf +
            "') is not allowed. Use wildcard (*/step) or range (min-max/step) instead.",
        );
      }
      // Reject patterns with numeric prefix like 0/10, 30/30
      if (split[0] !== "*") {
        throw new TypeError(
          "CronPattern: Syntax error, stepping with numeric prefix ('" + conf +
            "') is not allowed. Use wildcard (*/step) or range (min-max/step) instead.",
        );
      }
    } else {
      // In sloppy mode, inject missing asterisk (/3 instead of */3) for backward compatibility
      if (split[0] === "") {
        split[0] = "*";
      }
    }

    const isWildcard = split[0] === "*";
    let start = 0;
    if (!isWildcard) {
      start = CronPattern.toNumber(split[0]) + _valueIndexOffset;
      this.validateNotNaN(start, "CronPattern: Syntax error, illegal stepping start (NaN)");
    }

    const steps = CronPattern.toNumber(split[1]);

    this.validateNotNaN(steps, "CronPattern: Syntax error, illegal stepping: (NaN)");
    this.validateRange(0, this[type].length - 1, steps, type, conf);

    if (isWildcard) {
      // There is no year 0 (OCPS 1.2: years 1-9999), so */step starts at `steps`
      if (type === "year") start = steps;
    } else {
      // 7 is Sunday at the end of the week (as in 5-7/2 and croner-rust): 7/n is Sunday only
      if (type === "dayOfWeek" && !this.alternativeWeekdays && start === 7) {
        this.setPart(type, 7, result[1] || defaultValue);
        return;
      }
      start = this.validatePartIndex(type, start);
    }

    for (let i = start; i < this[type].length; i += steps) {
      this.setPart(type, i, result[1] || defaultValue);
    }
  }

  /**
   * Replace alpha names (day/month) with numeric values using a mapping. A name has to stand
   * alone, or SUN6 would be read as 6 and JANFEB as 12.
   *
   * @param conf Current part, expected to be a string that might contain alpha names.
   * @param mapping Object mapping names to their numeric string replacements.
   * @returns Conf with alpha names replaced by numbers.
   * @throws If a name is next to a letter or a digit, or follows a slash or a hash. Only an L, a
   * hyphen, a comma, a slash or a hash can follow a name, as in FRIL, MON-FRI/2 or FRI#2.
   */
  private replaceAlpha(conf: string, mapping: Record<string, string>): string {
    let result = conf;
    for (const [name, value] of Object.entries(mapping)) {
      result = result.replace(new RegExp(name, "gi"), (match, offset: number, whole: string) => {
        // The name has three letters, the match of "-sun" also has the hyphen in front of them
        const start = offset + match.length - 3;
        const before = whole.charAt(start - 1);
        const after = whole.charAt(start + 3);
        if (/[a-z\d/#]/i.test(before) || /[a-km-z\d]/i.test(after)) {
          throw new TypeError(
            `CronPattern: Syntax error, a month or day name has to stand alone ('${conf}').`,
          );
        }
        // SUN-SUN is Sunday only, not 0-7
        if (match.charAt(0) === "-" && /(^|[^a-z\d])sun$/i.test(whole.slice(0, offset))) {
          return "-0";
        }
        return value;
      });
    }
    return result;
  }

  /**
   * Day names to day-of-week numbers. Names are replaced in this order, so "-sun" must come
   * before "sun". replaceAlpha turns SUN-SUN into 0-0 only while the first SUN is still text.
   * @private
   */
  private static DAY_NAMES: Record<string, string> = {
    "-sun": "-7", // choose 7 if sunday is the upper value of a range because the upper value must not be smaller than the lower value; preserve the hyphen
    "sun": "0",
    "mon": "1",
    "tue": "2",
    "wed": "3",
    "thu": "4",
    "fri": "5",
    "sat": "6",
  };

  private static DAY_NAMES_QUARTZ: Record<string, string> = {
    "sun": "1",
    "mon": "2",
    "tue": "3",
    "wed": "4",
    "thu": "5",
    "fri": "6",
    "sat": "7",
  };

  private static MONTH_NAMES: Record<string, string> = {
    "jan": "1",
    "feb": "2",
    "mar": "3",
    "apr": "4",
    "may": "5",
    "jun": "6",
    "jul": "7",
    "aug": "8",
    "sep": "9",
    "oct": "10",
    "nov": "11",
    "dec": "12",
  };

  /**
   * Map of cron nickname patterns to their equivalent cron expressions.
   * @private
   */
  private static NICKNAME_MAP: Record<string, string> = {
    "@yearly": "0 0 1 1 *",
    "@annually": "0 0 1 1 *",
    "@monthly": "0 0 1 * *",
    "@weekly": "0 0 * * SUN",
    "@daily": "0 0 * * *",
    "@midnight": "0 0 * * *",
    "@hourly": "0 * * * *",
  };

  /**
   * Replace nicknames with actual cron patterns
   *
   * @param pattern Pattern, may contain nicknames, or not
   *
   * @returns Pattern, with cron expression insted of nicknames
   */
  private handleNicknames(pattern: string): string {
    // Replace textual representations of pattern
    const cleanPattern = pattern.trim().toLowerCase();
    if (cleanPattern === "@reboot") {
      // OCPS 1.1: @reboot is event-based, not time-based
      // It should be parsed successfully but handled specially at runtime
      throw new TypeError(
        "CronPattern: @reboot is not supported in this environment. " +
          "This is an event-based trigger that requires system startup detection.",
      );
    }
    return CronPattern.NICKNAME_MAP[cleanPattern] || pattern;
  }

  /**
   * Handle the nth weekday of the month logic using hash sign (e.g. FRI#2 for the second Friday of the month)
   *
   * @param index Weekday, example: 5 for friday
   * @param nthWeekday bitmask, 2 (0x00010) for 2nd friday, 31 (ANY_OCCURRENCE, 0b100000) for any day
   */
  private setNthWeekdayOfMonth(index: number, nthWeekday: number | string) {
    if (typeof nthWeekday !== "number" && nthWeekday.toUpperCase() === "L") {
      this["dayOfWeek"][index] = this["dayOfWeek"][index] | LAST_OCCURRENCE;
    } else if (nthWeekday === ANY_OCCURRENCE) {
      this["dayOfWeek"][index] = ANY_OCCURRENCE;
    } else if (nthWeekday as number < 6 && nthWeekday as number > 0) {
      this["dayOfWeek"][index] = this["dayOfWeek"][index] |
        OCCURRENCE_BITMASKS[nthWeekday as number - 1];
    } else {
      throw new TypeError(
        `CronPattern: nth weekday out of range, should be 1-5 or L. Value: ${nthWeekday}, Type: ${typeof nthWeekday}`,
      );
    }
  }
}

export { type CronField, type CronFixedTimeRule, type CronMode, CronPattern };
