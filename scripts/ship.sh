#!/usr/bin/env bash
# RoboFleet - ship one change in one command (docs/guide/00-workflow.md section 5). Mac / Linux version of ship.ps1.
#
#   checks -> branch -> commit -> push -> pull request -> wait for CI -> squash merge -> update main
#
#   bash scripts/ship.sh --branch feat/14-map-layer --message "feat(web): ..." --body "... Closes #14"
#
#   --body      optional commit body. Put "Closes #<issue>" here so the issue closes on merge.
#   --no-merge  stop after CI passes (look at the preview URL, then merge yourself).
#   --yes       do not ask before starting.
#
# Start on main with the changes in the working tree. Checks run only where files changed:
# apps/web or protocol -> pnpm verify, backend or protocol -> gradlew spotlessCheck build, docs only -> none.
# If a check or CI fails, it stops and never merges. Fix the problem and run the SAME command again.
set -uo pipefail

BRANCH='' MESSAGE='' BODY='' NO_MERGE=0 YES=0
while [ $# -gt 0 ]; do
  case "$1" in
    --branch) BRANCH="${2:-}"; shift 2 ;;
    --message) MESSAGE="${2:-}"; shift 2 ;;
    --body) BODY="${2:-}"; shift 2 ;;
    --no-merge) NO_MERGE=1; shift ;;
    --yes) YES=1; shift ;;
    -h | --help) sed -n '2,15p' "$0"; exit 0 ;;
    *) echo "unknown option: $1" >&2; exit 2 ;;
  esac
done

step() { printf '\n\033[36m==> %s\033[0m\n' "$1"; }
info() { printf '    %s\n' "$1"; }
fail() { printf '\n\033[31mSTOP: %s\033[0m\n' "$1"; exit 1; }
run() { local what="$1"; shift; "$@" || fail "$what failed (exit $?)"; }
has() { command -v "$1" > /dev/null 2>&1; }

# State of the required check 'ci-ok': missing | pending | SUCCESS | FAILURE | ...
ci_ok_state() {
  local s
  s=$(gh pr view "$BRANCH" --json statusCheckRollup \
    --jq '[.statusCheckRollup[] | select(.name == "ci-ok")] | last | if . == null then "missing" elif .status != "COMPLETED" then "pending" else .conclusion end' 2> /dev/null) || s=missing
  echo "${s:-missing}"
}

cd "$(dirname "$0")/.." || exit 1

# ---------- 0. preconditions ----------
[ -n "$BRANCH" ] || fail 'missing --branch'
[ -n "$MESSAGE" ] || fail 'missing --message'
for exe in git gh; do has "$exe" || fail "$exe not found"; done
[[ "$BRANCH" =~ ^[a-z]+/[a-z0-9][a-z0-9._-]*$ ]] || fail "branch must look like feat/14-map-layer or docs/7-pages: $BRANCH"
[[ "$MESSAGE" =~ ^(feat|fix|docs|chore|refactor|test|perf|ci|build|style|revert)(\([^\)]+\))?\!?:\ .+ ]] ||
  fail "message must be a Conventional Commit (feat: ..., fix(web): ..., docs: ...): $MESSAGE"
gh auth status > /dev/null 2>&1 || fail 'gh is not logged in. Run: gh auth login'
email=$(git config user.email || true)
[[ "$email" =~ @users\.noreply\.github\.com$ ]] ||
  fail "commit email of this repository is not a GitHub noreply address: '$email' (docs/setup.md section 3)"

current=$(git rev-parse --abbrev-ref HEAD)
[ "$current" = main ] || [ "$current" = "$BRANCH" ] || fail "start on main (now on '$current')"
git fetch origin --quiet || fail 'git fetch failed (network?)'
if [ "$current" = main ]; then
  behind=$(git rev-list --count HEAD..origin/main)
  [ "$behind" -eq 0 ] || fail "main is $behind commit(s) behind origin/main. Run: git pull   (then run this again)"
fi

files=$({
  git diff --name-only origin/main...HEAD
  git status --porcelain --untracked-files=all | cut -c4- | sed -e 's/.* -> //' -e 's/^"//' -e 's/"$//'
} | sed '/^$/d' | sort -u)
[ -n "$files" ] || fail 'nothing to ship: no changed files'

web=0 backend=0
grep -qE '^(apps/web/|protocol/|package\.json$|pnpm-lock\.yaml$|pnpm-workspace\.yaml$|\.nvmrc$)' <<< "$files" && web=1
grep -qE '^(backend/|protocol/)' <<< "$files" && backend=1
checks=''
[ $web -eq 1 ] && checks='pnpm verify'
[ $backend -eq 1 ] && checks="${checks:+$checks + }gradlew spotlessCheck build"

