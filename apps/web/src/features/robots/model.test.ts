import goldenText from '@protocol/maps/warehouse-v1.json?raw';
import { describe, expect, it } from 'vitest';
import { parseMapV1 } from '@/protocol/map';
import { FLAG_LOADED, RobotStatusCode } from '@/protocol/telemetry';
import type { Command } from './api';
import {
  applyCommand,
  applyCommands,
  commandAvailability,
  commandResultText,
  parseRobotCode,
  partTone,
  pendingCommand,
  positionText,
  robotCodeOf,
  stationCode,
  taskView,
} from './model';

const map = parseMapV1(goldenText);

const command = (over: Partial<Command> = {}): Command => ({
  id: 'c1',
  target: 'ROBOT',
  robotCode: 'AMR-0001',
  type: 'PAUSE',
  status: 'REQUESTED',
  requestedBy: null,
  requestedAt: '2027-01-02T10:00:00.000Z',
  sentAt: null,
  ackedAt: null,
  completedAt: null,
  latencyMs: null,
  failureReason: null,
  idempotencyKey: 'k1',
  ...over,
});

describe('로봇 코드', () => {
  it('번호 ↔ 코드, 검색창 입력은 여러 형식을 받는다', () => {
    expect(robotCodeOf(0)).toBe('AMR-0001');
    expect(robotCodeOf(122)).toBe('AMR-0123');
    for (const text of ['123', '0123', 'AMR-0123', 'amr-123', ' AMR0123 ']) {
      expect(parseRobotCode(text, 1000)).toBe(122);
    }
    expect(parseRobotCode('0', 1000)).toBeNull();
    expect(parseRobotCode('1001', 1000)).toBeNull();
    expect(parseRobotCode('AMR-12a', 1000)).toBeNull();
    expect(parseRobotCode('', 1000)).toBeNull();
  });
});

describe('명령 상태 반영 (화면설계서 M02-6)', () => {
  it('접수 응답이 이벤트보다 늦게 와도 단계가 되돌아가지 않는다', () => {
    let list = applyCommand([], command({ status: 'SENT' }));
    list = applyCommand(list, command({ status: 'DONE', latencyMs: 180 }));
    const done = list;
    list = applyCommand(list, command({ status: 'REQUESTED' }));
    expect(list).toBe(done);
    expect(list[0].status).toBe('DONE');
  });

  it('최신순 최대 5건이고, 가장 최근 것이 안 끝났으면 처리 중', () => {
    let list: Command[] = [];
    for (let i = 0; i < 7; i++) {
      list = applyCommand(
        list,
        command({ id: `c${i}`, status: 'DONE', requestedAt: `2027-01-02T10:00:0${i}.000Z` }),
      );
    }
    expect(list.map((c) => c.id)).toEqual(['c6', 'c5', 'c4', 'c3', 'c2']);
    expect(pendingCommand(list)).toBeNull();
    list = applyCommand(list, command({ id: 'c9', requestedAt: '2027-01-02T10:00:09.000Z' }));
    expect(pendingCommand(list)?.id).toBe('c9');
  });

  it('조회 결과를 캐시에 먼저 들어온 이벤트와 합친다 (조회가 더 오래된 단계면 무시)', () => {
    const cached = [command({ status: 'ACKED' })];
    const fetched = [
      command({ status: 'SENT' }),
      command({ id: 'old', status: 'DONE', requestedAt: '2027-01-02T09:00:00.000Z' }),
    ];
    const merged = applyCommands(cached, fetched);
    expect(merged.map((c) => [c.id, c.status])).toEqual([
      ['c1', 'ACKED'],
      ['old', 'DONE'],
    ]);
    expect(applyCommands(cached, [])).toBe(cached);
  });

  it('결과 문구', () => {
    expect(commandResultText(command({ status: 'DONE', latencyMs: 241 }))).toBe(
      '완료 · 수신 241ms',
    );
    expect(
      commandResultText(command({ status: 'REJECTED', failureReason: '이미 일시정지 상태입니다' })),
    ).toBe('거부 · 이미 일시정지 상태입니다');
    expect(commandResultText(command({ status: 'TIMEOUT', failureReason: '응답 없음' }))).toBe(
      '시간 초과 (5초) · 응답 없음',
    );
    expect(commandResultText(command({ status: 'SENT' }))).toBe('전송 중…');
  });
});

