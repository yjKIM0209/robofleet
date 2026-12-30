# 0008. IDE: VS Code(프론트) + IntelliJ 무료(백엔드) + Claude Code(루트)

- 상태: 채택 (2026-12-30)
- 관련: 설계서 2장 ADR 008, 5-3, `docs/setup.md` 6장

## 맥락

모노레포(ADR 0006)에 TypeScript 프론트와 Java 백엔드가 함께 있습니다. 윈도우 PC와 맥 두 대에서 작업하고, 유료 IDE는 쓰지 않습니다.

## 결정

- 프론트 · 프로토콜 · 문서: VS Code, 저장소 루트를 엽니다 (Java 확장은 이 작업 공간에서 끔).
- 백엔드: IntelliJ IDEA 무료 버전, `backend/`만 엽니다. 무료 버전에 없는 Spring 빈 · 매핑 탐색은 Actuator(`beans` · `mappings`, local 프로필)로 대신합니다.
- AI 코딩: Claude Code를 저장소 루트에서 실행합니다. 규칙은 `CLAUDE.md`와 `docs/guide/`.
- DB는 DBeaver, API 확인은 Swagger UI + `.http` 파일.

## 결과

- 좋은 점: 언어마다 가장 강한 무료 도구를 씁니다. 공통 설정(`.editorconfig`, Spotless, `.vscode/*.json`)은 저장소에 두어 두 PC가 같습니다.
- 감수할 점: IDE 두 개를 오가야 하고, 서로의 영역을 인덱싱하지 않게 설정해야 합니다.
- 검토한 대안: VS Code 단독(Java 리팩터링 · 디버깅이 약함), IntelliJ Ultimate(유료).
