import type { SEVERITY_COLORS } from './palette';

/**
 * 맵 알람 표시에 쓸 값 (화면설계서 M01-3 · M03-2). 알람 기능(React)이 알람 목록에서 만들어 넣고, 렌더 티커가 프레임마다 읽습니다.
 * 서버 데이터를 복사해 두는 곳이 아니라 "어느 로봇에 어떤 고리를 그릴지"만 담습니다 (로봇 번호 = 텔레메트리 robotIndex).
 */
export type AlarmSeverityName = keyof typeof SEVERITY_COLORS;

export type AlarmMark = {
  robot: number;
  /** 이 로봇에 걸린 열린 알람 중 가장 높은 심각도 */
  severity: AlarmSeverityName;
  /** 확인 전 CRITICAL이면 깜박임 (움직임 줄이기 설정이면 굵은 고리) */
  blink: boolean;
};

/** 데드락: 서로 기다리는 두 로봇 사이 화살표 (from이 to를 기다림) */
export type AlarmLink = { from: number; to: number; severity: AlarmSeverityName };

export type AlarmOverlayData = { marks: readonly AlarmMark[]; links: readonly AlarmLink[] };

export const EMPTY_ALARM_OVERLAY: AlarmOverlayData = Object.freeze({
  marks: Object.freeze([]),
  links: Object.freeze([]),
}) as AlarmOverlayData;

export class AlarmOverlayStore {
  private data: AlarmOverlayData = EMPTY_ALARM_OVERLAY;

  get(): AlarmOverlayData {
    return this.data;
  }

  set(data: AlarmOverlayData): void {
    this.data = data;
  }

  clear(): void {
    this.data = EMPTY_ALARM_OVERLAY;
  }
}

export const alarmOverlay = new AlarmOverlayStore();
