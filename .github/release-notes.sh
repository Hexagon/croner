#!/usr/bin/env bash
# Writes the release notes for a tag to stdout: this version's section of CHANGELOG.md, then the pull requests
# and new contributors since the previous release (from GitHub's generated notes, when GH_TOKEN is set).
#
#   .github/release-notes.sh 11.2.0 > notes.md
#
# Fails when the tag is not the version in package.json and deno.json, or when CHANGELOG.md has no section for
# it. A stable release needs "## [x.y.z] - <date>"; a pre-release (x.y.z-dev.n) uses "## [x.y.z-dev.n]" if there
# is one, otherwise "## [Unreleased]".
set -euo pipefail

tag="${1:?usage: release-notes.sh <tag>}"
version="${tag#v}"
repo="${GITHUB_REPOSITORY:-Hexagon/croner}"

npm_version=$(sed -n 's/^  "version": "\(.*\)",$/\1/p' package.json | head -n 1)
jsr_version=$(sed -n 's/^  "version": "\(.*\)",$/\1/p' deno.json | head -n 1)
if [ "$npm_version" != "$version" ] || [ "$jsr_version" != "$version" ]; then
  echo "::error::tag $tag, but package.json says $npm_version and deno.json says $jsr_version" >&2
  exit 1
fi

# The section under "## [<name>]" up to the next "## " or "---", without leading blank lines.
section() {
  awk -v h="## [$1]" '
    index($0, h) == 1 { on = 1; next }
    on && (/^## / || /^---/) { exit }
    on
  ' CHANGELOG.md | sed '/./,$!d'
}

prerelease=false
case "$version" in *-*) prerelease=true ;; esac

notes=$(section "$version")
if [ -z "$notes" ] && [ "$prerelease" = true ]; then
  notes=$(section "Unreleased")
fi
if [ -z "$notes" ]; then
  if [ "$prerelease" = true ]; then
    echo "::error::CHANGELOG.md has neither a '## [$version]' nor a '## [Unreleased]' section" >&2
  else
    echo "::error::CHANGELOG.md has no '## [$version] - <date>' section" >&2
  fi
  exit 1
fi

# The tag before this one, by version. A '-' sorts as '~' so that 11.2.0-dev.1 comes before 11.2.0, and a stable
# release is compared with the previous stable release.
tags=$(git tag --list | grep -E '^v?[0-9]+\.[0-9]+\.[0-9]+' || true)
if [ "$prerelease" = false ]; then
  tags=$(printf '%s\n' "$tags" | grep -v -- - || true)
fi
previous=$(printf '%s\n%s\n' "$tags" "$tag" | sort -u | sed 's/-/~/' | sort -V | sed 's/~/-/' \
  | grep -B1 -x -F -- "$tag" | head -n 1)
[ "$previous" = "$tag" ] && previous=""

if [ "$prerelease" = true ]; then
  echo "> **Pre-release.** Install with \`npm install croner@dev\` (npm only, pre-releases are not published to"
  echo "> JSR). Please test it and report anything unexpected before ${version%%-*} ships."
  echo
fi

printf '%s\n' "$notes"

if [ -n "${GH_TOKEN:-}" ]; then
  args=(-f tag_name="$tag")
  [ -n "$previous" ] && args+=(-f previous_tag_name="$previous")
  if generated=$(gh api "repos/$repo/releases/generate-notes" "${args[@]}" --jq .body); then
    # Its "What's Changed" list, new contributors and full changelog link, with our heading level.
    echo
    printf '%s\n' "$generated" | sed "s/^## What's Changed$/## Pull requests/"
    exit 0
  fi
  echo "::warning::GitHub's generated notes failed, only the compare link is added" >&2
fi
if [ -n "$previous" ]; then
  echo
  echo "**Full changelog:** https://github.com/$repo/compare/$previous...$tag"
fi
