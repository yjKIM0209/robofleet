# 개발 환경 세팅 가이드 (윈도우 · 맥)

윈도우 PC(주력)와 맥북(서버 작업 겸용) 두 대에서 GitHub 저장소 하나로 작업하는 기준입니다.

- **도구 설치**는 PC마다 스크립트로 합니다: `scripts/setup-windows.ps1`, `scripts/setup-mac.sh`
- **프로젝트 설정**(줄바꿈, 포맷, 버전, IDE 권장값, CI, Claude Code 규칙)은 모두 저장소 안에 있어서, clone만 하면 두 PC가 같아집니다.
- **PC마다 다른 값**(DB 포트 등)은 `.env`에만 둡니다. git에 올라가지 않습니다.
- 전체 일정과 순서는 [roadmap.md](roadmap.md)에 있습니다.

---

## 1. 저장소 위치

| PC | 경로 | 비고 |
| :--- | :--- | :--- |
| 윈도우 | `C:\Users\win11\Documents\0개별문서\개발프로젝트\01.RoboFleet` | 설계서 원본 폴더 `00.설계서\01_RoboFleet`와 같은 `개발프로젝트` 아래. GitHub 저장소 이름(`robofleet`)과 폴더 이름이 달라도 됩니다 |
| 맥 | `~/dev/robofleet` | iCloud가 동기화하는 문서 · 데스크탑 폴더는 피합니다 |

- **한글 경로**: Java 21 · Gradle 9 · Node 24는 기본 인코딩이 UTF-8이라 한글 경로에서 동작합니다.
  대신 윈도우의 긴 경로 허용(2장)을 꼭 켭니다. 특정 도구가 이 PC에서만 실패하면 폴더를 영문 경로로 옮겨서 먼저 확인합니다
  (git 저장소라 폴더 위치는 언제든 바꿀 수 있습니다).
- **클라우드 동기화 폴더 금지**: `node_modules`와 `build`가 동기화되면 느려지고 파일이 깨질 수 있습니다.
  윈도우 문서 폴더 경로가 `C:\Users\win11\OneDrive\...`로 바뀌어 있지 않은지 확인합니다.
- 설계서 원본(03 상세설계서 · 04 화면설계서)은 윈도우 PC의 `C:\Users\win11\Documents\0개별문서\개발프로젝트\00.설계서\01_RoboFleet`에 있고,
  저장소에는 `docs/design/`에 사본을 둡니다. 저장소를 만든 뒤에는 이 사본과 ADR이 기준입니다.

---

## 2. 도구 설치 (PC마다 한 번)

| 도구 | 버전 | 윈도우 | 맥 |
| :--- | :--- | :--- | :--- |
| Git · GitHub CLI | 최신 | winget | Homebrew |
| fnm → Node | 24 LTS (`.nvmrc`) | winget `Schniz.fnm` | `brew install fnm` |
| pnpm | 10.34.10 (`packageManager`) | `corepack enable` | `corepack enable` |
| JDK | Temurin 21 | winget `EclipseAdoptium.Temurin.21.JDK` | `brew install --cask temurin@21` |
| Docker Desktop | 최신 (WSL 2 기반) | winget `Docker.DockerDesktop` | `brew install --cask docker-desktop` |
| VS Code | 최신 | winget | `brew install --cask visual-studio-code` |
| IntelliJ IDEA | 통합판(구독 없이 무료 기능) | 설치되어 있음 | `brew install --cask intellij-idea` |
| DBeaver | 최신 | winget `DBeaver.DBeaver.Community` | `brew install --cask dbeaver-community` |
| Claude Code CLI | 최신 | `irm https://claude.ai/install.ps1 \| iex` | `curl -fsSL https://claude.ai/install.sh \| bash` |

스크립트는 기본이 **점검만** 하고, 옵션을 주면 없는 것만 설치합니다. 결과는 `scripts/.setup-check.txt`에도 저장됩니다.

```powershell
# 윈도우 (PowerShell, 저장소 폴더에서)
powershell -ExecutionPolicy Bypass -File scripts\setup-windows.ps1            # 점검
powershell -ExecutionPolicy Bypass -File scripts\setup-windows.ps1 -Install   # 설치 + git/Node 설정
```