describe('명령 버튼 가능 여부 (서버 거부 규칙과 같게)', () => {
  const at = (status: number, flags = 0) => ({ status, flags });

  it('이동 중: 일시정지 · 복귀만, 짐을 실었으면 복귀 불가', () => {
    const a = commandAvailability(at(RobotStatusCode.MOVING), null, false);
    expect([a.PAUSE.enabled, a.RESUME.enabled, a.RETURN_HOME.enabled, a.RESET.enabled]).toEqual([
      true,
      false,
      true,
      false,
    ]);
    const loaded = commandAvailability(at(RobotStatusCode.MOVING, FLAG_LOADED), null, false);
    expect(loaded.RETURN_HOME).toEqual({
      enabled: false,
      reason: '짐을 실은 로봇은 선반 아래로 갈 수 없습니다. 하역한 뒤 다시 시도하세요',
    });
  });

  it('일시정지면 재개, 장애면 리셋만, 통신 끊김 · 처리 중이면 모두 막음', () => {
    expect(commandAvailability(at(RobotStatusCode.PAUSED), null, false).RESUME.enabled).toBe(true);
    const error = commandAvailability(at(RobotStatusCode.ERROR), null, false);
    expect(
      Object.entries(error)
        .filter(([, v]) => v.enabled)
        .map(([k]) => k),
    ).toEqual(['RESET']);
    const offline = commandAvailability(at(RobotStatusCode.OFFLINE), null, false);
    expect(Object.values(offline).every((v) => !v.enabled)).toBe(true);
    const busy = commandAvailability(at(RobotStatusCode.MOVING), command(), false);
    expect(Object.values(busy).every((v) => !v.enabled)).toBe(true);
  });

  it('미리보기는 복귀를 막는다', () => {
    expect(commandAvailability(at(RobotStatusCode.IDLE), null, true).RETURN_HOME.enabled).toBe(
      false,
    );
  });
});

describe('상태 · 하는 일 문구', () => {
  it('위치는 구역 · 선반 아래 여부 · 좌표', () => {
    expect(positionText({ x: 58, y: 22.04, onRack: true })).toBe('F3 · 선반 아래 (58.0, 22.0)');
    expect(positionText({ x: 3.5, y: 1, onRack: false })).toBe('A1 · 통로 (3.5, 1.0)');
  });

  it('하는 일: 목적지 스테이션 코드와 남은 칸, 주차 · 장애 · 대기', () => {
    const station = map.stations[0];
    const moving = { status: RobotStatusCode.MOVING, onRack: false };
    expect(
      taskView({ task: 'PICK', goalNodeId: station.node, route: [1, 2, 3] }, moving, map),
    ).toEqual({
      title: '피킹하러 가는 중',
      detail: `목적지 ${station.code} · 남은 칸 3`,
    });
    expect(taskView(null, { status: RobotStatusCode.IDLE, onRack: true }, map).title).toBe(
      '선반 아래 주차 중',
    );
    expect(
      taskView(
        { task: 'PICK', goalNodeId: null, route: [] },
        { status: RobotStatusCode.ERROR, onRack: false },
        map,
      ).title,
    ).toBe('장애로 멈춤');
    expect(taskView(null, { status: RobotStatusCode.IDLE, onRack: false }, map).title).toBe(
      '대기 중',
    );
    expect(stationCode(map, map.chargers[0].node)).toBe(map.chargers[0].code);
    expect(stationCode(map, 0)).toBeNull();
  });

  it('부품 칩: 고장 부위만 빨강, 배터리는 잔량, 통신 끊김이면 모두 알 수 없음', () => {
    expect(partTone('DRIVE_R', RobotStatusCode.ERROR, 'DRIVE_R', 80)).toBe('danger');
    expect(partTone('DRIVE_L', RobotStatusCode.ERROR, 'DRIVE_R', 80)).toBe('ok');
    expect(partTone('BATTERY', RobotStatusCode.MOVING, null, 15)).toBe('warn');
    expect(partTone('BATTERY', RobotStatusCode.MOVING, null, 9)).toBe('danger');
    expect(partTone('COMM', RobotStatusCode.OFFLINE, null, 80)).toBe('unknown');
  });
});