step 'plan'
info "branch : $BRANCH"
info "commit : $MESSAGE"
[ -n "$BODY" ] && info "body   : $BODY"
info "checks : ${checks:-none (no code changed)}"
if [ $NO_MERGE -eq 1 ]; then info 'merge  : no - stop after CI'; else info 'merge  : squash merge after CI passes'; fi
info "files  : $(wc -l <<< "$files" | tr -d ' ')"
while IFS= read -r f; do info "  $f"; done <<< "$files"
if [ $YES -eq 0 ]; then
  read -r -p 'Start? (y/N) ' answer
  [[ "$answer" =~ ^[yY] ]] || fail 'cancelled - nothing was changed'
fi

# ---------- 1. local checks (same as CI) ----------
if [ $web -eq 1 ]; then
  has pnpm || fail 'pnpm not found'
  step 'pnpm verify'
  run 'pnpm verify' pnpm verify
fi
if [ $backend -eq 1 ]; then
  step 'gradlew spotlessCheck build  (backend tests need Docker)'
  docker info > /dev/null 2>&1 || fail 'Docker is not running. Start Docker Desktop, then run this again.'
  (cd backend && ./gradlew spotlessCheck build) ||
    fail 'backend check failed. If spotlessCheck failed: (cd backend && ./gradlew spotlessApply)  then run this again.'
fi

# ---------- 2. branch + commit + push ----------
if [ "$current" != "$BRANCH" ]; then
  git show-ref --verify --quiet "refs/heads/$BRANCH" &&
    fail "branch '$BRANCH' already exists. Pick another name, or: git switch $BRANCH"
  step "git switch -c $BRANCH"
  run 'git switch' git switch -c "$BRANCH"
fi
if [ -n "$(git status --porcelain)" ]; then
  step 'git commit'
  run 'git add' git add -A
  if [ -n "$BODY" ]; then run 'git commit' git commit -m "$MESSAGE" -m "$BODY"; else run 'git commit' git commit -m "$MESSAGE"; fi
fi
step 'git push'
run 'git push' git push -u origin HEAD

# ---------- 3. pull request ----------
step 'pull request'
pr=$(gh pr view "$BRANCH" --json url --jq .url 2> /dev/null) || pr=''
if [ -z "$pr" ]; then
  run 'gh pr create' gh pr create --fill
  pr=$(gh pr view "$BRANCH" --json url --jq .url)
else
  info "already open: $pr"
fi

# ---------- 4. wait for CI ----------
step 'waiting for checks (ci-ok + Cloudflare Pages preview, usually 1-4 min)'
seen=0
for _ in $(seq 1 24); do
  if [ -n "$(gh pr checks "$BRANCH" 2> /dev/null)" ]; then seen=1; break; fi
  sleep 5
done
[ $seen -eq 1 ] || fail "no checks appeared after 2 minutes - not merged. See: $pr"

state=missing watch_code=0
for _ in 1 2 3 4; do
  gh pr checks "$BRANCH" --watch --interval 10
  watch_code=$?
  state=$(ci_ok_state)
  [ "$state" = SUCCESS ] && break
  [ "$state" = missing ] || [ "$state" = pending ] || break
  sleep 10
done
[ "$state" = SUCCESS ] || fail "ci-ok is '$state' - not merged. See: $pr"
[ $watch_code -eq 0 ] || fail "ci-ok passed but another check failed (e.g. Cloudflare Pages build) - not merged. See: $pr"

if [ $NO_MERGE -eq 1 ]; then
  step 'CI passed - not merged (--no-merge)'
  info "pull request : $pr"
  info 'preview URL  : in the Cloudflare comment on the pull request'
  info 'merge later  : gh pr merge --squash --delete-branch && git pull'
  exit 0
fi

# ---------- 5. merge + update main ----------
step 'squash merge'
run 'gh pr merge' gh pr merge "$BRANCH" --squash --delete-branch
[ "$(git rev-parse --abbrev-ref HEAD)" = main ] || run 'git switch main' git switch main
run 'git pull' git pull --ff-only
git branch -D "$BRANCH" > /dev/null 2>&1 || true
git fetch --prune --quiet || true

step 'shipped'
info "$(git log -1 --format='%h %s')"
info 'robofleet.pages.dev redeploys from main in 1-3 minutes.'