```bash
# 맥 (터미널, 저장소 폴더에서) — Homebrew가 먼저 필요합니다
bash scripts/setup-mac.sh             # 점검
bash scripts/setup-mac.sh --install   # 설치 + git/Node 설정
```

설치 옵션이 함께 해 주는 것:

- fnm을 셸 프로필에 등록하고 Node 24 설치, `corepack enable` (pnpm은 `package.json`에 적힌 버전이 자동으로 쓰임)
- git 설정
  - 윈도우: 전역 설정은 `core.longpaths=true`(비어 있을 때만) 하나만 바꿉니다. 같은 PC의 다른 저장소에 영향을 주지 않도록 `pull.rebase` · 커밋 이메일은 **이 저장소에만** 적용합니다 (3장, `.git`이 생긴 뒤 다시 `-Install`해도 `pull.rebase`를 이 저장소에 적용).
  - 맥: 전역 `pull.rebase=true`, `init.defaultBranch=main`, `core.autocrlf=input`
- 마지막에 남은 할 일(로그인, 재부팅, 포트 변경 등)을 번호로 알려 줌

윈도우에서 따로 할 일 (관리자 PowerShell):

- WSL이 없으면 `wsl --install` 후 재부팅 (Docker Desktop이 사용)
- 긴 경로 허용: `New-ItemProperty HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem -Name LongPathsEnabled -Value 1 -PropertyType DWORD -Force`
- 기존 `C:\Program Files\nodejs`의 Node는 지워도 됩니다 (새 터미널에서는 fnm의 Node 24가 우선).

---

## 3. GitHub 저장소 만들기 (윈도우에서 한 번)

```powershell
cd "C:\Users\win11\Documents\0개별문서\개발프로젝트\01.RoboFleet"
gh auth status                      # 이 저장소를 올릴 GitHub 계정으로 로그인돼 있는지 확인 (아니면 gh auth login)
gh auth setup-git                   # github.com 푸시에 gh 로그인을 사용 (다른 git 호스트 인증과 별개)

git init -b main
# ↓ 이 저장소에만 적용 — 전역 설정(다른 저장소용 이메일 등)은 그대로 둡니다
$me = gh api user | ConvertFrom-Json
git config user.email "$($me.id)+$($me.login)@users.noreply.github.com"   # GitHub 비공개 커밋 이메일
git config pull.rebase true

git add .
git update-index --chmod=+x backend/gradlew scripts/setup-mac.sh   # 맥 · CI에서 실행 권한 유지
git commit -m "chore: 0단계 저장소 뼈대"
git log -1 --format="%an <%ae>"     # noreply 주소로 찍혔는지 확인

gh repo create robofleet --public --source . --remote origin --push   # 공개로 결정 (2026-12-24)
```

공개로 정한 이유:

| | 공개(public) | 비공개(private, 무료 계정) |
| :--- | :--- | :--- |
| GitHub Actions | 무료 · 무제한 | 월 2,000분 |
| main 보호 규칙(PR 필수 · `ci-ok` 필수) | 사용 가능 | 사용 불가 (GitHub Pro 이상) |
| arm64 러너(배포 이미지 빌드) | 4 vCPU | 2 vCPU, 사용 시간 차감 |
| 외부 공유 | 바로 링크 가능 | 공개 전환 필요 |

공개로 할 때는 `.env`, 키, 비밀번호가 커밋되지 않는지만 지키면 됩니다 (`.gitignore`가 `.env`를 막고 있음).

커밋 이메일: 공개 저장소는 커밋마다 작성자 이메일이 공개됩니다. 그래서 이 저장소에는 GitHub가 주는 비공개 주소
(`숫자+아이디@users.noreply.github.com`)를 씁니다. 이 주소로 찍힌 커밋도 GitHub 프로필의 기여 기록(잔디)에 잡힙니다.
같은 PC의 다른 저장소는 전역 설정을 그대로 씁니다.

저장소 설정 (웹 화면 Settings):

1. **General → Pull Requests**: "Allow squash merging"만 켜기, "Automatically delete head branches" 켜기
2. **Rules → Rulesets → New branch ruleset** (공개 저장소일 때): 대상 `main`,
   "Require a pull request before merging", "Require status checks to pass" → `ci-ok` 추가, "Block force pushes"
