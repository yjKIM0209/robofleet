<#
RoboFleet - Windows dev machine setup (docs/setup.md)

  Check only (default, changes nothing):
    powershell -ExecutionPolicy Bypass -File scripts\setup-windows.ps1
  Install what is missing (winget) and apply git/Node settings:
    powershell -ExecutionPolicy Bypass -File scripts\setup-windows.ps1 -Install

Nothing is uninstalled. Safe to run again. Results are also saved to scripts\.setup-check.txt
(ASCII-only on purpose: Windows PowerShell 5.1 misreads UTF-8 files without BOM.)
#>
param([switch]$Install)

$ErrorActionPreference = 'Continue'
$env:WSL_UTF8 = '1'
$NodeMajor = '24'
$JdkMajor = '21'
$out = Join-Path $PSScriptRoot '.setup-check.txt'
$log = New-Object System.Collections.Generic.List[string]
$todo = New-Object System.Collections.Generic.List[string]

function Say([string]$s) { $log.Add($s); Write-Host $s }
function Todo([string]$s) { $todo.Add($s) }
function Has([string]$exe) { [bool](Get-Command $exe -ErrorAction SilentlyContinue) }
function FirstLine([scriptblock]$cmd) { try { ((& $cmd 2>&1) | ForEach-Object { "$_" } | Select-Object -First 1) } catch { '' } }
function Refresh-Path {
  $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
}
function Winget-Install([string]$id) {
  if (-not (Has 'winget')) { Say "  ! winget not found. Install 'App Installer' from Microsoft Store."; return }
  Say "  -> winget install --id $id"
  winget install --id $id --exact --accept-source-agreements --accept-package-agreements --silent
  Refresh-Path
}

Say ("RoboFleet Windows setup - " + (Get-Date -Format 'yyyy-MM-dd HH:mm') + $(if ($Install) { ' [INSTALL]' } else { ' [CHECK ONLY]' }))
Say ''

# ---------- 1. Tools via winget ----------
$tools = @(
  @{ Name = 'Git';            Test = { Has 'git' };    Id = 'Git.Git';                         Ver = { git --version } },
  @{ Name = 'GitHub CLI';     Test = { Has 'gh' };     Id = 'GitHub.cli';                      Ver = { gh --version } },
  @{ Name = 'fnm (Node mgr)'; Test = { Has 'fnm' };    Id = 'Schniz.fnm';                      Ver = { fnm --version } },
  @{ Name = 'Temurin JDK 21'; Test = { [bool](Get-ChildItem 'C:\Program Files\Eclipse Adoptium' -Directory -Filter "jdk-$JdkMajor*" -ErrorAction SilentlyContinue) }; Id = 'EclipseAdoptium.Temurin.21.JDK'; Ver = { (Get-ChildItem 'C:\Program Files\Eclipse Adoptium' -Directory -Filter "jdk-$JdkMajor*" | Select-Object -First 1).Name } },
  @{ Name = 'Docker Desktop'; Test = { Has 'docker' }; Id = 'Docker.DockerDesktop';            Ver = { docker --version } },
  @{ Name = 'VS Code';        Test = { Has 'code' };   Id = 'Microsoft.VisualStudioCode';      Ver = { (code --version | Select-Object -First 1) } },
  @{ Name = 'DBeaver';        Test = { (Test-Path "$env:LOCALAPPDATA\DBeaver") -or (Test-Path 'C:\Program Files\DBeaver') }; Id = 'DBeaver.DBeaver.Community'; Ver = { 'installed' } }
)

Say '== Tools =='
foreach ($t in $tools) {
  if (& $t.Test) {
    Say ("  [ok]      {0,-16} {1}" -f $t.Name, (FirstLine $t.Ver))
  } elseif ($Install) {
    Say ("  [install] {0}" -f $t.Name)
    Winget-Install $t.Id
  } else {
    Say ("  [missing] {0,-16} winget install --id {1} -e" -f $t.Name, $t.Id)
    Todo ("Install " + $t.Name)
  }
}

