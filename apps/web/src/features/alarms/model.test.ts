import { describe, expect, it } from 'vitest';
import {
  alarmOverlayFor,
  applyAlarm,
  bannerAlarm,
  clearRobotFaults,
  countBySeverity,
  describeAlarm,
  relativeTime,
  robotIndex,
  sortAlarms,
  type Alarm,
} from './model';

const T0 = Date.UTC(2027, 0, 15, 9, 0, 0);
const at = (seconds: number) => new Date(T0 + seconds * 1000).toISOString();

function alarm(id: number, over: Partial<Alarm> = {}): Alarm {
  return {
    id,
    type: 'LOW_BATTERY',
    severity: 'MINOR',
    status: 'ACTIVE',
    robotCode: 'AMR-0001',
    relatedRobots: ['AMR-0001'],
    detail: { battery: 16 },
    raisedAt: at(id),
    ackedBy: null,
    ackedAt: null,
    clearedAt: null,
    ...over,
  };
}

describe('알람 콘솔 정렬 · 반영 (화면설계서 M03-1 · 설계서 8-4)', () => {
  it('심각도 → 최신순, 같은 시각이면 id가 큰 것 먼저', () => {
    const list = sortAlarms([
      alarm(1, { severity: 'MINOR' }),
      alarm(2, { severity: 'CRITICAL', raisedAt: at(0) }),
      alarm(3, { severity: 'MAJOR' }),
      alarm(4, { severity: 'CRITICAL', raisedAt: at(10) }),
      alarm(5, { severity: 'CRITICAL', raisedAt: at(10) }),
    ]);
    expect(list.map((a) => a.id)).toEqual([5, 4, 2, 3, 1]);
  });

  it('이벤트 반영: 새 알람은 넣고, 같은 id는 바꾸고, 해소되면 빼며, 같은 이벤트를 두 번 반영해도 같다', () => {
    let list: Alarm[] = [alarm(1)];
    list = applyAlarm(list, alarm(2, { severity: 'CRITICAL', type: 'DEADLOCK' }));
    expect(list.map((a) => a.id)).toEqual([2, 1]);
    const acked = alarm(2, { severity: 'CRITICAL', status: 'ACKED', ackedAt: at(30) });
    list = applyAlarm(applyAlarm(list, acked), acked);
    expect(list).toHaveLength(2);
    expect(list[0].status).toBe('ACKED');
    list = applyAlarm(list, alarm(1, { status: 'CLEARED', clearedAt: at(40) }));
    expect(list.map((a) => a.id)).toEqual([2]);
    // 목록에 없던 알람의 해소는 아무것도 바꾸지 않음
    expect(applyAlarm(list, alarm(9, { status: 'CLEARED' })).map((a) => a.id)).toEqual([2]);
  });

  it('미리보기 리셋: 그 로봇의 장애 알람만 빼고, 없으면 같은 배열', () => {
    const list = [
      alarm(1, { type: 'ROBOT_FAULT', robotCode: 'AMR-0113' }),
      alarm(2, { type: 'LOW_BATTERY', robotCode: 'AMR-0113' }),
      alarm(3, { type: 'ROBOT_FAULT', robotCode: 'AMR-0114' }),
    ];
    expect(clearRobotFaults(list, 'AMR-0113').map((a) => a.id)).toEqual([2, 3]);
    expect(clearRobotFaults(list, 'AMR-0999')).toBe(list);
  });

  it('심각도별 개수와 배너(확인 전 CRITICAL 중 가장 최근 것)', () => {
    const list = [
      alarm(1, { severity: 'CRITICAL', raisedAt: at(5) }),
      alarm(2, { severity: 'CRITICAL', raisedAt: at(9), status: 'ACKED' }),
      alarm(3, { severity: 'CRITICAL', raisedAt: at(7) }),
      alarm(4, { severity: 'MAJOR' }),
    ];
    expect(countBySeverity(list)).toEqual({ ALL: 4, CRITICAL: 3, MAJOR: 1, MINOR: 0 });
    expect(bannerAlarm(list)).toEqual({ alarm: list[2], more: 1 });
    expect(bannerAlarm(list.filter((a) => a.status === 'ACKED' || a.severity !== 'CRITICAL'))).toBe(
      null,
    );
  });
});