3. **라벨 · 마일스톤** (터미널):

   ```bash
   gh label create fe --color 1d76db --description "프론트엔드"
   gh label create be --color 0e8a16 --description "백엔드"
   gh label create protocol --color 5319e7 --description "통신 계약"
   gh label create docs --color c5def5 --description "문서"
   gh label create deps --color ededed --description "의존성 갱신"
   # 마일스톤 (마감일은 roadmap.md 일정과 같음)
   gh api "repos/{owner}/{repo}/milestones" -f title="S 환경 세팅"       -f due_on=2026-12-30T14:59:59Z
   gh api "repos/{owner}/{repo}/milestones" -f title="0단계 준비·계약"   -f due_on=2027-01-03T14:59:59Z
   gh api "repos/{owner}/{repo}/milestones" -f title="1주차 렌더링 코어" -f due_on=2027-01-10T14:59:59Z
   gh api "repos/{owner}/{repo}/milestones" -f title="2주차 관제 기능"   -f due_on=2027-01-17T14:59:59Z
   gh api "repos/{owner}/{repo}/milestones" -f title="3주차 완성도·측정" -f due_on=2027-01-24T14:59:59Z
   gh api "repos/{owner}/{repo}/milestones" -f title="4주차 배포·문서"   -f due_on=2027-01-31T14:59:59Z
   ```

   `{owner}/{repo}`는 그대로 입력하면 gh가 현재 폴더의 저장소로 바꿔 줍니다. PowerShell에서는 이 경로를 따옴표로 감쌉니다
   (`gh api "repos/{owner}/{repo}/milestones" …`). GitHub 마일스톤은 날짜만 저장하므로 마감은 그 날짜 하루 전체입니다.

4. **Renovate**: GitHub Marketplace에서 Renovate 앱을 이 저장소에만 설치 → 첫 "Configure Renovate" PR을 머지 (`renovate.json` 규칙 적용)

---

## 4. 맥에서 이어받기

```bash
xcode-select --install                 # git이 없을 때 (Command Line Tools)
mkdir -p ~/dev && cd ~/dev
git clone https://github.com/<계정>/robofleet.git
cd robofleet
bash scripts/setup-mac.sh --install
gh auth login
git config user.email "<윈도우와 같은 noreply 주소>"   # 윈도우에서 git config user.email 로 확인
```

---

## 5. 첫 실행 (두 PC 공통)

```bash
cp .env.example .env        # 윈도우: copy .env.example .env
                            # 5432를 다른 PostgreSQL이 쓰면 .env 의 PG_PORT=5433
pnpm install
pnpm db:up                  # PostgreSQL 17 (Docker)
pnpm dev                    # 프론트 http://localhost:15173

cd backend
./gradlew :api:bootRun      # 윈도우 PowerShell: .\gradlew.bat :api:bootRun  (먼저 pnpm db:up)
# http://localhost:18080/actuator/health , http://localhost:18080/swagger-ui.html
```

- 백엔드는 시작할 때 PostgreSQL에 연결하고 Flyway 마이그레이션을 적용합니다. `pnpm db:up`을 먼저 해 두세요.
  DB를 따로 띄우기 싫으면 `./gradlew :api:bootTestRun` — Testcontainers가 PostgreSQL 컨테이너를 함께 띄웁니다.
- 백엔드 테스트(`./gradlew build`)도 Testcontainers로 PostgreSQL을 띄우므로 **Docker Desktop이 켜져 있어야** 합니다.
- 백엔드를 켠 채로 http://localhost:15173 을 열면 헤더 배지가 **라이브**로 바뀝니다 (서버 시뮬레이터를 실시간으로 받음). 백엔드가 꺼져 있으면 **미리보기 데이터**로 열립니다.
  `.env`의 `VITE_WS_URL`이 비어 있으면 항상 미리보기입니다.
- **시연 모드(수동 데드락 해소)**: 데드락이 저절로 풀리지 않고 복귀(RETURN_HOME) 명령으로 풀게 하려면 백엔드를 이렇게 켭니다.
  장애 시나리오 · 명령은 `http/local.http`(VS Code REST Client)에서 보낼 수 있습니다.

