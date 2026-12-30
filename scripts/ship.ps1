<#
RoboFleet - ship one change in one command (docs/guide/00-workflow.md section 5)

  checks -> branch -> commit -> push -> pull request -> wait for CI -> squash merge -> update main

  powershell -ExecutionPolicy Bypass -File scripts\ship.ps1 -Branch feat/14-map-layer -Message "feat(web): ..." -Body "... Closes #14"

  -Body     optional commit body. Put "Closes #<issue>" here so the issue closes on merge.
  -NoMerge  stop after CI passes (look at the preview URL, then merge yourself).
  -Yes      do not ask before starting.

Start on main with the changes in the working tree. Checks run only where files changed:
apps/web or protocol -> pnpm verify, backend or protocol -> gradlew spotlessCheck build, docs only -> none.
If a check or CI fails, it stops and never merges. Fix the problem and run the SAME command again:
it continues on the same branch and pull request.

ASCII-only on purpose: Windows PowerShell 5.1 misreads UTF-8 files without BOM.
#>
param(
  [Parameter(Mandatory = $true)][string]$Branch,
  [Parameter(Mandatory = $true)][string]$Message,
  [string]$Body = '',
  [switch]$NoMerge,
  [switch]$Yes
)

# 'Continue': Windows PowerShell 5.1 turns redirected stderr of git/gh into errors under 'Stop'.
# Every native command is checked through $LASTEXITCODE instead.
$ErrorActionPreference = 'Continue'
$onWindows = ($PSVersionTable.PSEdition -eq 'Desktop') -or $IsWindows
$root = Split-Path -Parent $PSScriptRoot

function Step([string]$s) { Write-Host ''; Write-Host "==> $s" -ForegroundColor Cyan }
function Info([string]$s) { Write-Host "    $s" }
function Fail([string]$s) {
  Write-Host ''
  Write-Host "STOP: $s" -ForegroundColor Red
  Pop-Location -ErrorAction SilentlyContinue
  exit 1
}
function Run([string]$what, [scriptblock]$cmd) {
  & $cmd
  if ($LASTEXITCODE -ne 0) { Fail "$what failed (exit $LASTEXITCODE)" }
}
function Has([string]$exe) { [bool](Get-Command $exe -ErrorAction SilentlyContinue) }

# State of the required check 'ci-ok' on the pull request: missing | pending | SUCCESS | FAILURE | ...
function CiOkState {
  $raw = gh pr view $Branch --json statusCheckRollup 2>$null
  if ($LASTEXITCODE -ne 0 -or -not $raw) { return 'missing' }
  $rollup = ($raw | Out-String | ConvertFrom-Json).statusCheckRollup
  $ci = @($rollup | Where-Object { $_.name -eq 'ci-ok' })
  if ($ci.Count -eq 0) { return 'missing' }
  $last = $ci[$ci.Count - 1]
  if ($last.status -ne 'COMPLETED') { return 'pending' }
  return [string]$last.conclusion
}

Push-Location $root

# ---------- 0. preconditions ----------
foreach ($exe in @('git', 'gh')) { if (-not (Has $exe)) { Fail "$exe not found" } }
if ($Branch -notmatch '^[a-z]+/[a-z0-9][a-z0-9._-]*$') {
  Fail "branch must look like feat/14-map-layer or docs/7-pages: $Branch"
}
if ($Message -notmatch '^(feat|fix|docs|chore|refactor|test|perf|ci|build|style|revert)(\([^)]+\))?!?: .+') {
  Fail "message must be a Conventional Commit (feat: ..., fix(web): ..., docs: ...): $Message"
}
gh auth status *> $null
if ($LASTEXITCODE -ne 0) { Fail 'gh is not logged in. Run: gh auth login' }
$email = git config user.email
if ($email -notmatch '@users\.noreply\.github\.com$') {
  Fail "commit email of this repository is not a GitHub noreply address: '$email' (docs/setup.md section 3)"
}

$current = git rev-parse --abbrev-ref HEAD
if ($current -ne 'main' -and $current -ne $Branch) { Fail "start on main (now on '$current')" }
git fetch origin --quiet
if ($LASTEXITCODE -ne 0) { Fail 'git fetch failed (network?)' }
if ($current -eq 'main') {
  $behind = [int](git rev-list --count HEAD..origin/main)
  if ($behind -gt 0) { Fail "main is $behind commit(s) behind origin/main. Run: git pull   (then run this again)" }
}

# Changed files = commits already on this branch (when continuing) + working tree.
$files = @()
$files += @(git diff --name-only origin/main...HEAD)
$files += @(git status --porcelain --untracked-files=all | ForEach-Object {
    $p = $_.Substring(3)
    if ($p -match ' -> ') { $p = ($p -split ' -> ')[-1] }
    $p.Trim('"')
  })
$files = @($files | Where-Object { $_ } | Sort-Object -Unique)
if ($files.Count -eq 0) { Fail 'nothing to ship: no changed files' }

