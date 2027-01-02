# Changelog

All notable changes to Croner will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/), and this project
adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Fixed

- With `interval` and no `startAt`, a sub-second run start (such as a late timer or manual
  `trigger()`) in the local timezone or with `utcOffset` could collide with a later whole-second
  run in cycle detection and skip to the wrong next run (#627).
- Hourly jobs could skip runs when the clock went back more than three hours, as in
  Pacific/Kwajalein in 1969 (#616).
- With `interval` and no `startAt`, a job in a named timezone could skip a run due just as a
  previous callback returned. It now runs as it does with a fixed UTC offset (#620).
- `previousRuns()`, `nextRun()`, and `match()` could emit or accept dates outside the supported
  1-9999 year range, or bypass explicit year constraints, when a timezone, `utcOffset`, or
  `dayOffset` shifted the wall clock past year 9999 or before year 1 (#614).
- Bundlers that use the legacy `browser` package field, such as Parcel, Browserify and older
  React Native (Metro), loaded the standalone browser script and got no `Cron` export. The field
  is removed, so they load the module or CommonJS entry. `exports` and the script tag URLs are
  unchanged (#621).

### Contributors

Thanks to @404rez (#616) and @Sqhao-O (#614) for their first contributions, and to @daTuzzo (#620),
@salfetka-gold (#621) and @Daniel-Kim-Grata (#627) for more fixes.

## [11.2.2] - 2027-01-01

### Changed

- `maxRuns` is validated: it must be a non-negative integer or `Infinity`, and anything else
  throws `CronOptions: maxRuns must be a non-negative integer or Infinity.`, also from
  `Cron.validate()`. Before, `NaN` and strings such as `"5abc"` meant no limit, a negative number,
  `null` or `""` meant no runs, and a fraction such as `1.5` allowed one run more. A numeric string
  such as `"2"` is still accepted.
- A job uses about 3 kB of memory instead of about 83 kB. Each pattern held its own array of
  10000 years. Patterns with a wildcard year, which is all patterns of five or six fields, now
  share one array, which is frozen: `pattern.year` of such a pattern can no longer be written
  to (#583).

### Fixed

- `isRunning()` on a one-off job could return false while an overdue timer was still pending (#612).
- With `interval` and no `startAt`, `previousRuns()` could return a run moved out of a DST gap that
  was up to a second too close to a reference with milliseconds (#610).
- With `interval` and no `startAt`, a skipped run could fire after the clock stepped back if
  `nextRun()` was called while the clock was ahead (#594).
- With `interval` and no `startAt`, `nextRun()` can skip replaying missed runs after a clock
  jump when a recent gap between matches determines the next run (#591, #592).
- With `interval`, finding the runs after a long time, as `nextRun()` does after a clock jump
  and `previousRuns()` does with `startAt`, also skips ahead when every minute, or every minute
  and hour, matches. Patterns that match often no longer walk every run of the
  day (#591, #564, #593).
- With `interval` and no `startAt`, a late start could let a run skipped by `pause()` or
  `protect` fire as soon as the job resumed or was no longer busy (#588).
- With `startAt` and `interval`, `isRunning()` could return false after a late run even though
  the next run was scheduled (#582).
- A one-off job with both `startAt` and `interval` could fire immediately even when it was more
  than a second overdue and `allowPast` was false (#577).
- With `interval` and no `startAt`, `previousRuns()` could skip runs just before `stopAt` when the
  reference was later. The interval is now counted from the supplied reference (#578).
- ISO strings without an offset that include surrounding whitespace (such as `" 2026-03-08 02:30:00 "`)
  now preserve their wall-clock time instead of falling back to the host timezone, avoiding a
  one-hour shift when the time falls inside a host DST gap (#574).
- `new CronDate(cronDate, tz)` ignored the target timezone or UTC offset and kept the input
  `CronDate`'s timezone instead. Passing a different `tz` now converts the date to that timezone
  or offset while preserving milliseconds; omitting `tz` still copies the original timezone (#573).
- With `startAt` and `interval`, `nextRun()`, `nextRuns(n)`, `enumerate()` and `msToNext()` without
  a date gave a run that the scheduler skips because it is too close to a manual `trigger()`: with a
  run every other Friday and a `trigger()` the day before one, `nextRun()` gave that Friday, while
  the job ran two weeks later. They now give the run after it (#568).
- With `startAt` and `interval`, a run that started a second or more late made the job skip the next
  one: with a run every other Friday, four weeks passed. The interval now counts from when the run
  was due. The next run can start less than `interval` seconds after a late one (#569, #572).
- With `interval` but no `startAt`, `nextRun()` gave a later time than the job ran at after runs
  were skipped by `pause()` or `protect`. The skipped times now count as runs in both, as they do
  with `startAt`. After a pause or clock jump of more than 31 days with at least one missed run,
  or with more skipped runs than can be counted quickly, the interval counts from the current
  time instead, as before (#572, #597, #602).
- With `interval` but no `startAt`, a job stood still when the clock was set back, until the clock
  had passed the last run again. It now runs at the next match (#572).
- A job without `interval` could skip runs or stand still after the clock was set back while it was
  paused, blocked by `protect` or just after `trigger()`, as it kept waiting for the run it had
  planned before the step. It now runs at the next match.
- `previousRun()` went back to an earlier run when runs overlapped and the earlier one finished
  last: with runs started at 12:00 and 12:01, it gave 12:01 and then 12:00 once the first run was
  done. It now stays at 12:01 (#579).
- A one-off job with `protect` checked again without a delay while a manual `trigger()` was running
  at its time, and called the `protect` callback hundreds of times a second. It now checks once a
  second (#596).
- A paused one-off job that was due at the exact millisecond it was scheduled checked again without
  a delay. It now waits a second between checks, as when it is overdue (#599).
- With a named `timezone`, a one-off job created less than a second after its date could be dropped
  without running. How late it is was counted from the start of the second its date is in, so a date
  at `12:00:00.900` was already too old at `12:00:01.001`. It now counts from the date as
  given (#603).
- With `interval` and no `startAt`, after a clock jump of just over 31 days while paused or blocked
  by `protect`, the job could run earlier than `nextRun()` had reported (#604).

### Documentation

- Corrected the README for `startAt` with `interval`. A matching `startAt` is included.
  The interval counts from the first match (#494, #570).

### Contributors

Thanks to @pacocartones (#568), @cosmoh8sgrass (#573), @ZhenyangZent (#574), @dholakashyap (#603)
and @daTuzzo (#610, #612) for their first contributions, to @salfetka-gold (#570, #577, #578, #582,
#588, #592, #594, #602, #604) and @FayazNoor (#579, #596) for more fixes, and to @salfetka-gold for
reporting #591.

## [11.2.1] - 2026-12-24

### Changed

- Internal clean-up of the source, with no change in behavior: shared helpers instead of
  duplicated code, table-driven pattern validation, and dead code removed. `isNthWeekdayOfMonth`
  computes the occurrence instead of counting day by day.
- With `startAt` and `interval`, `previousRuns()`, `nextRun(date)` and the other methods that
  take a date find the runs since `startAt` faster, with the same results. They went through every
  run since `startAt`, about 4-8 seconds for a year of 5-minute runs. Where the pattern matches
  the same times every day or every week, they now skip the days that repeat, except around DST
  changes, and take about 0.4 seconds. Patterns that depend on the date, such as `0 0 1 * *`, are
  walked as before (#553).

### Fixed

- Changing a `Date` returned by `enumerate().next()` no longer makes the iterator repeat or skip
  runs. For example, setting a noon run to midnight could return the same noon run again (#561).
- When scheduling a named job in the constructor fails, for example with an invalid timezone,
  the job no longer stays in `scheduledJobs`. The same name can be used for a retry (#549).
- A one-off date in the same second as a fractional `startAt` could be returned repeatedly by
  `nextRuns()` and `enumerate()`. `nextRun()` and `msToNext()` now also return `null` for a
  reference at or after that date. In a named timezone, a whole-second run before `startAt`
  is excluded in both directions (#547).
- `Cron.validate()` returned `{ valid: true }` for options that are not an object, such as a
  timezone string (`Cron.validate("* * * * *", "Europe/Stockholm")`), a number or a boolean,
  which `new Cron()` rejects. It now returns `{ valid: false, message }` with the constructor's
  message (#524).
- `describe()` called a step that does not divide its field evenly a constant interval: `*/21`
  minutes was "At every 21 minutes." although the job runs at minutes 0, 21 and 42, so the gap
  from :42 to the next :00 is 18 minutes. Such steps for seconds, minutes, hours and months now
  list the values, "At minute 0, 21, and 42 past every hour." (#529).
- With `startAt` and `interval`, `nextRun(date)`, `nextRuns(n, date)`, `msToNext(date)` and
  `enumerate(date)` counted the interval from the given date, as if it were a run, and returned
  times the job never runs at: with runs at 01:00, 03:00 and 05:00, `nextRun()` from 02:00 gave
  04:00. They now count from the last run on the `startAt` grid at or before the date, as the
  scheduler does, and give 03:00. Without `startAt` nothing changes (#527, #534).
- A one-off date later in the same second as `stopAt` still ran, although `stopAt` is exclusive:
  with `stopAt` at `12:00:00.300Z`, a job for `12:00:00.700Z` was returned by `nextRun()` and
  `previousRuns()` and ran. A one-off date is now compared with `stopAt` as given, as it already
  is with `startAt` (#541).
- With `interval` and no `startAt`, `nextRun()` and `msToNext()` without a date counted the
  interval from now instead of from the last run, so on a running job they gave a later time than
  the job runs at, and `msToNext()` never went below the interval: with `interval: 5` and a run at
  12:00:00, `nextRun()` at 12:00:02 gave 12:00:07 while the job ran at 12:00:05, and `nextRuns(1)`
  gave 12:00:05. They now count from the last run, as the scheduler does (#542).
- `nextRuns(n)` without a date started from the last run instead of from now, so after a pause
  or a long run with `protect` it listed times that had already passed: a job that runs every minute
  and last ran at 12:00 gave 12:01, 12:02 and 12:03 at 12:30, while `nextRun()` gave 12:31. It now
  starts from now, like `nextRun()` and `enumerate()` (#543).
- With `startAt` and `interval`, `previousRuns()` counted the interval back from the reference and
  returned times the job never ran at: with runs at 01:00, 03:00, 05:00 and 07:00, it gave 06:00,
  04:00 and 02:00 from 08:30, and left out 07:00 from 07:30. It now returns the runs counted from
  `startAt`, as `nextRun()` does. Without `startAt` nothing changes (#550).
- With `interval`, a run started by `trigger()` did not delay a scheduled run that was less than 30
  seconds away, so the two could be closer than the interval: with `interval: 10` and a `trigger()`
  7 seconds after a run, the next run came 3 seconds later, while `nextRun()` said 10. The interval
  now counts from the manual run right away, as it already did for a run further away (#551).
- `describe()` listed every day when the day-of-month or day-of-week field was written as a full
  range: `0 0 1-31 * *` read "At 00:00, on day 1-31." and `0 0 * * 0-6` named all seven weekdays.
  Both now read "At 00:00." like `*`. Under the default OR logic a full range also makes the other
  day field irrelevant, so `0 0 15 * 0-6` reads "At 00:00."; with `domAndDow` it still reads
  "At 00:00, on day 15." (#555).
- An ISO 8601 string with an expanded year and no UTC offset, such as `+002026-01-01T12:00:00`,
  was read as an exact instant in the host timezone instead of wall clock time in the timezone
  or UTC offset of the job, because the hyphens of the date were taken for an offset. It now
  reads like `2026-01-01T12:00:00` does. The same goes for a date without a time given as
  `startAt`, such as `+002026-01-01`, which started the job at 09:00 in Asia/Tokyo instead of
  00:00 (#558).

### Documentation

- The README says that with `interval` and no `startAt`, the date passed to `nextRun()`,
  `nextRuns()`, `msToNext()` and `enumerate()` counts as the previous run, so the next run is at
  least `interval` seconds after it (#527).

### Known issues

- With `startAt` and `interval`, `previousRuns()` now walks the runs since `startAt` (#550). For a
  pattern that runs every second in a named timezone this can take minutes when `startAt` is far
  back. `nextRun()` and the scheduler already had the same cost in 11.2.0 (#564).

### Contributors

Thanks to @FayazNoor (#541, #542, #543, #550, #551), @JonathaCosta10 (#524), @phatstraws (#533),
@hussain301 (#534), @Daniel-Kim-Grata (#547), @rajvveer (#549), @akshaytheflash (#556),
@baimocn (#558) and @salfetka-gold (#561) for their first contributions, and to @Abdodiab2005 for
reporting #555.

## [11.2.0] - 2026-12-17

### Added

- `Cron.validate(pattern, options)` checks a pattern without creating a job (#489). It reads the
  pattern (or a one-off date, as a string or a `Date`) and options as `new Cron()` does, also
  checks the timezone, never throws and leaves `scheduledJobs` as it is. It returns
  `{ valid: true }`, or `{ valid: false, message }` with the message `new Cron()` throws, plus
  `field` and `value` when the error is about one field. The result types are exported as
  `CronValidation` and `CronField`.
- Errors thrown by `new Cron()` for an invalid pattern have `field` and `value` when they are about
  one field, e.g. `field: "minute"` and `value: "61"` for `61 * * * *`. The error classes are
  unchanged.

### Changed

- Completed jobs (one-off jobs after firing, jobs whose `maxRuns` are exhausted, or jobs past
  `stopAt`) are now automatically stopped and removed from `scheduledJobs`. In the final run,
  `isStopped()` returns `true` once the callback has awaited something (it is still `false` in the
  synchronous part), and a one-off job created with a past date is stopped on creation (#485).
  The name of a completed job can be used again, so code that looks a job up in `scheduledJobs`
  before creating it by name will create and run it again.

### Removed

- The Lume documentation site in `docs/` and its GitHub Pages workflow. The site at
  [croner.56k.guru](https://croner.56k.guru) is now built from
  [Hexagon/croner-site](https://github.com/Hexagon/croner-site).

### Fixed

- Stepping now caps year steps at `9999` (also on stepped ranges, matching the other fields)
  instead of `10000`, and validates numeric stepping starts under `sloppyRanges: true`. Patterns
  that previously ran now throw (`TypeError` for `2025-2030/10000` which matched 2025 and
  sloppy `2025/10000`; `RangeError` for `1,60/5` which ran on minute 1 and year `0/2` which
  matched even years), and `Cron.validate()` reports them as invalid. In standard mode, `7/2`
  now matches Sunday only (consistent with `5-7/2`).
- A job paused or blocked by `protect` over a scheduled run could fire off-pattern when the
  timer woke up 30 seconds later. This could also happen after a late run with `startAt` and
  `interval`. The timer now checks both the next match and the minimum interval (#513).
- A scheduled job with an `interval` longer than 30 seconds and no `startAt` ran late, at the
  first 30-second timer wakeup after its run time: `interval: 31` or `45` ran every 60 seconds,
  and `interval: 75` every 90, while `nextRuns()` showed the right times. The timer waits at most
  30 seconds, and on each early wakeup the wait was counted again from the current time instead
  of from the previous run. The job now waits for the run counted from the previous run (#510).
- `previousRuns()` listed the date of a one-off job before `startAt`, although the job never runs
  and `nextRun()` returns `null` for it. Such a date is now left out of `previousRuns()`.
- `nextRun()`, `nextRuns()`, `enumerate()` and the scheduler found no run in year 3000 or later
  for a pattern without a year field: `0 0 1 1 *` returned `null` from June 2999, while
  `previousRuns()`, `match()` and a pattern with a year field work up to year 9999. Years 1-9999
  are supported. A search without a year field still ends 400 years after the reference.
- The Swedish `describe()` phrases wrote every step ordinal with ":e", so `0 */2 * * *` read "var
  2:e timme". Ordinals ending in 1 or 2 now take ":a" (2:a, 21:a, 22:a), except 11:e and 12:e.
- An ISO 8601 string with a day past the end of its month was rolled over into the next month
  instead of throwing: `new Cron("2026-02-30T09:00:00")` ran on 2 March, and a `startAt` of
  `2026-04-31T00:00:00` became 1 May. The day is now checked against the length of its month, with
  leap years, as RFC 3339 requires. A one-off job, `startAt`, `stopAt` and the date arguments of
  `nextRun()`, `nextRuns()`, `previousRuns()`, `msToNext()` and `match()` now throw for such a
  date, an iterator from `enumerate()` throws on its first `next()` or `peek()`, and
  `Cron.validate()` reports it as invalid.
- `dayOffset` moved each run by `dayOffset` × 24 hours instead of calendar days, so runs were an
  hour off when the move crossed a DST change. Around a spring-forward day one day got two runs
  and the next day none: `0 0 * * *` in `Europe/Stockholm` with `dayOffset: -1` ran at 00:00 and
  23:00 on 29 March 2025, and not on 30 March. The job now runs at the same wall clock time,
  `dayOffset` calendar days from the match, and the DST rules apply on the day it runs: a
  fixed-time job in a gap runs at the end of the gap, interval jobs skip times in a gap, and a
  repeated time runs once (fixed-time) or on both occurrences (interval). One-off dates move the
  same way. `match()` still tests the pattern itself (#499).
- Calling `schedule()` on a job that already had a pending timer (such as re-calling `schedule()`,
  calling `schedule(fn)` after `schedule()`, or calling `schedule()` inside the job callback)
  overwrote the stored timer handle without clearing the previous timer, leaking an uncancelable
  timer that could double-fire callbacks, exceed `maxRuns`, and still run after `stop()`.
  `_schedule()` now clears any existing pending timer before arming a new one, and `_checkTrigger()`
  returns immediately if the job has been stopped.
- `isBusy()` returned `false` as soon as one of two overlapping runs finished, while the other
  was still running. Runs overlap when `protect` is off, or when `trigger()` is called during a run.
  With `protect: true`, a scheduled run then started while the longer run was still going. The job
  now counts its running runs.
- With `interval` and a `startAt` in the past, every search for the next run without a reference,
  such as `nextRun()`, `msToNext()` and each trigger, walked all runs since `startAt` again. The
  time grew as the job ran: a job with `* * * * * *`, `interval: 2` and a `startAt` 30 days ago
  blocked the event loop for seconds on every run. The search now continues from the last run it
  found, so only the first one walks all runs since `startAt`.
- Stepped ranges (`start-end/step`) with an end outside the field were accepted when the step
  never reached the end. OCPS 1.0 requires every value to be within the field's range, so they now
  throw a `RangeError` when the job is created: `1-60/10 * * * *` (minute 60), `0 1-24/2 * * *`
  (hour 24), `0 0 * * 0-8/3` (day of week 8), `50-99/55 * * * *` and
  `0 0 0 1 1 * 9999-10005/10`. Use the field's maximum instead (`1-59/10`, `1-23/2`). Sunday as
  `7` in standard mode (`5-7/3`) and wrapped `alternativeWeekdays` ranges (`SAT-SUN/2`) are
  unchanged.
- With `interval` and a `startAt` in the future, the first run was at `startAt` even when the
  pattern does not match it: `0 0 12 * * *` with `interval: 3600` and `startAt` at 10:30 ran at
  10:30. This applied to the scheduler, `nextRun()`, `nextRuns()`, `msToNext()` and
  `enumerate()` without a start date. Once `startAt` had passed, the interval counted from
  `startAt` instead: `0 0 * * * *` with `interval: 7200` and `startAt` at 10:30 ran first at 13:00
  when the next run was found between 10:30 and 11:00, and so did `nextRun()` from a date before
  `startAt`. The first run is now the first match from `startAt` on, as without `interval`, and the
  interval counts from there.
- `describe()` said "(if it is also Monday and Friday)" when day-of-month and day-of-week are
  combined with AND and the day-of-week names several days, as in `0 0 1 * +MON,FRI`. A day can
  only be one of them, so it now says "(if it is also one of: Monday and Friday)".
- `describe()` said "on day 1 or Monday and Friday" when day-of-month and day-of-week are
  combined with OR (the default) and either field names several days, as in `0 0 1 * MON,FRI`.
  It now says "on day 1, and on Monday and Friday". A single day and a single weekday still read
  "on day 15 or Friday".
- Errors for day of month and month showed the zero-based value used internally: `0 0 32 * *` said
  "Invalid value for day: 31" and `0 0 * 13 *` said "month: 12". They now show the value from the
  pattern, "day: 32" and "month: 13". So do a nearest weekday (`32W` said "nearestWeekdays: 31",
  now "day: 32W") and day-of-week with `alternativeWeekdays` (`8` said "dayOfWeek: 7"). A nearest
  weekday that is not a number (`0 0 W * *`) said "nearestWeekdays is not a number", now "day".

## [11.1.0] - 2026-12-06

### Added

- `job.describe()` describes the pattern in words, as `describe()` in croner-rust, e.g.
  `"At 12:00, on Monday, Tuesday, Wednesday, Thursday, and Friday."` for `0 12 * * MON-FRI`.
  English is the default, `swedish` is included, and a language of your own (type
  `CronDescribeLanguage`) can be passed, or one spread to change parts of it, such as `timeOfDay`
  for a 12-hour clock. Returns `undefined` for date-based jobs.
- `LW` can be an item in a day-of-month list, as in croner-rust, so `0 0 L,LW * *` runs on the last day
  and the last weekday of the month, and `0 0 1W,15W,LW * *` on the weekdays nearest the 1st and
  the 15th and the last weekday. `L` and `LW` still have to be values of their own, so `5L` and
  `LW-5` throw. Since 11.0.1, `LW` in a list threw an error (#473).

### Changed

- Reusing a named options object for a second job now throws that the name is taken. Before, the
  second job was created without a name.
- `job.options` is a copy now, so changing the object passed to `new Cron()` after the job is
  created (for example `context`, `catch` or `protect`) no longer affects the job.
- The README and docs say that a fixed-time job in a DST gap that ends at midnight (e.g.
  America/Nuuk on 30 March 2024) does not run that day, as no valid time is left on it (#466).

### Fixed

- With `alternativeWeekdays: true`, day-of-week ranges that end before they start threw, so
  `SAT-SUN`, `MON-SUN` and `FRI-MON` could not be used. As in Quartz and croner-rust, they wrap
  around the week now: `SAT-SUN` (`7-1`) is Saturday and Sunday, `MON-SUN` is every day, `FRI-MON`
  is Friday to Monday and `FRI-TUE/2` is Friday, Sunday and Tuesday. Standard mode is unchanged:
  `SUN` at the end of a range is 7, and a numeric range like `5-1` still throws (#472).
- With `alternativeWeekdays: true`, day-of-week `8` was read as Sunday, so `0 0 * * 8` ran on
  Sundays and `0 0 * * 1-8` was accepted. Quartz weekdays are 1-7, and `8` throws now, as `0`
  already did. Standard mode, where `7` is Sunday, is not affected.
- `SUN-SUN` was read as `0-7`, so `0 0 * * SUN-SUN` ran every day. It is Sunday only now, the same
  as `0-0` and `7-7`. Ranges that end in `SUN`, such as `SAT-SUN`, are not affected.
- A new job changed the options object passed to it: it removed `name`, added the defaults and
  replaced `startAt` and `stopAt` with CronDates. Frozen options threw a TypeError, and a second
  job created with the same object could be scheduled differently, as a one-off date in the same
  second as a `startAt` with milliseconds was dropped. The job now works on a copy, see Changed.
- A day field whose first list item is `*` (or `?`) counts as unrestricted, as in OCPS 1.0
  revision 3, section 6.1. `0 12 *,1 * MON` ran every day and runs on Mondays only now, and
  `0 12 1 * *,MON` runs on the 1st only. A `*` later in the list leaves the field restricted, so
  `0 12 1,* * MON` still runs every day. `0 12 L,* * MON` ran on Mondays only and now runs every
  day, the same as `1,*` (#477).
- With `timezone` or `utcOffset` set, an ISO 8601 string without an offset, such as
  `2025-03-09T02:30:00`, was moved past the gap when that time was in a DST gap of the system
  timezone (here America/New_York), even if it exists in the job timezone. This affected one-off
  jobs, `startAt`, `stopAt`, `match()` and references passed to `nextRun()` and `previousRuns()`.
  The same holds with a space or a lowercase `t` between the date and the time (#478).
- A date string without a time, such as `startAt: "2016-12-01"`, is now read as 00:00:00 in the
  job timezone, or in local time when no `timezone` or `utcOffset` is set. It was read as
  midnight UTC and then shifted by the UTC offset of the system timezone, so the result depended
  on the host (#478).
- With `interval` and a `startAt` in the past, the next match was skipped when it was more than one
  interval after the last run but still ahead, e.g. `0 0 0 * * *` with `interval: 3600` and a
  `startAt` two hours ago ran tomorrow at midnight instead of tonight.
- With `timezone` or `utcOffset` set, an ISO string ending in a lowercase `z` (allowed by RFC 3339)
  was read as local time in the job timezone instead of UTC, e.g. `2026-01-01T10:00:00z` with
  `timezone: "Asia/Tokyo"` ran at 01:00 UTC on a UTC host instead of 10:00 UTC.

## [11.0.1] - 2026-11-14

### Added

- `fixedTimeRule` option, which selects which jobs are fixed-time jobs in DST handling (#438). The
  default, `"single-value"`, is unchanged and the same as croner-rust. With `"no-wildcard"`, a job
  without a wildcard (`*` or `?`) or step in seconds, minutes and hours is a fixed-time job, so
  `30 2,14 * * *` runs at the end of a DST gap and once in a DST overlap, close to Vixie cron.

### Changed

- `previousRuns()` without a reference counts from now, including the milliseconds, so called
  from inside a callback it returns the run that just started. Before, it returned the run before
  that. `previousRuns(2)[1]` gives the scheduled time of the run before, and `previousRun()` still
  gives the time it started. With the `interval` option, `previousRuns()` returns runs at least
  `interval` seconds before the reference, so not the run that just started.
- Creating a job is 55-64% faster. Each pattern filled its 10,000-entry year array two times, and
  each job also parsed a default pattern that only date-based jobs use.

### Fixed

- `previousRuns()` skipped a run in the same second as the reference when the reference had
  milliseconds, so `* * * * * *` from `00:00:05.500` returned `00:00:04` instead of `00:00:05`.
  This also applies to a string reference in a named timezone, whose milliseconds were dropped.
  With `interval: 1`, the run in the same second is less than a second before the reference and is
  not returned, the same as with a longer interval.
- `msToNext()` from a string reference in a named timezone, such as `"2025-01-02T00:00:05.500Z"`
  with `timezone: "UTC"`, dropped the milliseconds of the reference and returned up to 999 ms too
  much.
- A number in a pattern has to be digits only. What came after a number was ignored, so `3*` meant
  `3`, `15W5` meant `15W`, `5##2` and `5L#2` meant `5` and `5#2`, and an `L` anywhere in
  day-of-month was dropped, so `5L` meant the 5th and the last day. These patterns throw now. Valid
  patterns are not affected.
- A month or day name has to stand alone in a pattern. It was replaced by its number wherever it
  was, so `SUN6` meant `6`, `JANFEB` meant `12` and `*/FRI` meant `*/5`. These patterns throw now.
  Valid patterns are not affected.
- The docs no longer say that DST handling is the same as Vixie cron for lists and ranges. Vixie
  cron treats them as fixed-time jobs, Croner treats them as interval jobs by default (#438).
- `@weekly` with `alternativeWeekdays: true` threw `RangeError: CronPattern: Invalid value for
  dayOfWeek: -1`. It now runs on Sundays, as without the option and as in croner-rust.
- Matching a day past the end of a month no longer skips valid runs when day-of-month and
  day-of-week conditions use OR logic (#437).
- Calendar traversal preserves years 1-99 instead of interpreting them as 1901-1999, including
  weekday modifiers, leap days, local dates and timezone conversion.
- A `catch` callback that returns a rejected promise (an `async` callback that throws) no longer
  causes an unhandled rejection. The callback is still not awaited, so a pending callback does not
  delay `trigger()` or keep a `protect`ed job busy. Thrown errors were ignored since #337, but only
  when thrown synchronously (#427).
- `previousRuns()` no longer skips nearest weekday (`W`) days that fall after the highest plain
  day-of-month in the pattern. With `0 0 0 15,30W * *`, only the 15th was found when going
  backwards into a new month.
- The `interval` option now counts elapsed time, so a DST change in between no longer shortens or
  stretches it. Before, the interval was added to the wall clock: after a spring forward the next
  run could come minutes after the last one instead of `interval` seconds, in a repeated hour it
  ignored the interval, and a 24 hour interval gave 23 or 25 hours.
- `previousRuns()` stops at year 1, the first supported year. With a named timezone, a search that
  reached year 0 took minutes for a job that runs every second, and without one it returned runs
  in year 0.
- The `interval` option near year 1 or year 9999 uses the year in the timezone of the job. The
  year in UTC was used, so `nextRun()` could return `null` in the hours around new year.
- `LW` in a day-of-month list, such as `1W,15W,LW`, throws an error that says `LW` can not be in a
  list. The error said that `L` has to be a value of its own.

## [11.0.0] - 2026-10-25

### Breaking changes

- **DST handling aligned with croner-rust and Vixie cron, deviating from OCPS 1.4 §4.3.1**: jobs
  are either fixed-time jobs (one value each for seconds, minutes and hours) or interval jobs.
  - A fixed-time job in a DST gap (spring forward) runs at the first valid time after the gap. In
    10.x it ran as much later as the gap was long (`0 30 2 * * *` ran at 3:30 AM, now 3:00 AM).
  - An interval job runs on both occurrences of a time repeated by a DST overlap (fall back), so
    `* * * * *` keeps running through the repeated hour (#343, #407). Patterns with more than one
    hour, minute or second, like `0 30 1,2 * * *`, are interval jobs.
  - Fixed-time jobs still run once, at the first occurrence, in a DST overlap.
- **`startAt` is inclusive**: a pattern match exactly at `startAt` now runs. Previously the first
  run was the following match. This does not apply with `interval` set, which works as in 10.x.
  A `startAt` between two whole seconds counts from the next whole second, and a run in the same
  second before a fractional `stopAt` (00:00:00 with `stopAt` 00:00:00.500) now runs. 10.x
  excluded it.
- **With `dayOffset`, `nextRun()`, `nextRuns()`, `previousRuns()`, `msToNext()` and `enumerate()`
  return actual run times**, searched from the reference, the same way the scheduler and
  `isRunning()` do. Previously they shifted the next pattern match after the reference, so a
  negative offset could return a time before the reference, and `msToNext()` ignored the offset.
  `startAt` and `stopAt` also apply to the shifted run time. In 10.x they applied to the unshifted
  pattern match, so a job could run before `startAt` or after `stopAt`.
- **`previousRun()` returns when the previous run started**, as documented. Previously it returned
  when the run finished.

### Added

- `enumerate(startAt?)` method returning a stateful `CronIterator` that supports iterator/iterable
  protocols (`for...of`, destructuring, `next()`, `peek()`, `reset()`) and honors `maxRuns`
  (#365). The `CronIterator` class is exported.
- `allowPast` option for explicitly allowing date-based jobs scheduled more than 1 second in the
  past to fire immediately (#349).
- `CatchCallbackFn`, `CronMode` and `ProtectCallbackFn` are exported from the source entry point
  (JSR). The npm type declarations already exposed them.

### Changed

- Cached `Intl.DateTimeFormat` instances per timezone, making timezone-aware scheduling noticeably
  faster (based on #389).
- Date-based jobs dated up to 1 second in the past now fire immediately, so a job created for
  "now" is not lost to the time it took to create it. Older dates fire only with `allowPast: true`.
  Previously a date-based job in the past never fired (#348, #349).
- Clarified `dayOffset` JSDoc and completed missing option documentation, including iterator usage,
  `allowPast`, and DST behavior.
- Updated the copyright year to 2026.

### Fixed

- Fixed timers being re-armed with negative delays throughout the repeated hour of a DST fall back
  (#399). `nextRun()` and `msToNext()` no longer return a time in the past when the reference is
  inside the repeated hour, and searches move in real time in both directions.
- Fixed `nextRuns()` going backwards or repeating times around a DST spring forward.
- Fixed DST handling in timezones with a 30-minute overlap (Australia/Lord_Howe) (#404).
- Fixed `msToNext()` returning a wrong (often negative) value when passed an ISO 8601 string on a
  job with `timezone` set. The string was read in system local time (#401, #402).
- Fixed ISO 8601 strings being read in system local time on jobs with `utcOffset`, in `nextRun()`,
  `msToNext()`, `match()`, `startAt`, `stopAt` and one-off dates. Strings with `Z` or an offset,
  like `2026-01-01T00:00:00Z`, are read as that exact instant (#401).
- Fixed `startAt` given as a `Date` being searched in system local time on jobs with `utcOffset`.
- Fixed `previousRuns()` throwing for patterns with month-specific wildcards (e.g., `0 9 * 4 *`)
  when the reference date falls outside allowed months, and for leap-day patterns (`0 0 29 2 *`)
  in leap years (#408, #409).
- Fixed patterns that can never match: `previousRuns()` threw a `TypeError` for patterns like
  `0 0 30 2 *`, and `nextRun()`, `nextRuns()` and `previousRuns()` threw `Maximum call stack size
  exceeded` for `0 0 16 * 5#L` with `domAndDow: true`. They now return `null` and an empty list.
- Fixed scheduling after system clock changes: occurrences silently skipped after forward clock
  steps (#388, #393), timer and target disagreeing after backward clock steps (#417), and timer
  targets for `dayOffset` schedules and protected jobs (#395).
- Fixed `isRunning()`, `nextRun()` and `msToNext()` disagreeing with the scheduler when
  `dayOffset` is set.
- Fixed `TimeoutNegativeWarning` when a timer delay was negative. Negative delays are now clamped
  to 0 (#370, #369).
- Fixed `?` in day-of-month or day-of-week behaving differently from `*`: `0 0 ? * MON` ran every
  day instead of every Monday (#392).
- Fixed `nextRun()`, `nextRuns()`, `msToNext()` and scheduling throwing a `TypeError` when a
  schedule with `startAt` and `interval` has no runs left (#390).
- Fixed `RangeError` when using stepping with year field wildcard. `*/2` in the year field matches
  even years (#373, #374).
- Fixed the `@deprecated` JSDoc tag being on `dayOffset` instead of `legacyMode`.
- Fixed ISO 8601 strings losing their milliseconds on jobs without `timezone`: a one-off date like
  `2030-01-01T00:00:00.700Z` ran at `.000`, and strings and `Date`s could differ in `stopAt`,
  one-off dates, `nextRun()` and `msToNext()`. Also fixed a one-off date given as a string, later
  in the same second as `startAt`, never running. Jobs with a named `timezone` still work in whole
  seconds, as in 10.x.

### CI / Build

- Updated workflow and packaging metadata around publish/test setup. The published package
  metadata now comes from the committed `package.json`; `build/package.template.json` is removed.
- Switched declaration bundling from esbuild to rollup with rollup-plugin-dts, restoring dist
  parity with previous releases.
- Development is now Node.js-first: `package.json` is committed and is the source of truth for
  version, scripts and dev dependencies, the build script runs on Node.js (`npm run build`), and
  tests run with `npm test`. Deno is still supported (`deno task test`, fmt/lint, JSR publishing),
  and `npm version` keeps `deno.json` in sync.

## [10.0.1] - 2026-02-01

### Fixed

- Bundle TypeScript declarations into single file to match 9.1.0 dist structure

## [10.0.0] - 2026-02-01

### Added

- **OCPS 1.2 Compliance**: Year field support for 7-field patterns (range 1-9999) (#288)
- **OCPS 1.3 Compliance**: W (weekday) modifier for nearest weekday scheduling (#288)
- **OCPS 1.4 Compliance**: + (AND logic) modifier for explicit day matching (#288)
- **OCPS 1.4 Compliance**: @midnight and @reboot pattern nicknames (#288)
- `previousRuns()` method to enumerate past scheduled execution times (#315)
- `match()` method to check if a date matches a cron pattern (#317)
- `getOnce()` method to return original run-once date for date-based jobs (#332)
- `dayOffset` option for scheduling before/after pattern matches (#308)
- `mode` option for cron pattern precision control with enforcement and flexible modes (#294)
- `alternativeWeekdays` option for Quartz-style weekday numbering (1=Sunday...7=Saturday) (#312)
- `domAndDow` option to replace deprecated `legacyMode` (no breaking change) (#309)
- `sloppyRanges` option to allow relaxed, backward-compatible non-standard range/stepping syntax
  (#327)
- Support for leading/trailing whitespace and consecutive whitespace in patterns
- Case-insensitive L and W modifiers in cron patterns (#328)
- Comprehensive edge case tests for year stepping, nth weekday, W modifier, Quartz mode, and
  boundary conditions (#329)

### Changed

- **BREAKING**: `?` character now acts as wildcard alias (same as `*`) per OCPS 1.4, instead of
  substituting current time values (#293)
- **BREAKING**: Minimum Deno version increased from 1.16 to 2.0
- Renamed `legacyMode` option to `domAndDow` (backward compatible, `legacyMode` still works) (#309)
- Improved error messages for timezone/date conversion failures (#307)
- Unified implementations of `nextRuns`/`previousRuns` and `findNext`/`findPrevious` (#319)
- Refactored to extract duplicate code patterns into helper methods (#322)
- Consolidated duplicate tests across OCPS compliance and legacy test suites (#320)

### Fixed

- DST bugs causing rapid-fire execution during timezone transitions (Issue #286) (#285)
- DST bug with UTC timezone causing hour skipping during local DST transitions (Issue #284) (#285)
- Cron job stopping when catch callback throws with protect enabled (#337)
- L modifier bug and documented W modifier edge cases (#306)
- `getPattern()` returning wrong value for date-based jobs (#331)
- Node.js timezone test failures caused by hour 24 midnight formatting (#291)
- Unclear error messages for timezone/date conversion failures (#307)

### Documentation

- Complete OCPS 1.0-1.4 compliance documentation (#292)
- Migration guide for v9.x to v10.0 upgrade path (#310)
- Documented zero dependencies advantage over Luxon-dependent alternatives (#318)
- Updated year field in README ASCII pattern diagram (#311)
- Documented `getOnce()` and `previousRuns()` features (#333)

## [9.1.0] - 2024-10-21

### Added

- Generic context typing support
- Improved timeout adaptations in tests

### Changed

- Updated documentation and readme
- Allow leading/trailing whitespace in patterns

### Fixed

- Various bug fixes and improvements

---

For older releases, see [GitHub Releases](https://github.com/Hexagon/croner/releases).