```bash
./gradlew :api:bootTestRun --args='--robofleet.sim.auto-resolve-deadlock=false'
# 윈도우 PowerShell: 이 창에서만 켜고, 끝나면 창을 닫거나 Remove-Item Env:ROBOFLEET_SIM_AUTORESOLVEDEADLOCK
$env:ROBOFLEET_SIM_AUTORESOLVEDEADLOCK="false"; .\gradlew.bat :api:bootTestRun
```

검사 명령: 프론트 `pnpm verify`, 백엔드 `cd backend && ./gradlew spotlessCheck build`.
처음 Gradle을 실행하면 Gradle 9.8.2와 의존성을 내려받느라 몇 분 걸립니다.

---

## 6. IDE 설정

### VS Code — 저장소 루트를 엽니다

- 오른쪽 아래 "권장 확장 설치" 알림에서 모두 설치 (`.vscode/extensions.json`)
- 이미 깔린 Java 관련 확장(Language Support for Java, Extension Pack for Java, Gradle for Java, Spring Boot 관련)은
  확장 화면에서 **사용 안 함(작업 영역)** 을 누릅니다. 백엔드는 IntelliJ 전용입니다.
- 포맷은 저장할 때 Prettier가 자동으로 맞춥니다.

### IntelliJ IDEA — `backend/`만 엽니다

1. File → Open → `backend/settings.gradle.kts` → Open as Project
2. File → Project Structure → SDK: **Temurin 21** (없으면 Add SDK → JDK에서 설치 폴더 선택)
3. Settings → Build Tools → Gradle → Gradle JVM: **Project SDK**
4. 플러그인 설치 (Settings → Plugins → Marketplace):
   - **google-java-format** → 설치 후 Settings → google-java-format Settings → Enable, Code style **AOSP**
   - **Claude Code [Beta]**
5. `ApiApplication` 실행 구성 → Active profiles: `local`
6. 테스트는 Gradle로 실행합니다 (기본값). CI와 같은 결과가 나옵니다.

> Ultimate 30일 체험은 한 번뿐이므로 관제 도메인 · 보안 작업을 시작하는 날 켜는 것을 권장합니다 (설계서 5-3).

### Claude Code — 저장소 루트에서 `claude`

- 루트 세션 하나만 씁니다. `CLAUDE.md`(루트 · `apps/web` · `backend`)를 자동으로 읽습니다.
- 팀 공용 권한은 `.claude/settings.json`(커밋됨), 개인 설정은 `.claude/settings.local.json`(커밋 안 됨).
- VS Code · IntelliJ와 연결: 각 IDE 플러그인 설치 후 외부 터미널이면 `/ide`.
- IntelliJ에서 백엔드 작업 중에는 편집 자동 승인을 끄고 수동 승인을 유지합니다 (IDE 설정 파일 보호).

---

## 7. 두 PC를 오가는 작업 규칙

```text
이슈 등록 → feat/<번호>-<요약> 브랜치 → 커밋 → push → PR → CI(ci-ok) 통과 → squash merge
```

브랜치부터 병합까지는 `scripts/ship.ps1`(맥 `scripts/ship.sh`) 한 줄로 합니다 — 사용법은 `docs/guide/00-workflow.md` 5장.

- **main에 직접 커밋하지 않습니다.** 모든 변경은 PR로 들어갑니다.
- **PC를 바꾸기 전에 반드시 push**: 작업 중이어도 `git commit -m "wip: ..."` 후 `git push`. squash merge라 기록이 지저분해지지 않습니다.
- **PC를 바꾼 뒤**: `git pull` → `pnpm install`(lock 파일이 바뀌었을 때) → Gradle은 알아서 맞춥니다.
- 같은 브랜치를 두 PC에서 동시에 고치지 않습니다.
- 커밋 메시지는 Conventional Commits: `feat:`, `fix:`, `docs:`, `chore:`, `refactor:`, `test:`

---

## 8. CI/CD

### CI (지금부터) — `.github/workflows/ci.yml`

```text
PR · main push ─▶ changes ─┬─▶ web      (apps/web · protocol · lock 파일 변경 시) pnpm verify
                           ├─▶ backend  (backend · protocol 변경 시) spotlessCheck build
                           ├─▶ contract (예정) OpenAPI → TS 타입 재생성 → 차이 있으면 실패
                           └─▶ ci-ok    (위 결과 종합, 유일한 필수 체크)
```