$web = @($files | Where-Object { $_ -match '^(apps/web/|protocol/|package\.json$|pnpm-lock\.yaml$|pnpm-workspace\.yaml$|\.nvmrc$)' }).Count -gt 0
$backend = @($files | Where-Object { $_ -match '^(backend/|protocol/)' }).Count -gt 0
$checks = @()
if ($web) { $checks += 'pnpm verify' }
if ($backend) { $checks += 'gradlew spotlessCheck build' }

Step 'plan'
Info "branch : $Branch"
Info "commit : $Message"
if ($Body) { Info "body   : $Body" }
Info ('checks : ' + $(if ($checks.Count -gt 0) { $checks -join ' + ' } else { 'none (no code changed)' }))
Info ('merge  : ' + $(if ($NoMerge) { 'no - stop after CI' } else { 'squash merge after CI passes' }))
Info ("files  : $($files.Count)")
$files | ForEach-Object { Info "  $_" }
if (-not $Yes) {
  $answer = Read-Host 'Start? (y/N)'
  if ($answer -notmatch '^[yY]') { Fail 'cancelled - nothing was changed' }
}

# ---------- 1. local checks (same as CI) ----------
if ($web) {
  if (-not (Has 'pnpm')) { Fail 'pnpm not found' }
  Step 'pnpm verify'
  Run 'pnpm verify' { pnpm verify }
}
if ($backend) {
  Step 'gradlew spotlessCheck build  (backend tests need Docker Desktop)'
  docker info *> $null
  if ($LASTEXITCODE -ne 0) { Fail 'Docker is not running. Start Docker Desktop, then run this again.' }
  Push-Location (Join-Path $root 'backend')
  if ($onWindows) { & .\gradlew.bat spotlessCheck build } else { & ./gradlew spotlessCheck build }
  $code = $LASTEXITCODE
  Pop-Location
  if ($code -ne 0) {
    Fail 'backend check failed. If spotlessCheck failed: cd backend ; .\gradlew.bat spotlessApply ; cd ..  then run this again.'
  }
}

# ---------- 2. branch + commit + push ----------
if ($current -ne $Branch) {
  git show-ref --verify --quiet "refs/heads/$Branch"
  if ($LASTEXITCODE -eq 0) { Fail "branch '$Branch' already exists. Pick another name, or: git switch $Branch" }
  Step "git switch -c $Branch"
  Run 'git switch' { git switch -c $Branch }
}
$dirty = git status --porcelain
if ($dirty) {
  Step 'git commit'
  Run 'git add' { git add -A }
  if ($Body) { Run 'git commit' { git commit -m $Message -m $Body } } else { Run 'git commit' { git commit -m $Message } }
}
Step 'git push'
Run 'git push' { git push -u origin HEAD }

# ---------- 3. pull request ----------
Step 'pull request'
$pr = gh pr view $Branch --json url --jq .url 2>$null
if ($LASTEXITCODE -ne 0 -or -not $pr) {
  Run 'gh pr create' { gh pr create --fill }
  $pr = gh pr view $Branch --json url --jq .url
} else {
  Info "already open: $pr"
}

# ---------- 4. wait for CI ----------
Step 'waiting for checks (ci-ok + Cloudflare Pages preview, usually 1-4 min)'
$seen = $false
for ($i = 0; $i -lt 24; $i++) {
  $list = gh pr checks $Branch 2>$null
  if ($list) { $seen = $true; break }
  Start-Sleep -Seconds 5
}
if (-not $seen) { Fail "no checks appeared after 2 minutes - not merged. See: $pr" }

$state = 'missing'
$watchCode = 0
for ($round = 0; $round -lt 4; $round++) {
  gh pr checks $Branch --watch --interval 10
  $watchCode = $LASTEXITCODE
  $state = CiOkState
  if ($state -eq 'SUCCESS') { break }
  if ($state -ne 'missing' -and $state -ne 'pending') { break }
  Start-Sleep -Seconds 10
}
if ($state -ne 'SUCCESS') { Fail "ci-ok is '$state' - not merged. See: $pr" }
if ($watchCode -ne 0) { Fail "ci-ok passed but another check failed (e.g. Cloudflare Pages build) - not merged. See: $pr" }

if ($NoMerge) {
  Step 'CI passed - not merged (-NoMerge)'
  Info "pull request : $pr"
  Info 'preview URL  : in the Cloudflare comment on the pull request'
  Info 'merge later  : gh pr merge --squash --delete-branch ; git pull'
  Pop-Location
  exit 0
}

# ---------- 5. merge + update main ----------
Step 'squash merge'
Run 'gh pr merge' { gh pr merge $Branch --squash --delete-branch }
$now = git rev-parse --abbrev-ref HEAD
if ($now -ne 'main') { Run 'git switch main' { git switch main } }
Run 'git pull' { git pull --ff-only }
git branch -D $Branch *> $null
git fetch --prune --quiet

Step 'shipped'
Info (git log -1 --format='%h %s')
Info 'robofleet.pages.dev redeploys from main in 1-3 minutes.'
Pop-Location
exit 0
