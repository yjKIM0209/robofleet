import { RobotStatusCode } from '@/protocol/telemetry';

/**
 * 맵 · 로봇 색 (화면설계서 4장, 프로토타입과 같은 값). PixiJS에서 쓰도록 0xRRGGBB 숫자로 둡니다.
 * 화면(DOM)의 범례 · KPI도 같은 색을 써야 하므로 이 파일을 기준으로 합니다 (cssColor로 변환).
 */
export type MapPalette = {
  /** 캔버스 바닥 (맵 바깥) */
  floor: number;
  /** 맵 안 통로 바닥 */
  aisle: number;
  rack: number;
  rackLine: number;
  /** 통과 전용 선반 열 (주차 금지) */
  passThrough: number;
  passThroughLine: number;
  direction: number;
  directionAlpha: number;
  pick: number;
  drop: number;
  charger: number;
  /** 짐 실은 로봇의 방향 표시선 */
  halo: number;
};

export const MAP_PALETTE: Record<'dark' | 'light', MapPalette> = {
  dark: {
    floor: 0x0e1621,
    aisle: 0x152131,
    rack: 0x1a2636,
    rackLine: 0x3a4e68,
    passThrough: 0x1f3a44,
    passThroughLine: 0x2dd4bf,
    direction: 0x94a3b8,
    directionAlpha: 0.38,
    pick: 0x38bdf8,
    drop: 0xf472b6,
    charger: 0x22c55e,
    halo: 0x0b1018,
  },
  light: {
    floor: 0xf8fafc,
    aisle: 0xeef3f8,
    rack: 0xdce4ee,
    rackLine: 0x94a3b8,
    passThrough: 0xd3eeea,
    passThroughLine: 0x0f766e,
    direction: 0x475569,
    directionAlpha: 0.4,
    pick: 0x0284c7,
    drop: 0xdb2777,
    charger: 0x16a34a,
    halo: 0xffffff,
  },
};

/** 로봇 상태 색 (두 테마 공통). 배열 위치 = 상태 코드 (설계서 6-2) */
export const STATUS_COLORS: readonly number[] = [
  0x94a3b8, // IDLE 대기
  0x3b82f6, // MOVING 이동 중
  0xa855f7, // LOADING 적재 · 하역
  0x22c55e, // CHARGING 충전 중
  0xf59e0b, // PAUSED 일시정지
  0x06b6d4, // WAITING 예약 대기
  0xef4444, // ERROR 장애
  0x64748b, // OFFLINE 통신 끊김
];

/** 상태 코드 → 화면 이름 (범례 · 상세 패널용) */
export const STATUS_LABELS: readonly string[] = [
  '대기',
  '이동 중',
  '적재 · 하역',
  '충전 중',
  '일시정지',
  '예약 대기',
  '장애',
  '통신 끊김',
];

export const SEVERITY_COLORS = { CRITICAL: 0xef4444, MAJOR: 0xf97316, MINOR: 0xeab308 } as const;

/** 부품 · 배터리 · 명령 결과 표시 (로봇 상세, 화면설계서 M02): 정상 · 주의(20% 미만) · 위험(10% 미만 · 장애 · 실패) · 알 수 없음(통신 끊김) */
export const TONE_COLORS = {
  ok: 0x22c55e,
  warn: 0xf97316,
  danger: 0xef4444,
  unknown: 0x64748b,
} as const;

/** 모르는 상태 코드는 통신 끊김 색으로 (조용히 다른 색을 쓰지 않음) */
export function statusColor(code: number): number {
  return STATUS_COLORS[code] ?? STATUS_COLORS[RobotStatusCode.OFFLINE];
}

/** 0xRRGGBB → '#rrggbb' (DOM에서 같은 색을 쓸 때) */
export function cssColor(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`;
}