describe('알람 문구', () => {
  it('종류별 설명: 관련 로봇 + 부가 정보', () => {
    const deadlock = alarm(1, {
      type: 'DEADLOCK',
      relatedRobots: ['AMR-0016', 'AMR-0585'],
      detail: { nodeId: 120, waitSeconds: 3 },
    });
    expect(describeAlarm(deadlock)).toBe(
      'AMR-0016 ↔ AMR-0585 · 서로 다음 칸을 기다리는 중 (3초 이상)',
    );
    expect(describeAlarm(alarm(2, { type: 'ROBOT_FAULT', detail: { component: 'DRIVE_R' } }))).toBe(
      'AMR-0001 · 구동 모터 (우) 이상',
    );
    expect(describeAlarm(alarm(3, { type: 'LOW_BATTERY', detail: { battery: 8 } }))).toBe(
      'AMR-0001 · 배터리 8%',
    );
    expect(
      describeAlarm(
        alarm(4, {
          type: 'COLLISION_RISK',
          relatedRobots: ['AMR-0001', 'AMR-0002'],
          detail: { distanceM: 0.7 },
        }),
      ),
    ).toBe('AMR-0001 ↔ AMR-0002 · 간격 0.70m (0.8m 미만)');
    expect(describeAlarm(alarm(5, { type: 'LONG_WAIT', detail: { waitSeconds: 31 } }))).toBe(
      'AMR-0001 · 예약 대기 31초 이상',
    );
    expect(
      describeAlarm(alarm(6, { type: 'RULE_VIOLATION', detail: { rule: 'LOADED_ON_RACK' } })),
    ).toBe('AMR-0001 · 짐을 실은 채 선반 칸에 있음');
    expect(describeAlarm(alarm(7, { type: 'RULE_VIOLATION', detail: { rule: 'NEW_RULE' } }))).toBe(
      'AMR-0001 · 통행 규칙 위반',
    );
  });

  it('상대 시각', () => {
    expect(relativeTime(at(0), T0 + 400)).toBe('방금');
    expect(relativeTime(at(0), T0 - 2000)).toBe('방금'); // 시계가 조금 앞선 서버
    expect(relativeTime(at(0), T0 + 59_000)).toBe('59초 전');
    expect(relativeTime(at(0), T0 + 7 * 60_000)).toBe('7분 전');
    expect(relativeTime(at(0), T0 + 3 * 3_600_000)).toBe('3시간 전');
    expect(relativeTime(at(0), T0 + 30 * 3_600_000)).toMatch(/1월\s?15일/);
  });

  it('로봇 코드 → 텔레메트리 번호', () => {
    expect(robotIndex('AMR-0001')).toBe(0);
    expect(robotIndex('AMR-1000')).toBe(999);
    expect(robotIndex('AMR-0000')).toBe(null);
    expect(robotIndex('ROBOT-1')).toBe(null);
  });
});

describe('맵 알람 표시 (화면설계서 M03-2)', () => {
  it('로봇마다 고리 하나: 가장 높은 심각도, 확인 전 CRITICAL이면 깜박임. 2대 데드락은 서로 기다리는 화살표 두 개', () => {
    const overlay = alarmOverlayFor([
      alarm(1, {
        type: 'DEADLOCK',
        severity: 'CRITICAL',
        robotCode: 'AMR-0016',
        relatedRobots: ['AMR-0016', 'AMR-0585'],
      }),
      alarm(2, { robotCode: 'AMR-0016', relatedRobots: ['AMR-0016'] }),
      alarm(3, {
        type: 'ROBOT_FAULT',
        severity: 'CRITICAL',
        status: 'ACKED',
        robotCode: 'AMR-0100',
        relatedRobots: ['AMR-0100'],
      }),
    ]);
    expect(overlay.marks).toEqual([
      { robot: 15, severity: 'CRITICAL', blink: true },
      { robot: 584, severity: 'CRITICAL', blink: true },
      { robot: 99, severity: 'CRITICAL', blink: false },
    ]);
    expect(overlay.links).toEqual([
      { from: 15, to: 584, severity: 'CRITICAL' },
      { from: 584, to: 15, severity: 'CRITICAL' },
    ]);
  });

  it('3대 이상 데드락은 기다리는 순서를 알 수 없어 고리만', () => {
    const overlay = alarmOverlayFor([
      alarm(1, {
        type: 'DEADLOCK',
        severity: 'CRITICAL',
        relatedRobots: ['AMR-0001', 'AMR-0002', 'AMR-0003'],
      }),
    ]);
    expect(overlay.marks).toHaveLength(3);
    expect(overlay.links).toEqual([]);
  });
});
