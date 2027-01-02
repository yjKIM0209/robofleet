import type { Schemas } from '@/api/schema';
import type { AlarmLink, AlarmMark, AlarmOverlayData } from '@/render/alarmOverlay';

/**
 * 알람 콘솔의 순수 로직 (화면설계서 M01-6 · M03): 정렬 · 이벤트 반영 · 개수 · 문구 · 맵 표시 값.
 * 화면 · 쿼리 · 렌더와 떼어 두어 브라우저 없이 테스트합니다.
 */
export type Alarm = Schemas['Alarm'];
export type AlarmSeverity = Schemas['AlarmSeverity'];
export type AlarmType = Schemas['AlarmType'];

export const SEVERITIES: readonly AlarmSeverity[] = ['CRITICAL', 'MAJOR', 'MINOR'];
const SEVERITY_RANK: Record<AlarmSeverity, number> = { CRITICAL: 0, MAJOR: 1, MINOR: 2 };

/** 콘솔 정렬: 심각도 → 최신순 (화면설계서 M03-1 확정). 같은 시각이면 id가 큰 것(나중에 저장된 것) 먼저 */
export function compareAlarms(a: Alarm, b: Alarm): number {
  return (
    SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] ||
    Date.parse(b.raisedAt) - Date.parse(a.raisedAt) ||
    b.id - a.id
  );
}

export function sortAlarms(list: readonly Alarm[]): Alarm[] {
  return [...list].sort(compareAlarms);
}

/**
 * 이벤트 · 확인 응답 한 건을 열린 알람 목록에 반영합니다: 같은 id는 바꾸고, 해소(CLEARED)면 뺍니다.
 * 이벤트는 알람의 전체 상태를 담고 있어 같은 것을 여러 번 반영해도 결과가 같습니다.
 */
export function applyAlarm(list: readonly Alarm[], alarm: Alarm): Alarm[] {
  const rest = list.filter((a) => a.id !== alarm.id);
  if (alarm.status === 'CLEARED') return rest;
  rest.push(alarm);
  return rest.sort(compareAlarms);
}

/**
 * 미리보기 전용: 리셋이 끝난 로봇의 장애 알람을 목록에서 뺍니다. 라이브에서는 서버가 장애 알람을 해소(ALARM_UPDATED CLEARED)로 알리므로 쓰지 않습니다.
 * 바뀐 것이 없으면 같은 배열을 돌려줍니다.
 */
export function clearRobotFaults(list: readonly Alarm[], robotCode: string): Alarm[] {
  const rest = list.filter((a) => !(a.type === 'ROBOT_FAULT' && a.robotCode === robotCode));
  return rest.length === list.length ? (list as Alarm[]) : rest;
}

export type SeverityCounts = Record<AlarmSeverity | 'ALL', number>;

export function countBySeverity(list: readonly Alarm[]): SeverityCounts {
  const counts: SeverityCounts = { ALL: list.length, CRITICAL: 0, MAJOR: 0, MINOR: 0 };
  for (const alarm of list) counts[alarm.severity]++;
  return counts;
}

/** 배너에 띄울 알람: 확인 전 CRITICAL 중 가장 최근 것 (화면설계서 M03-1 배너, 확인하면 사라짐) */
export function bannerAlarm(list: readonly Alarm[]): { alarm: Alarm; more: number } | null {
  const critical = list.filter((a) => a.severity === 'CRITICAL' && a.status === 'ACTIVE');
  if (critical.length === 0) return null;
  const newest = critical.reduce((a, b) =>
    Date.parse(b.raisedAt) > Date.parse(a.raisedAt) || (b.raisedAt === a.raisedAt && b.id > a.id)
      ? b
      : a,
  );
  return { alarm: newest, more: critical.length - 1 };
}

export const ALARM_TITLES: Record<AlarmType, string> = {
  DEADLOCK: '데드락',
  COLLISION_RISK: '충돌 위험',
  LOW_BATTERY: '배터리 부족',
  ROBOT_FAULT: '로봇 장애',
  LONG_WAIT: '장기 대기',
  RULE_VIOLATION: '규칙 위반',
};

const FAULT_LABELS: Record<Schemas['FaultComponent'], string> = {
  LIDAR: '라이다',
  DRIVE_L: '구동 모터 (좌)',
  DRIVE_R: '구동 모터 (우)',
  BUMPER: '범퍼',
  BATTERY: '배터리',
};