# IntelliJ and Claude Code: check only
$idea = Get-ChildItem 'C:\Program Files\JetBrains' -Directory -Filter 'IntelliJ IDEA*' -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Name
if ($idea) { Say ("  [ok]      {0,-16} {1}" -f 'IntelliJ IDEA', ($idea -join ', ')) } else { Say '  [missing] IntelliJ IDEA     https://www.jetbrains.com/idea/download/'; Todo 'Install IntelliJ IDEA (unified, free without subscription)' }
if (Has 'claude') { Say ("  [ok]      {0,-16} {1}" -f 'Claude Code', (FirstLine { claude --version })) } else { Say '  [missing] Claude Code      irm https://claude.ai/install.ps1 | iex'; Todo 'Install Claude Code CLI' }

# ---------- 2. Node 24 via fnm + pnpm via corepack ----------
Say ''
Say '== Node / pnpm =='
if (Has 'fnm') {
  $profileLine = 'fnm env --use-on-cd --shell powershell | Out-String | Invoke-Expression'
  $hasProfile = (Test-Path $PROFILE) -and (Select-String -Path $PROFILE -SimpleMatch 'fnm env' -Quiet)
  if ($Install) {
    if (-not $hasProfile) {
      New-Item -ItemType File -Force -Path $PROFILE | Out-Null
      Add-Content -Path $PROFILE -Value $profileLine
      Say "  added fnm to PowerShell profile: $PROFILE"
    }
    fnm env --use-on-cd --shell powershell | Out-String | Invoke-Expression
    fnm install $NodeMajor
    fnm default $NodeMajor
    fnm use $NodeMajor
    corepack enable
  } elseif (-not $hasProfile) {
    Todo 'Add fnm to PowerShell profile (run with -Install)'
  }
}
$nodeV = FirstLine { node -v }
Say ("  node    : " + $(if ($nodeV) { $nodeV } else { 'not found' }))
if ($nodeV -and -not $nodeV.StartsWith("v$NodeMajor.")) { Say "  ! Node $NodeMajor is required (.nvmrc). Open a new terminal after -Install, or run: fnm use $NodeMajor"; Todo "Switch to Node $NodeMajor" }
Say ("  corepack: " + (FirstLine { corepack --version }))
Say ("  pnpm    : " + (FirstLine { pnpm -v }) + '  (version comes from package.json packageManager)')
$pf = Get-Command node -All -ErrorAction SilentlyContinue | Where-Object { $_.Source -like 'C:\Program Files\nodejs*' }
if ($pf) { Say '  note: an older Node in C:\Program Files\nodejs is also installed. fnm takes priority in new terminals; you may uninstall the old one.' }

# ---------- 3. Java ----------
Say ''
Say '== Java =='
Say ("  java on PATH: " + (FirstLine { java -version }))
Say ("  JAVA_HOME   : " + $(if ($env:JAVA_HOME) { $env:JAVA_HOME } else { '(not set)' }))
Say '  Gradle uses the toolchain (Java 21) no matter which java is on PATH.'

# ---------- 4. Git settings ----------
Say ''
Say '== Git =='
if (Has 'git') {
  # Global git settings are shared with every other repo on this PC,
  # so this script changes nothing global except core.longpaths when it is unset.
  # Per-repo settings (user.email, pull.rebase) are applied inside this repo only: docs/setup.md section 3.
  $repoRoot = Split-Path $PSScriptRoot -Parent
  $hasRepo = Test-Path (Join-Path $repoRoot '.git')
  if ($Install) {
    if (-not (git config --global --get core.longpaths)) {
      git config --global core.longpaths true   # node_modules paths can exceed 260 chars
      Say '  applied (global): core.longpaths=true'
    }
    if ($hasRepo) {
      git -C $repoRoot config pull.rebase true  # keep history linear when switching PCs
      Say '  applied (this repo only): pull.rebase=true'
    }
  }
  foreach ($k in 'core.autocrlf', 'core.longpaths', 'user.name', 'user.email') {
    $v = git config --global --get $k
    Say ("  {0,-15} = {1}   (global)" -f $k, $(if ($v) { $v } else { '(unset)' }))
  }
  if ($hasRepo) {
    foreach ($k in 'user.name', 'user.email', 'pull.rebase') {
      $v = git -C $repoRoot config --local --get $k
      Say ("  {0,-15} = {1}   (this repo)" -f $k, $(if ($v) { $v } else { '(unset)' }))
    }
    if (-not (git -C $repoRoot config --local --get user.email)) { Todo 'Set this repo''s commit email (docs/setup.md section 3)' }
  } else {
    Say '  (no .git yet: per-repo settings come after git init, docs/setup.md section 3)'
  }
}
if (Has 'gh') {
  gh auth status *> $null
  if ($LASTEXITCODE -eq 0) { Say '  gh auth: logged in' } else { Say '  gh auth: not logged in -> gh auth login'; Todo 'gh auth login' }
}

