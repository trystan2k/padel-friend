#!/usr/bin/env bash
# Record the reviewed pending migration set in a GitHub release body (runbook §2).
# Usage: scripts/record-approved-pending.sh <tag> <none | version[,version...]>
# Run it only after reading the full SQL of every pending file. It never approves a deployment.
set -euo pipefail

die() {
  echo "error: $1" >&2
  exit 1
}

[ $# -eq 2 ] || die "usage: $0 <tag> <none | version[,version...]>"
tag="$1"
value="${2// /}"

[[ "$tag" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "tag must look like v1.2.3"

if [ "$value" != none ]; then
  [[ "$value" =~ ^[0-9]{14}(,[0-9]{14})*$ ]] || die "value must be 'none' or 14-digit versions"
  [ -z "$(tr ',' '\n' <<<"$value" | sort | uniq -d)" ] || die "duplicate version"
  git fetch --quiet origin "refs/tags/$tag:refs/tags/$tag" || die "cannot fetch tag $tag"
  files="$(git ls-tree --name-only "$tag" supabase/migrations/)"
  for version in ${value//,/ }; do
    grep -q "/${version}_" <<<"$files" || die "version $version is not in $tag"
  done
fi

line="Approved-pending: $value"
body="$(gh release view "$tag" --json body --jq .body)"

echo "Release: $tag"
echo "Current: $(grep '^Approved-pending:' <<<"$body" || echo '(no marker)')"
echo "New:     $line"
read -r -p "Write this marker? [y/N] " answer || answer=''
[ "$answer" = y ] || die "aborted, nothing changed"

# Read again: the preflight result may have been written while the prompt was open.
body="$(gh release view "$tag" --json body --jq .body)"
notes="$(mktemp)"
trap 'rm -f "$notes"' EXIT
# Drop any old marker so there is always exactly one.
{
  grep -v '^Approved-pending:' <<<"$body" || true
  printf '\n%s\n' "$line"
} >"$notes"
gh release edit "$tag" --notes-file "$notes" >/dev/null

count="$(gh release view "$tag" --json body --jq .body | grep -c '^Approved-pending:' || true)"
[ "$count" = 1 ] || die "expected one marker line, found $count; check the release body"
echo "Recorded."