- 바뀐 쪽만 검사합니다. `protocol/`이 바뀌면 양쪽 다 검사합니다.
- 백엔드 테스트는 Testcontainers로 실제 PostgreSQL을 띄웁니다 (GitHub 러너에 Docker 기본 제공).
- 의존성: Renovate가 매주 월요일 패치를 묶어 PR을 만듭니다. 마이너 · 메이저는 ADR 0007 갱신 후 대시보드에서 승인.

### CD — 공개 URL은 정적 데모가 기본 (ADR 0014)

| 대상 | 방식 | 트리거 |
| :--- | :--- | :--- |
| 웹 (상시) | Cloudflare Pages Git 연동 (아래 설정값). 주소 https://robofleet.pages.dev | PR마다 미리보기 URL, `main` 푸시 시 운영 배포 (2026-12-30 연결) |
| 라이브 서버 (선택) | `deploy.yml`(수동 실행): arm64 러너에서 jar → `linux/arm64` 이미지 → GHCR → SSH로 VM에서 `docker compose pull && up -d` → 헬스 체크 | 서버 배포 작업 때, 필요할 때만 |

**Cloudflare Pages 설정값** (대시보드 Workers & Pages → `robofleet` → Settings에서 바꿈)

| 항목 | 값 | 이유 |
| :--- | :--- | :--- |
| 만든 경로 | 계정 홈 **Create app** → 아래 **Continue to Pages** → Import an existing Git repository | 대시보드 기본 버튼은 Workers로 만듦. Pages는 "legacy" 링크로만 들어감 (ADR 0014 보완) |
| GitHub 권한 | 앱 "Cloudflare Workers and Pages", 개인 계정 · `robofleet` 저장소만 | 다른 저장소에는 접근하지 않게 |
| Production branch | `main` | 그 밖의 브랜치 · PR은 미리보기 배포 |
| Framework preset | None | |
| Build command | `pnpm build` | 루트 스크립트가 `apps/web`만 빌드 |
| Build output directory | `apps/web/dist` | |
| Root directory | 비워 둠 (저장소 루트) | pnpm 작업 공간 · 잠금 파일이 루트에 있어 루트에서 설치해야 함 |
| 환경 변수 | `PNPM_VERSION` = `10.34.10` | 빌드 이미지 기본 pnpm(10.11)이 아니라 `package.json`의 `packageManager`와 같은 버전 |
| Node | 따로 지정 안 함 | 빌드 이미지가 루트 `.nvmrc`(24)를 읽음. `engine-strict`라 24가 아니면 설치가 멈춤 |
| 빌드 조건 | 지정 안 함 (모든 push 빌드) | 무료 한도(월 500회) 안. 빌드가 많아지면 Settings → Build watch paths에서 `apps/web` · `protocol` 등으로 좁힘 |

- **pnpm 버전을 올리면**(`packageManager` 변경 — Renovate PR 포함) Pages 환경 변수 `PNPM_VERSION`도 같은 값으로 바꿉니다.
- 하위 주소(`/history/alarms` 등)로 바로 들어가도 앱이 열립니다 (`404.html`이 없으면 Pages가 SPA로 처리). `404.html`을 추가하지 않습니다.
- Pages 환경 변수: 라이브 서버가 없으면 `VITE_API_BASE` · `VITE_WS_URL`을 **비워 둡니다** → 화면이 바로 데모 모드로 열립니다.
  라이브 서버를 만들면 `https://<이름>.duckdns.org` 같은 주소를 넣고 다시 배포합니다.
- 녹화 파일(`apps/web/public/demo/*.bin`)은 파일당 25MiB 이하로 유지합니다 (Pages 무료 제한).
- 라이브 서버 배포 비밀값은 GitHub **Environments → production**에 둡니다: `VM_HOST`, `VM_USER`, `VM_SSH_KEY`.
  DB 비밀번호 등 운영 값은 VM의 `.env`에만 둡니다.
- 정기 작업은 GitHub 예약 워크플로를 쓰지 않습니다(공개 저장소는 60일간 활동이 없으면 멈춤). 서버 안 `@Scheduled`로 돌립니다.

### 라이브 서버 작업은 맥에서 (선택)