const RULE_LABELS: Record<string, string> = {
  LOADED_ON_RACK: '짐을 실은 채 선반 칸에 있음',
  DOUBLE_OCCUPANCY: '한 칸에 로봇 두 대',
  ILLEGAL_MOVE: '통행 방향 · 선반 진입 규칙 위반',
};

/** 카드 · 배너 설명 한 줄: 관련 로봇 + 종류별 부가 정보 */
export function describeAlarm(alarm: Alarm): string {
  const robots = alarm.relatedRobots.length > 0 ? alarm.relatedRobots : [alarm.robotCode];
  const who = robots.join(' ↔ ');
  const d = alarm.detail;
  switch (alarm.type) {
    case 'DEADLOCK':
      return `${who} · 서로 다음 칸을 기다리는 중 (${d.waitSeconds ?? 3}초 이상)`;
    case 'COLLISION_RISK':
      return d.distanceM !== undefined
        ? `${who} · 간격 ${d.distanceM.toFixed(2)}m (0.8m 미만)`
        : `${who} · 간격 0.8m 미만`;
    case 'LOW_BATTERY':
      return d.battery !== undefined ? `${who} · 배터리 ${d.battery}%` : `${who} · 배터리 20% 미만`;
    case 'ROBOT_FAULT':
      return d.component ? `${who} · ${FAULT_LABELS[d.component]} 이상` : `${who} · 장애`;
    case 'LONG_WAIT':
      return `${who} · 예약 대기 ${d.waitSeconds ?? 30}초 이상`;
    case 'RULE_VIOLATION':
      return `${who} · ${(d.rule && RULE_LABELS[d.rule]) ?? '통행 규칙 위반'}`;
  }
}

/** "3초 전" · "5분 전" · "2시간 전" · 하루 넘으면 날짜 */
export function relativeTime(iso: string, nowMs: number): string {
  const seconds = Math.floor((nowMs - Date.parse(iso)) / 1000);
  if (seconds < 1) return '방금';
  if (seconds < 60) return `${seconds}초 전`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}분 전`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}시간 전`;
  return new Date(iso).toLocaleDateString('ko-KR', { month: 'short', day: 'numeric' });
}

/** 로봇 코드 → 텔레메트리 robotIndex (AMR-0001 = 0). 형식이 다르면 null */
export function robotIndex(code: string): number | null {
  const match = /^AMR-(\d{4})$/.exec(code);
  if (!match) return null;
  const n = Number(match[1]);
  return n >= 1 ? n - 1 : null;
}

/**
 * 맵 표시 값: 열린 알람의 관련 로봇마다 고리 하나(가장 높은 심각도, 확인 전 CRITICAL이 하나라도 있으면 깜박임),
 * 두 대가 얽힌 데드락은 서로 기다리는 방향 화살표 두 개 (화면설계서 M03-2).
 */
export function alarmOverlayFor(list: readonly Alarm[]): AlarmOverlayData {
  const marks = new Map<number, AlarmMark>();
  const links: AlarmLink[] = [];
  for (const alarm of list) {
    if (alarm.status === 'CLEARED') continue;
    const robots = (alarm.relatedRobots.length > 0 ? alarm.relatedRobots : [alarm.robotCode])
      .map(robotIndex)
      .filter((i): i is number => i !== null);
    const blink = alarm.severity === 'CRITICAL' && alarm.status === 'ACTIVE';
    for (const robot of robots) {
      const prev = marks.get(robot);
      if (!prev) {
        marks.set(robot, { robot, severity: alarm.severity, blink });
        continue;
      }
      const severity =
        SEVERITY_RANK[alarm.severity] < SEVERITY_RANK[prev.severity]
          ? alarm.severity
          : prev.severity;
      marks.set(robot, { robot, severity, blink: prev.blink || blink });
    }
    // 데드락 순환은 서버가 로봇 번호순으로 보내 3대 이상이면 누가 누구를 기다리는지 알 수 없어, 2대일 때만 화살표를 그립니다
    if (alarm.type === 'DEADLOCK' && robots.length === 2) {
      links.push({ from: robots[0], to: robots[1], severity: alarm.severity });
      links.push({ from: robots[1], to: robots[0], severity: alarm.severity });
    }
  }
  return { marks: [...marks.values()], links };
}
