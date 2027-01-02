import type { Schemas } from '@/api/schema';
import { createRandom, type Random } from '@/lib/random';
import type { WarehouseMapV1 } from '@/protocol/map';
import { FLAG_LOADED, ROBOT_STATUS_NAMES, RobotStatusCode } from '@/protocol/telemetry';
import type { MockFleet } from './fleet';

/**
 * 목 로봇 무리(createMockFleet)의 현재 상태와 맞는 REST 데이터(알람 · 미션 · 명령)를 만듭니다.
 * - 활성 알람은 텔레메트리 FLAG_ALARM이 켜진 로봇과 같습니다 (장애 → ROBOT_FAULT, 배터리 20% 미만 → LOW_BATTERY).
 * - 진행 중 미션은 짐을 실은 운행 로봇과 같습니다.
 * - 이력은 지금부터 거슬러 올라가며 만듭니다 (알람 · 명령 24시간, 미션 2시간 — 처리량 KPI 계산용).
 * 시각은 fleet.timeMs() 기준이라 같은 시드면 같은 결과가 나옵니다.
 */

export type MockRecords = {
  alarms: Schemas['Alarm'][];
  missions: Schemas['Mission'][];
  commands: Schemas['Command'][];
};

export type MockRecordsOptions = {
  seed?: number;
  /** 지난 알람 수 (기본 60) */
  alarmHistory?: number;
  /** 지난 명령 수 (기본 40) */
  commandHistory?: number;
  /** 완료 미션을 만들 기간(분, 기본 120) */
  missionHistoryMinutes?: number;
  /** 분당 완료 미션 수 (기본 45 — 설계서 6-6 상한 100대 실험값) */
  missionsPerMinute?: number;
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const USERS = ['operator', 'admin'] as const;

const iso = (ms: number) => new Date(ms).toISOString();

/** 시드 난수로 만든 UUID v4 형식 문자열 (목 데이터 전용) */
function mockUuid(rng: Random): string {
  const hex = Array.from({ length: 32 }, () => rng.int(0, 15).toString(16));
  hex[12] = '4';
  hex[16] = ((rng.int(0, 15) & 0x3) | 0x8).toString(16);
  const s = hex.join('');
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}

function severityFor(type: Schemas['AlarmType'], battery = 100): Schemas['AlarmSeverity'] {
  switch (type) {
    case 'DEADLOCK':
    case 'ROBOT_FAULT':
      return 'CRITICAL';
    case 'COLLISION_RISK':
    case 'RULE_VIOLATION':
      return 'MAJOR';
    case 'LOW_BATTERY':
      return battery < 10 ? 'MAJOR' : 'MINOR';
    case 'LONG_WAIT':
      return 'MINOR';
  }
}

export function createMockRecords(
  fleet: MockFleet,
  map: WarehouseMapV1,
  options: MockRecordsOptions = {},
): MockRecords {
  const rng = createRandom(options.seed ?? 7);
  const now = fleet.timeMs();
  const codes = fleet.robots.map((r) => r.code);
  const telemetry = fleet.telemetry();
  const picks = map.stations.filter((s) => s.type === 'STATION_PICK').map((s) => s.code);
  const drops = map.stations.filter((s) => s.type === 'STATION_DROP').map((s) => s.code);
  const otherRobot = (code: string) => {
    let other = rng.pick(codes);
    while (other === code) other = rng.pick(codes);
    return other;
  };

  // ── 알람 ──────────────────────────────────────────
  type Draft = Omit<Schemas['Alarm'], 'id'>;
  const drafts: Draft[] = [];
  telemetry.forEach((t, index) => {
    const code = codes[index];
    if (t.status === RobotStatusCode.ERROR) {
      const raised = now - rng.int(1, 20) * MINUTE;
      drafts.push({
        type: 'ROBOT_FAULT',
        severity: 'CRITICAL',
        status: 'ACTIVE',
        robotCode: code,
        relatedRobots: [code],
        detail: { component: fleet.faultOf(index) ?? 'LIDAR' },
        raisedAt: iso(raised),
        ackedBy: null,
        ackedAt: null,
        clearedAt: null,
      });
    } else if (t.battery < 20 && t.status !== RobotStatusCode.CHARGING) {
      drafts.push({
        type: 'LOW_BATTERY',
        severity: severityFor('LOW_BATTERY', t.battery),
        status: 'ACTIVE',
        robotCode: code,
        relatedRobots: [code],
        detail: { battery: t.battery },
        raisedAt: iso(now - rng.int(1, 10) * MINUTE),
        ackedBy: null,
        ackedAt: null,
        clearedAt: null,
      });
    }
  });
  // 첫 장애 알람은 확인(ACKED)된 상태로 둡니다 — ACTIVE · ACKED 두 표시를 함께 볼 수 있게
  const firstFault = drafts.find((d) => d.type === 'ROBOT_FAULT');
  if (firstFault) {
    firstFault.status = 'ACKED';
    firstFault.ackedBy = 'operator';
    firstFault.ackedAt = iso(Date.parse(firstFault.raisedAt) + 40_000);
  }

  const historyTypes: Schemas['AlarmType'][] = [
    'LOW_BATTERY',
    'LOW_BATTERY',
    'LONG_WAIT',
    'LONG_WAIT',
    'COLLISION_RISK',
    'DEADLOCK',
    'ROBOT_FAULT',
  ];
  for (let k = 0; k < (options.alarmHistory ?? 60); k++) {
    const type = rng.pick(historyTypes);
    const code = rng.pick(codes);
    const raised = now - rng.int(30 * MINUTE, 24 * HOUR);
    const acked = rng.chance(0.6) ? raised + rng.int(10, 120) * 1000 : null;
    const cleared = (acked ?? raised) + rng.int(5, 600) * 1000;
    const battery = rng.int(5, 19);
    const pair = type === 'DEADLOCK' || type === 'COLLISION_RISK';
    drafts.push({
      type,
      severity: severityFor(type, battery),
      status: 'CLEARED',
      robotCode: code,
      relatedRobots: pair ? [code, otherRobot(code)] : [code],
      detail:
        type === 'ROBOT_FAULT'
          ? { component: rng.pick(['LIDAR', 'DRIVE_L', 'DRIVE_R', 'BUMPER', 'BATTERY'] as const) }
          : type === 'LOW_BATTERY'
            ? { battery }
            : type === 'LONG_WAIT'
              ? { waitSeconds: rng.int(30, 90) }
              : type === 'COLLISION_RISK'
                ? { distanceM: rng.int(50, 79) / 100 }
                : {},
      raisedAt: iso(raised),
      ackedBy: acked === null ? null : rng.pick(USERS),
      ackedAt: acked === null ? null : iso(acked),
      clearedAt: iso(cleared),
    });
  }
  // id는 발생 순서대로, 목록은 최신순
  const alarms = drafts
    .sort((a, b) => Date.parse(a.raisedAt) - Date.parse(b.raisedAt))
    .map((d, k) => ({ id: 900 + k, ...d }))
    .reverse();

  // ── 미션 ──────────────────────────────────────────
  const missions: Schemas['Mission'][] = [];
  let missionId = 50_000;
  const historyMinutes = options.missionHistoryMinutes ?? 120;
  const perMinute = options.missionsPerMinute ?? 45;
  const completedCount = historyMinutes * perMinute;
  const workers = fleet.activeCount > 0 ? codes.slice(0, fleet.activeCount) : codes;
  for (let k = 0; k < completedCount; k++) {
    const completed =
      now - Math.floor(((completedCount - k) / completedCount) * historyMinutes * MINUTE);
    const duration = rng.int(40, 180) * 1000;
    const failed = rng.chance(0.01);
    missions.push({
      id: missionId++,
      robotCode: rng.pick(workers),
      source: rng.chance(0.03) ? 'MANUAL' : 'AUTO',
      fromStation: rng.pick(picks),
      toStation: rng.pick(drops),
      priority: 'NORMAL',
      status: failed ? 'FAILED' : 'COMPLETED',
      progress: null,
      createdAt: iso(completed - duration - rng.int(0, 20) * 1000),
      completedAt: iso(completed),
      durationMs: failed ? null : duration,
    });
  }
  telemetry.forEach((t, index) => {
    if (index >= fleet.activeCount || !(t.flags & FLAG_LOADED)) return;
    missions.push({
      id: missionId++,
      robotCode: codes[index],
      source: rng.chance(0.1) ? 'MANUAL' : 'AUTO',
      fromStation: rng.pick(picks),
      toStation: rng.pick(drops),
      priority: rng.chance(0.1) ? 'HIGH' : 'NORMAL',
      status: 'IN_PROGRESS',
      progress: rng.int(10, 90),
      createdAt: iso(now - rng.int(30, 240) * 1000),
      completedAt: null,
      durationMs: null,
    });
  });
  for (let k = 0; k < 3; k++) {
    missions.push({
      id: missionId++,
      robotCode: null,
      source: 'MANUAL',
      fromStation: rng.pick(picks),
      toStation: rng.pick(drops),
      priority: k === 0 ? 'URGENT' : 'NORMAL',
      status: 'PENDING',
      progress: null,
      createdAt: iso(now - rng.int(5, 60) * 1000),
      completedAt: null,
      durationMs: null,
    });
  }
  missions.reverse();

  // ── 명령 ──────────────────────────────────────────
  const commands: Schemas['Command'][] = [];
  const robotTypes: Schemas['RobotCommandType'][] = ['PAUSE', 'RESUME', 'RETURN_HOME', 'RESET'];
  const pushCommand = (
    target: Schemas['CommandTarget'],
    type: Schemas['CommandType'],
    code: string | null,
    requested: number,
    outcome: 'DONE' | 'FAILED' | 'TIMEOUT' | 'REJECTED',
  ) => {
    const sent = outcome === 'REJECTED' ? null : requested + rng.int(20, 100);
    const acked = sent === null || outcome === 'TIMEOUT' ? null : sent + rng.int(100, 300);
    const completed =
      outcome === 'REJECTED'
        ? requested
        : outcome === 'TIMEOUT'
          ? (sent ?? requested) + 5000
          : (acked ?? requested) + rng.int(200, 1500);
    commands.push({
      id: mockUuid(rng),
      target,
      robotCode: code,
      type,
      status: outcome,
      requestedBy: target === 'FLEET' ? 'admin' : rng.pick(USERS),
      requestedAt: iso(requested),
      sentAt: sent === null ? null : iso(sent),
      ackedAt: acked === null ? null : iso(acked),
      completedAt: iso(completed),
      latencyMs: acked === null ? null : acked - requested,
      failureReason:
        outcome === 'FAILED'
          ? '실행 불가 — 로봇이 명령을 수행할 수 없는 상태입니다'
          : outcome === 'TIMEOUT'
            ? '5초 안에 로봇 응답이 없습니다'
            : outcome === 'REJECTED'
              ? '통신이 끊긴 로봇에는 명령을 보낼 수 없습니다'
              : null,
      idempotencyKey: mockUuid(rng),
    });
  };
  for (let k = 0; k < (options.commandHistory ?? 40); k++) {
    const roll = rng.next();
    const outcome =
      roll < 0.85 ? 'DONE' : roll < 0.9 ? 'FAILED' : roll < 0.95 ? 'TIMEOUT' : 'REJECTED';
    pushCommand(
      'ROBOT',
      rng.pick(robotTypes),
      rng.pick(codes),
      now - rng.int(MINUTE, 24 * HOUR),
      outcome,
    );
  }
  const stopAt = now - rng.int(2 * HOUR, 20 * HOUR);
  pushCommand('FLEET', 'EMERGENCY_STOP_ALL', null, stopAt, 'DONE');
  pushCommand('FLEET', 'RESUME_ALL', null, stopAt + rng.int(30, 120) * 1000, 'DONE');
  commands.sort((a, b) => Date.parse(b.requestedAt) - Date.parse(a.requestedAt));

  return { alarms, missions, commands };
}

/** 목록을 REST 페이지 응답 모양으로 자릅니다 (page는 0부터). */
export function mockPage<T>(
  items: readonly T[],
  page = 0,
  size = 20,
): { content: T[]; page: number; size: number; totalElements: number; totalPages: number } {
  return {
    content: items.slice(page * size, page * size + size),
    page,
    size,
    totalElements: items.length,
    totalPages: Math.ceil(items.length / size),
  };
}

/** GET /missions/stats 목 응답 */
export function mockMissionStats(
  records: MockRecords,
  nowMs: number,
  windowMinutes = 60,
): Schemas['MissionStats'] {
  const from = nowMs - windowMinutes * MINUTE;
  const completed = records.missions.filter(
    (m) => m.status === 'COMPLETED' && m.completedAt !== null && Date.parse(m.completedAt) > from,
  ).length;
  return { window: `${windowMinutes}m`, completed, from: iso(from), to: iso(nowMs) };
}

/** GET /robots/{robotCode} 목 응답 (없는 코드면 null) */
export function mockRobotDetail(
  fleet: MockFleet,
  records: MockRecords,
  code: string,
): Schemas['RobotDetail'] | null {
  const robot = fleet.robots.find((r) => r.code === code);
  if (!robot) return null;
  const now = fleet.telemetry()[robot.index];
  const { target } = fleet.nodes();
  const status = ROBOT_STATUS_NAMES[now.status] ?? null;
  const moving = target[robot.index] >= 0;
  return {
    ...robot,
    modelSpec: fleet.model,
    faultComponent: fleet.faultOf(robot.index),
    currentMission:
      records.missions.find((m) => m.robotCode === code && m.status === 'IN_PROGRESS') ?? null,
    pendingCommand: null,
    recentAlarms: records.alarms.filter((a) => a.robotCode === code).slice(0, 3),
    status,
    // 목 함대는 목적지를 따로 두지 않아 다음 칸까지만 경로로 봅니다
    task: moving ? ((now.flags & FLAG_LOADED) !== 0 ? 'DROP' : 'PICK') : null,
    parked: status === 'IDLE' && !moving,
    loaded: (now.flags & FLAG_LOADED) !== 0,
    goalNodeId: moving ? target[robot.index] : null,
    route: moving ? [target[robot.index]] : [],
  };
}