- Oracle Cloud 무료 계정 그대로(종량제 전환 안 함), A1 VM 2 OCPU · 12GB(2026-06부터 무료 한도). 생성이 "용량 부족"으로
  실패하면 시간대 · 리전을 바꿔 몇 번 시도하고, 그래도 안 되면 건너뜁니다 — 공개 URL은 데모로 이미 동작합니다.
- SSH 키, Docker · Caddy 설치, 방화벽, 무료 동적 DNS(DuckDNS 등)는 맥 터미널에서 진행합니다. 도메인은 사지 않습니다.
- 맥(Apple Silicon)은 VM과 같은 ARM64라서 배포 이미지를 에뮬레이션 없이 로컬에서 빌드 · 실행해 볼 수 있습니다.
- 서버용 SSH 키는 맥에서 새로 만들고(`ssh-keygen -t ed25519 -f ~/.ssh/robofleet_oci`), 키 파일을 PC 간에 복사하지 않습니다.
  윈도우에서도 접속이 필요하면 윈도우에서 키를 따로 만들어 VM에 추가합니다.
- VM이 회수 · 삭제돼도 다시 만들 수 있게 `deploy/oracle/`(cloud-init · `docker-compose.prod.yml` · Caddyfile)과
  `docs/deploy.md`를 서버 배포 작업 때 남깁니다. DB는 데모 데이터라 시작할 때 시드로 다시 만듭니다.

---

## 9. 윈도우 세팅을 맥으로 옮기기

| 무엇 | 어떻게 |
| :--- | :--- |
| 프로젝트 설정 (`.editorconfig`, `.vscode`, Gradle · 버전, CI, `CLAUDE.md`, `.claude/settings.json`) | 저장소에 있으므로 clone만 하면 같음 |
| 도구 | `scripts/setup-mac.sh --install` |
| VS Code 개인 설정 · 확장 | Settings Sync (GitHub 계정으로 로그인) |
| IntelliJ 개인 설정 · 플러그인 | Backup and Sync (JetBrains 계정) |
| Claude Code 개인 설정 | `~/.claude/settings.json`, `~/.claude/CLAUDE.md` 복사 (또는 개인 dotfiles 저장소) |
| `.env` | 복사하지 말고 `.env.example`에서 새로 (포트 등 PC마다 다름) |
| git 사용자 · GitHub 로그인 | 맥에서 다시 (`git config`, `gh auth login`) |

---

## 10. 문제 해결

| 증상 | 해결 |
| :--- | :--- |
| `pnpm db:up`이 포트 충돌로 실패 | `.env`의 `PG_PORT=5433` |
| `pnpm dev`가 `Port 15173 is already in use`로 실패 | 이미 켜 둔 `pnpm dev`가 있는지 확인. 다른 프로그램이면 그때만 `pnpm dev --port <다른 포트>` |
| 백엔드가 `Port 18080 was already in use`로 실패 | 이미 켜 둔 RoboFleet 서버가 있는지 확인. 다른 프로그램이면 `.env`의 `API_PORT`와 `VITE_API_BASE` · `VITE_WS_URL`의 포트를 같은 값으로 바꾸고 `pnpm dev`도 다시 시작 |
| `./gradlew: Permission denied` (맥 · CI) | `git update-index --chmod=+x backend/gradlew` 후 커밋 |
| 줄바꿈(CRLF) 경고 · 전체 파일이 바뀐 것처럼 보임 | `.gitattributes`가 LF로 맞춤. 이미 섞였다면 `git add --renormalize .` |
| `node -v`가 24가 아님 | 새 터미널을 열거나 `fnm use 24` |
| Spotless 포맷 실패 | `cd backend && ./gradlew spotlessApply` |
| Testcontainers가 Docker를 못 찾음 | Docker Desktop 실행 확인 |
| Gradle · Node 도구가 한글 경로에서만 이상하게 실패 | `git config --global core.longpaths true` 확인 → 그래도 안 되면 저장소 폴더를 `C:\dev\robofleet` 같은 영문 경로로 옮겨 다시 확인 (git 저장소라 위치를 바꿔도 됨) |
| Docker Desktop 라이선스 | 개인 · 교육 · 소규모 조직은 무료, 그 밖에는 Docker 구독 약관 확인 |

---

## 11. 이 가이드를 고치는 방법

