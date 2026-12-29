#!/usr/bin/env bash
# RoboFleet - macOS dev machine setup (docs/setup.md)
#
#   Check only (default, changes nothing):  bash scripts/setup-mac.sh
#   Install what is missing (Homebrew):     bash scripts/setup-mac.sh --install
#
# Nothing is uninstalled. Safe to run again. Results are also saved to scripts/.setup-check.txt

INSTALL=0
[[ "${1:-}" == "--install" ]] && INSTALL=1
NODE_MAJOR=24
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(dirname "$SCRIPT_DIR")"
OUT="$SCRIPT_DIR/.setup-check.txt"
TODO=()

exec > >(tee "$OUT") 2>&1
say() { printf '%s\n' "$*"; }
has() { command -v "$1" >/dev/null 2>&1; }
todo() { TODO+=("$1"); }

say "RoboFleet macOS setup - $(date '+%Y-%m-%d %H:%M') $([[ $INSTALL == 1 ]] && echo '[INSTALL]' || echo '[CHECK ONLY]')"
say "arch: $(uname -m)   macOS: $(sw_vers -productVersion 2>/dev/null)"
say ""

# ---------- 0. Homebrew ----------
if ! has brew; then
  say "[missing] Homebrew -> /bin/bash -c \"\$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)\""
  say "Install Homebrew first, then run this script again."
  exit 1
fi

# ---------- 1. Tools ----------
say "== Tools =="
check_formula() { # name cmd formula
  if has "$2"; then say "  [ok]      $(printf '%-16s' "$1") $("$2" --version 2>&1 | head -1)"
  elif [[ $INSTALL == 1 ]]; then say "  [install] $1"; brew install "$3"
  else say "  [missing] $(printf '%-16s' "$1") brew install $3"; todo "Install $1"; fi
}
check_cask() { # name test-path cask
  if [[ -e "$2" ]]; then say "  [ok]      $(printf '%-16s' "$1") $2"
  elif [[ $INSTALL == 1 ]]; then say "  [install] $1"; brew install --cask "$3"
  else say "  [missing] $(printf '%-16s' "$1") brew install --cask $3"; todo "Install $1"; fi
}
check_formula "Git"            git  git
check_formula "GitHub CLI"     gh   gh
check_formula "fnm (Node mgr)" fnm  fnm
check_cask    "Temurin JDK 21" "/Library/Java/JavaVirtualMachines/temurin-21.jdk" "temurin@21"
check_cask    "Docker Desktop" "/Applications/Docker.app"            "docker-desktop"
check_cask    "VS Code"        "/Applications/Visual Studio Code.app" "visual-studio-code"
check_cask    "IntelliJ IDEA"  "/Applications/IntelliJ IDEA.app"     "intellij-idea"
check_cask    "DBeaver"        "/Applications/DBeaver.app"           "dbeaver-community"
if has claude; then say "  [ok]      Claude Code      $(claude --version 2>&1 | head -1)"
else say "  [missing] Claude Code      curl -fsSL https://claude.ai/install.sh | bash"; todo "Install Claude Code CLI"; fi

# ---------- 2. Node 24 via fnm + pnpm via corepack ----------
say ""
say "== Node / pnpm =="
ZSHRC="$HOME/.zshrc"
FNM_LINE='eval "$(fnm env --use-on-cd --shell zsh)"'
if has fnm; then
  if [[ $INSTALL == 1 ]]; then
    grep -qs 'fnm env' "$ZSHRC" || { echo "$FNM_LINE" >> "$ZSHRC"; say "  added fnm to $ZSHRC"; }
    eval "$(fnm env --shell bash)"
    fnm install "$NODE_MAJOR" && fnm default "$NODE_MAJOR" && fnm use "$NODE_MAJOR"
    corepack enable
  elif ! grep -qs 'fnm env' "$ZSHRC"; then
    todo "Add fnm to ~/.zshrc (run with --install)"
  fi
fi
NODE_V="$(node -v 2>/dev/null || echo 'not found')"
say "  node    : $NODE_V"
[[ "$NODE_V" == v$NODE_MAJOR.* ]] || todo "Switch to Node $NODE_MAJOR (new terminal, or: fnm use $NODE_MAJOR)"
say "  corepack: $(corepack --version 2>/dev/null || echo 'not found')"
say "  pnpm    : $(pnpm -v 2>/dev/null || echo 'not found')  (version comes from package.json packageManager)"

# ---------- 3. Java ----------
say ""
say "== Java =="
say "  java on PATH: $(java -version 2>&1 | head -1)"
say "  JDK 21 home : $(/usr/libexec/java_home -v 21 2>/dev/null || echo 'not found')"
say "  Gradle uses the toolchain (Java 21) no matter which java is on PATH."

# ---------- 4. Git settings ----------
say ""
say "== Git =="
if has git; then
  if [[ $INSTALL == 1 ]]; then
    git config --global core.autocrlf input
    git config --global init.defaultBranch main
    git config --global pull.rebase true
    say "  applied: core.autocrlf=input, init.defaultBranch=main, pull.rebase=true"
  fi
  for k in core.autocrlf pull.rebase user.name user.email; do
    say "  $(printf '%-15s' "$k") = $(git config --global --get "$k" || echo '(unset)')"
  done
  git config --global --get user.email >/dev/null || todo 'git config --global user.name "..." ; git config --global user.email "..."'
fi
if has gh; then
  if gh auth status >/dev/null 2>&1; then say "  gh auth: logged in"; else say "  gh auth: not logged in -> gh auth login"; todo "gh auth login"; fi
fi

# ---------- 5. Docker / ports ----------
say ""
say "== Docker =="
if has docker; then
  if docker version --format '{{.Server.Version}}' >/dev/null 2>&1; then say "  docker engine: $(docker version --format '{{.Server.Version}} {{.Server.Arch}}') (running)"
  else say "  docker engine: not running -> open Docker Desktop"; todo "Start Docker Desktop"; fi
fi
if lsof -nP -iTCP:5432 -sTCP:LISTEN >/dev/null 2>&1; then
  say "  port 5432: IN USE -> set PG_PORT=5433 in .env"; todo "In .env set PG_PORT=5433"
else say "  port 5432: free"; fi

# ---------- 6. Repo location ----------
say ""
say "== Repository =="
say "  repo path: $REPO_DIR"
case "$REPO_DIR" in
  *"Library/Mobile Documents"*|*"/Documents/"*|*"/Desktop/"*) say "  ! Documents/Desktop may be synced by iCloud. Recommended: ~/dev/robofleet"; todo "Move repo to ~/dev/robofleet";;
esac
[[ -f "$REPO_DIR/.env" ]] || todo "cp .env.example .env"

# ---------- Summary ----------
say ""
say "== Next steps =="
if [[ ${#TODO[@]} -eq 0 ]]; then say "  Nothing left. Run: pnpm install && pnpm db:up && pnpm dev"
else i=1; for t in "${TODO[@]}"; do say "  $i. $t"; i=$((i+1)); done; fi
say '  Manual: IntelliJ plugins "google-java-format" + "Claude Code [Beta]"; VS Code: disable Java extensions for this workspace.'
say ""
say "Saved: $OUT"