# ---------- 5. Windows features / Docker / ports ----------
Say ''
Say '== Windows / Docker =='
try {
  $lp = (Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem' -Name LongPathsEnabled -ErrorAction Stop).LongPathsEnabled
  Say "  LongPathsEnabled: $lp"
  if ($lp -ne 1) { Todo 'Enable long paths (admin PowerShell): New-ItemProperty HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem -Name LongPathsEnabled -Value 1 -PropertyType DWORD -Force' }
} catch { Say '  LongPathsEnabled: unknown' }
# wsl.exe prints UTF-16 unless WSL_UTF8=1; exit code is non-zero when WSL itself is not installed yet.
$env:WSL_UTF8 = '1'
$wslOk = $false
if (Has 'wsl') { $wslV = FirstLine { wsl --version }; $wslOk = ($LASTEXITCODE -eq 0) -and ($wslV -match '\d+\.\d+') }
if ($wslOk) { Say ("  wsl: " + $wslV) } else { Say '  wsl: not installed -> admin PowerShell: wsl --install --no-distribution (then reboot)'; Todo 'wsl --install --no-distribution (admin PowerShell), then reboot' }
if (Has 'docker') {
  $srv = FirstLine { docker version --format '{{.Server.Version}}' }
  if ($srv -match '^\d') { Say "  docker engine: $srv (running)" } else { Say '  docker engine: not running -> start Docker Desktop'; Todo 'Start Docker Desktop' }
}
$pg = Get-NetTCPConnection -LocalPort 5432 -State Listen -ErrorAction SilentlyContinue
if ($pg) {
  $proc = (Get-Process -Id ($pg | Select-Object -First 1).OwningProcess -ErrorAction SilentlyContinue).ProcessName
  Say "  port 5432: IN USE by '$proc' -> set PG_PORT=5433 in .env"
  Todo 'In .env set PG_PORT=5433 (5432 is used by another PostgreSQL)'
} else { Say '  port 5432: free' }

# ---------- 6. Repo location ----------
Say ''
Say '== Repository =='
$repo = Split-Path $PSScriptRoot -Parent
Say "  repo path: $repo"
if ($repo -match '[^\x00-\x7F]') { Say '  note: path has non-ASCII (Korean) characters. OK with Java 21 / Gradle 9 / Node 24 (UTF-8). Keep LongPathsEnabled on.' }
if ($repo -match 'OneDrive') { Say '  ! repo is inside OneDrive. Move it out (node_modules / build sync problems).'; Todo 'Move repo out of OneDrive' }
if (-not (Test-Path (Join-Path $repo '.env'))) { Todo 'copy .env.example .env  (then check PG_PORT)' }

# ---------- Summary ----------
Say ''
Say '== Next steps =='
if ($todo.Count -eq 0) { Say '  Nothing left. Run: pnpm install ; pnpm db:up ; pnpm dev' } else { $i = 1; foreach ($t in $todo) { Say ("  {0}. {1}" -f $i, $t); $i++ } }
Say '  Manual: IntelliJ plugins "google-java-format" + "Claude Code [Beta]"; VS Code: disable Java extensions for this workspace.'

$log | Set-Content -Path $out -Encoding UTF8
Write-Host ''
Write-Host "Saved: $out"
