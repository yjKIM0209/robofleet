import goldenText from '@protocol/maps/warehouse-v1.json?raw';
import { describe, expect, it } from 'vitest';
import { parseMapV1 } from '@/protocol/map';
import { FLAG_ALARM, FLAG_LOADED } from '@/protocol/telemetry';
import { createMockFleet } from './fleet';
import { createMockRecords, mockMissionStats, mockPage, mockRobotDetail } from './records';

const map = parseMapV1(goldenText);
const fleet = createMockFleet(map);
const records = createMockRecords(fleet, map);
const now = fleet.timeMs();
const codes = new Set(fleet.robots.map((r) => r.code));
const t = (s: string | null) => (s === null ? Number.NaN : Date.parse(s));

describe('목 REST 데이터 (createMockRecords)', () => {
  it('같은 시드면 같은 결과', () => {
    const again = createMockRecords(createMockFleet(map), map);
    expect(again).toEqual(records);
  });

  it('활성 알람이 있는 로봇 = 텔레메트리 FLAG_ALARM이 켜진 로봇', () => {
    const fromAlarms = new Set(
      records.alarms.filter((a) => a.status !== 'CLEARED').map((a) => a.robotCode),
    );
    const fromFlags = new Set(
      fleet
        .telemetry()
        .filter((r) => r.flags & FLAG_ALARM)
        .map((r) => fleet.robots[r.robotIndex].code),
    );
    expect(fromAlarms).toEqual(fromFlags);
    expect(fromAlarms.size).toBeGreaterThan(0);
    for (const a of records.alarms.filter(
      (x) => x.type === 'ROBOT_FAULT' && x.status !== 'CLEARED',
    )) {
      const index = fleet.robots.find((r) => r.code === a.robotCode)?.index ?? -1;
      expect(a.detail.component).toBe(fleet.faultOf(index));
    }
  });

  it('알람: id가 겹치지 않고, 최신순이며, 발생 ≤ 확인 ≤ 해소, 이력은 24시간 안', () => {
    const ids = records.alarms.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (let k = 1; k < records.alarms.length; k++) {
      expect(t(records.alarms[k - 1].raisedAt)).toBeGreaterThanOrEqual(
        t(records.alarms[k].raisedAt),
      );
    }
    for (const a of records.alarms) {
      expect(codes.has(a.robotCode)).toBe(true);
      expect(a.relatedRobots[0]).toBe(a.robotCode);
      expect(t(a.raisedAt)).toBeGreaterThan(now - 24 * 3_600_000);
      if (a.ackedAt) expect(t(a.ackedAt)).toBeGreaterThanOrEqual(t(a.raisedAt));
      if (a.clearedAt) expect(t(a.clearedAt)).toBeGreaterThanOrEqual(t(a.ackedAt ?? a.raisedAt));
      expect(a.status === 'CLEARED').toBe(a.clearedAt !== null);
      expect(a.status === 'ACTIVE').toBe(a.ackedAt === null && a.clearedAt === null);
    }
    expect(records.alarms.some((a) => a.type === 'RULE_VIOLATION')).toBe(false);
  });

  it('미션: 진행 중 = 짐 실은 운행 로봇, 스테이션은 맵에 있는 코드, 처리량은 분당 45건 수준', () => {
    const loaded = new Set(
      fleet
        .telemetry()
        .filter((r) => r.robotIndex < fleet.activeCount && r.flags & FLAG_LOADED)
        .map((r) => fleet.robots[r.robotIndex].code),
    );
    const inProgress = records.missions.filter((m) => m.status === 'IN_PROGRESS');
    expect(new Set(inProgress.map((m) => m.robotCode))).toEqual(loaded);
    const picks = new Set(map.stations.filter((s) => s.type === 'STATION_PICK').map((s) => s.code));
    const drops = new Set(map.stations.filter((s) => s.type === 'STATION_DROP').map((s) => s.code));
    for (const m of records.missions) {
      expect(picks.has(m.fromStation)).toBe(true);
      expect(drops.has(m.toStation)).toBe(true);
      expect(m.progress !== null).toBe(m.status === 'IN_PROGRESS');
      expect(m.robotCode === null).toBe(m.status === 'PENDING');
    }
    const stats = mockMissionStats(records, now);
    expect(stats.window).toBe('60m');
    expect(stats.completed).toBeGreaterThan(40 * 60);
    expect(stats.completed).toBeLessThanOrEqual(45 * 60);
  });

  it('명령: 상태와 시각이 맞고, 전체 명령은 로봇 코드가 없다', () => {
    for (const c of records.commands) {
      expect(c.target === 'FLEET').toBe(c.robotCode === null);
      if (c.robotCode) expect(codes.has(c.robotCode)).toBe(true);
      expect(c.failureReason === null).toBe(c.status === 'DONE');
      if (c.status === 'DONE') {
        expect(t(c.sentAt)).toBeGreaterThanOrEqual(t(c.requestedAt));
        expect(t(c.ackedAt)).toBeGreaterThanOrEqual(t(c.sentAt));
        expect(t(c.completedAt)).toBeGreaterThanOrEqual(t(c.ackedAt));
        expect(c.latencyMs).toBe(t(c.ackedAt) - t(c.requestedAt));
      }
      if (c.status === 'REJECTED') expect(c.sentAt).toBeNull();
      if (c.status === 'TIMEOUT') expect(c.ackedAt).toBeNull();
      expect(c.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    }
    expect(records.commands.filter((c) => c.target === 'FLEET')).toHaveLength(2);
  });

  it('페이지 · 로봇 상세 응답 모양', () => {
    const page = mockPage(records.alarms, 1, 20);
    expect(page.page).toBe(1);
    expect(page.content).toEqual(records.alarms.slice(20, 40));
    expect(page.totalElements).toBe(records.alarms.length);
    expect(page.totalPages).toBe(Math.ceil(records.alarms.length / 20));

    const faulty = fleet.robots.find((r) => fleet.faultOf(r.index) !== null);
    const detail = mockRobotDetail(fleet, records, faulty?.code ?? '');
    expect(detail?.faultComponent).not.toBeNull();
    expect(detail?.modelSpec.maxSpeedMps).toBe(1.5);
    expect(detail?.recentAlarms.length).toBeGreaterThan(0);
    expect(mockRobotDetail(fleet, records, 'AMR-9999')).toBeNull();
  });
});
