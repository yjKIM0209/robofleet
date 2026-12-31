/**
 * 화면 미리보기(서버 없이 목 데이터) 규모: 보유 1,000대 · 동시 운행 상한 100대 (설계서 6-6 기본값), 시드 1.
 * 맵 Worker의 목 피드(createMockFleet 기본 시드)와 알람 콘솔의 목 알람이 같은 값을 써야 장애 로봇 · 알람 로봇이 맞습니다.
 * 목 함대 코드를 메인 번들에 끌어오지 않도록 값만 따로 둡니다.
 */
export const PREVIEW_FLEET: Readonly<{ seed: number; robotCount: number; activeCount: number }> =
  Object.freeze({ seed: 1, robotCount: 1000, activeCount: 100 });
