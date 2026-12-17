# Croner - Agent Guide

## Project Overview

Croner is a lightweight, zero-dependency cron library for JavaScript and TypeScript that works across Node.js, Deno, Bun, and browsers.

## Project Structure

```
croner/
├── src/                  # Source code
│   ├── croner.ts        # Main entry point
│   ├── pattern.ts       # Cron pattern parser
│   ├── date.ts          # Date handling utilities
│   ├── options.ts       # Configuration options
│   └── helpers/         # Helper utilities
├── test/                # Test files
│   ├── croner.test.ts
│   ├── pattern.test.ts
│   ├── options.test.ts
│   ├── range.test.ts
│   ├── stepping.test.ts
│   └── timezone.test.ts
├── build/               # Build scripts (Node.js, run with tsx)
├── package.json         # npm package, scripts and dev dependencies (source of truth for version)
├── tsconfig.json        # TypeScript configuration used for type checking
└── deno.json            # Deno/JSR configuration and tasks
```

## Standards Compliance

This project aims to follow the **OCPS (Open Cron Pattern Standard)** 1.0 final and subsequent drafts (1.1-1.4) available at [github.com/open-source-cron/ocps](https://github.com/open-source-cron/ocps).

Deliberate deviation: DST handling follows Vixie cron and croner-rust rather than OCPS 1.4 §4.3.1 (fixed-time jobs in a DST gap run at the first valid time after it; interval jobs run on both occurrences of a repeated time). See the "Deviation from OCPS 1.4" note in `README.md` and keep this behavior unless explicitly asked to change it.

## Development Environment

The project uses **Node.js** (>=18) as the primary development runtime, with cross-runtime support for Deno, Bun and browsers. Deno is still fully supported, and is used for formatting, linting and publishing to JSR.

### Setup
```bash
npm install
```

The test dependencies (`@cross/test`, `@std/assert`) are installed from JSR's npm compatibility registry, configured in `.npmrc`.

## Contribution Guidelines

### Pre-commit Checks

Before committing changes, run:
```bash
npm run pre-commit
```

This executes:
- **Type checking**: `tsc -p tsconfig.json`
- **Tests**: `npm test`

If you have Deno installed, also run the formatting and lint checks (these are enforced in CI):
```bash
deno task pre-commit
```

This executes `deno fmt --check`, `deno lint` and `deno check src/croner.ts`. Use `deno fmt` to fix formatting.

### Testing

Run tests during development:
```bash
npm test
```

CI (`.github/workflows/test.yml`) runs the test suite on Node.js 18/20/22/24/26, Deno and Bun, plus non-UTC timezone runs (America/New_York, Australia/Adelaide with a half-hour offset, and Pacific/Pago_Pago at UTC-11) on Node.js and Deno.

### Deno testing equivalent to CI

- test: `deno task test`

### Bun testing equivalent to CI

- prereq: `bun install`
- test: `bun test`

### Versioning

**The version lives in two files and must always be identical:** `package.json` (npm, source of truth) and `deno.json` (JSR). Never change the version in only one of them.

- Preferred: `npm version <new-version> --no-git-tag-version` updates both files (the `version` script syncs `deno.json`).
- If you edit `package.json` by hand, run `npx tsx build/build.ts sync-version` afterwards (or edit `deno.json` to the same value).
- Verify with `npm run check-version`. It fails on mismatch, and runs in CI and in `npm run build`.
- When bumping the version, also update version references in `README.md` (the JSR import and the jsDelivr CDN URL), and add/adjust the entry in `CHANGELOG.md`.

### Releasing

Push a tag, from `dev` or `master`, without a `v`: `11.2.0`, or `11.2.0-dev.1` for a pre-release (anything with a suffix). `.github/workflows/release.yml` then checks the version and the changelog, creates the GitHub release (marked as a pre-release when the tag has a suffix), publishes to npm (with the `dev` dist-tag for a pre-release) and, for stable releases, to JSR. There is no need to create the release on GitHub; if one already exists, its text is kept after the generated notes.

The release notes come from `CHANGELOG.md` (via `.github/release-notes.sh`), followed by the pull requests and new contributors since the previous release. A failed or partial release can be run again from Actions → Release → Run workflow, with the tag; what is already published is skipped. So, before tagging:

- The version in `package.json` and `deno.json` must be the tag, or the workflow fails.
- A stable release needs a `## [x.y.z] - <date>` section: rename `## [Unreleased]` to it. A pre-release uses `## [x.y.z-dev.n]` if there is one, otherwise `## [Unreleased]`, so it can stay as it is.
- Preview the notes with `GH_TOKEN=$(gh auth token) .github/release-notes.sh <tag>` (needs the tag locally; without `GH_TOKEN` only the compare link is added).

### Full Build

Before submitting a PR, run the full build to ensure all checks pass:
```bash
npm run build
```

This cleans `dist/`, checks versions, type checks, runs all tests, and builds the distribution files (CJS, ESM, UMD and type declarations).

### Key Points

- Base work on the `dev` branch
- Add test cases for all changes
- Zero dependencies - do not add external dependencies
- Follow existing code style and patterns
- Update documentation if changing public APIs
- Keep the version in `package.json` and `deno.json` in sync (see Versioning)

For detailed contribution guidelines, see [CONTRIBUTING.md](CONTRIBUTING.md).

## Documentation site

The documentation site [croner.56k.guru](https://croner.56k.guru) is built from a separate repository, [Hexagon/croner-site](https://github.com/Hexagon/croner-site), which follows this repository's `master` branch. Changes to the public API, options or pattern syntax should be documented in `README.md` here; the site is synced from it.