이 문서는 코드와 같은 저장소에 있으므로 **코드와 똑같이 PR로 고칩니다.** 머지되면 다른 PC는 `git pull`만 하면 최신 가이드를 받습니다.

1. **언제 고치나**
   - 도구 · 버전 · 포트 · 설치 순서가 바뀔 때 (예: Spring Boot 4.2로 상향, 새 도구 추가)
   - 세팅하다 막힌 점을 해결했을 때 → 10장 "문제 해결" 표에 한 줄 추가
   - 실제 해 보니 순서나 명령이 문서와 달랐을 때
2. **무엇을 같은 PR에 넣나**: 바뀐 내용에 따라 아래를 함께 고칩니다.
   - 본문 + 12장 변경 이력 한 줄
   - `.env.example` (새 환경 값), `scripts/setup-*` (설치 항목), `docs/adr/0007` (버전 변경)
   - 일정이 바뀌면 `docs/roadmap.md`
3. **어떻게**: 브랜치 `docs/<요약>` → 커밋 `docs: ...` → PR(라벨 `docs`) → squash merge.
   Claude Code에 "세팅 가이드 갱신해줘"라고 하면 `CLAUDE.md` 규칙에 따라 위 파일들을 같이 고칩니다.
4. **첫 세팅 직후 한 번**: 윈도우 · 맥을 실제로 세팅하며 달랐던 점(실제 버전, 재부팅 시점, 겪은 오류)을 모아
   `docs: 세팅 결과 반영` PR로 정리합니다. 이후로는 바뀔 때마다 고칩니다.

---

## 12. 변경 이력

| 날짜 | 내용 |
| :--- | :--- |
| 2026-12-24 | 최초 작성. 모노레포 · 공개 저장소 · CI 단일 게이트 · 윈도우 경로를 `01.RoboFleet`로 결정 |
| 2026-12-24 | 설계서 원본 위치를 `00.설계서\01_RoboFleet`로 변경 (03 상세설계서 · 04 화면설계서) |
| 2026-12-29 | 배포를 정적 데모 상시(Cloudflare Pages) + 라이브 서버 선택(Oracle 무료 VM)으로 변경 (ADR 0014). Vercel · 도메인 제거, 마일스톤 S · 0단계 마감일 조정, 한글 경로 문제 해결 항목 추가 |
| 2026-12-29 | 윈도우 스크립트가 전역 git 설정(`pull.rebase` · `init.defaultBranch` · `core.autocrlf`)을 바꾸지 않게 변경 — 커밋 이메일(GitHub noreply) · `pull.rebase`는 이 저장소에만 적용 |
| 2026-12-30 | 백엔드가 DB(Flyway V1)에 연결 — `bootRun` 전에 `pnpm db:up`, 또는 `bootTestRun`. 백엔드 테스트는 Docker 필요(Testcontainers) |
| 2026-12-30 | 마일스톤 명령의 PowerShell 따옴표 안내, 마감 시각 설명 정정(GitHub는 날짜만 저장) |
| 2026-12-30 | Cloudflare Pages 연결(0-6) — 실제 설정값 기록: 저장소 루트에서 `pnpm build` → `apps/web/dist`, `PNPM_VERSION`, Node는 `.nvmrc`. 빌드 조건은 두지 않음 |
| 2026-12-30 | `scripts/ship.ps1` · `ship.sh` 추가 — 검사 → PR → CI 대기 → 병합을 한 줄로 (7장, 작업 흐름 가이드 5장) |
| 2026-12-30 | 첫 실행에 라이브 화면 확인 추가 — 백엔드를 켜고 웹을 열면 배지가 "라이브", 꺼져 있으면 "미리보기 데이터" |
| 2026-12-31 | 시연 모드(수동 데드락 해소) 켜는 법 추가 — `robofleet.sim.auto-resolve-deadlock=false` |
| 2026-12-31 | 백엔드 기본 포트를 8080 → 18080으로 변경 (다른 Spring · Tomcat 서버와 충돌 방지). 기존 `.env`는 세 줄(`API_PORT` · `VITE_API_BASE` · `VITE_WS_URL`)을 고쳐야 함 |
| 2026-12-31 | 프론트 개발 서버 포트를 5173 → 15173으로 변경 (다른 Vite 프로젝트와 충돌 방지) |
