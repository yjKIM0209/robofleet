/**
 * 텔레메트리 바이너리 v1 레이아웃 상수 (설계서 7-2, 리틀 엔디언).
 * 디코더와 골든 샘플 테스트는 0단계 계약 작업(protocol/telemetry-v1.md)에서 추가합니다.
 */
export const TELEMETRY_MAGIC = 0x5246; // "RF"
export const TELEMETRY_VERSION = 1;
export const HEADER_BYTES = 20;
export const ROBOT_RECORD_BYTES = 16;

/** 로봇 수에 따른 스냅샷 한 프레임의 크기(바이트). */
export function frameBytes(robotCount: number): number {
  return HEADER_BYTES + ROBOT_RECORD_BYTES * robotCount;
}
