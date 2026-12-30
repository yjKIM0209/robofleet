/**
 * 텔레메트리 바이너리 v1 (protocol/telemetry-v1.md, 설계서 7-2). 리틀 엔디언.
 * 기준 구현은 백엔드 sim-core의 TelemetryEncoder이고, protocol/golden/의 골든 샘플로 양쪽을 함께 테스트합니다.
 */
export const TELEMETRY_MAGIC = 0x5246; // 바이트로는 46 52
export const TELEMETRY_VERSION = 1;
export const TELEMETRY_TYPE_SNAPSHOT = 1;
export const HEADER_BYTES = 20;
export const ROBOT_RECORD_BYTES = 16;
export const HEADING_SCALE = 10_000;

/** flags bit0: 짐을 싣고 있음 */
export const FLAG_LOADED = 1;
/** flags bit1: 활성 알람 있음 */
export const FLAG_ALARM = 1 << 1;
/** flags bit2: 처리 중인 명령 있음 */
export const FLAG_COMMAND = 1 << 2;

/** status 바이트 값 (설계서 6-2). 짐 여부는 상태가 아니라 FLAG_LOADED입니다. */
export const RobotStatusCode = {
  IDLE: 0,
  MOVING: 1,
  LOADING: 2,
  CHARGING: 3,
  PAUSED: 4,
  WAITING: 5,
  ERROR: 6,
  OFFLINE: 7,
} as const;
export type RobotStatusName = keyof typeof RobotStatusCode;
/** status 코드 → 이름 (배열 위치 = 코드) */
export const ROBOT_STATUS_NAMES: readonly RobotStatusName[] = [
  'IDLE',
  'MOVING',
  'LOADING',
  'CHARGING',
  'PAUSED',
  'WAITING',
  'ERROR',
  'OFFLINE',
];

/** 로봇 수에 따른 스냅샷 한 프레임의 크기(바이트). */
export function frameBytes(robotCount: number): number {
  return HEADER_BYTES + ROBOT_RECORD_BYTES * robotCount;
}

/** 디코딩 결과. 로봇 값은 필드별 배열(SoA)이라 Worker → 메인 스레드로 복사 없이 넘길 수 있습니다 (설계서 8-1). */
export type TelemetryFrame = {
  tick: number;
  serverTimeMs: number;
  count: number;
  robotIndex: Uint16Array;
  x: Float32Array;
  y: Float32Array;
  /** 회전각(rad), −π ~ π */
  heading: Float32Array;
  battery: Uint8Array;
  status: Uint8Array;
  flags: Uint8Array;
};

export class TelemetryDecodeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TelemetryDecodeError';
  }
}

/**
 * 스냅샷 한 프레임을 디코딩합니다. 형식이 맞지 않으면 TelemetryDecodeError를 던집니다
 * (모르는 버전 · 잘린 프레임을 조용히 틀린 값으로 그리지 않음).
 */
export function decodeTelemetry(data: ArrayBuffer | ArrayBufferView): TelemetryFrame {
  const view =
    data instanceof ArrayBuffer
      ? new DataView(data)
      : new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (view.byteLength < HEADER_BYTES) {
    throw new TelemetryDecodeError(`프레임이 헤더보다 짧습니다: ${view.byteLength}바이트`);
  }
  const magic = view.getUint16(0, true);
  const version = view.getUint8(2);
  const type = view.getUint8(3);
  if (magic !== TELEMETRY_MAGIC) {
    throw new TelemetryDecodeError(`magic 값이 다릅니다: 0x${magic.toString(16)}`);
  }
  if (version !== TELEMETRY_VERSION) {
    throw new TelemetryDecodeError(`지원하지 않는 프로토콜 버전입니다: ${version}`);
  }
  if (type !== TELEMETRY_TYPE_SNAPSHOT) {
    throw new TelemetryDecodeError(`알 수 없는 메시지 종류입니다: ${type}`);
  }
  const count = view.getUint16(16, true);
  if (view.byteLength !== frameBytes(count)) {
    throw new TelemetryDecodeError(
      `프레임 길이가 맞지 않습니다: ${view.byteLength}바이트 (로봇 ${count}대면 ${frameBytes(count)}바이트)`,
    );
  }
  const frame: TelemetryFrame = {
    tick: view.getUint32(4, true),
    serverTimeMs: view.getFloat64(8, true),
    count,
    robotIndex: new Uint16Array(count),
    x: new Float32Array(count),
    y: new Float32Array(count),
    heading: new Float32Array(count),
    battery: new Uint8Array(count),
    status: new Uint8Array(count),
    flags: new Uint8Array(count),
  };
  for (let i = 0, o = HEADER_BYTES; i < count; i++, o += ROBOT_RECORD_BYTES) {
    frame.robotIndex[i] = view.getUint16(o, true);
    frame.x[i] = view.getFloat32(o + 2, true);
    frame.y[i] = view.getFloat32(o + 6, true);
    frame.heading[i] = view.getInt16(o + 10, true) / HEADING_SCALE;
    frame.battery[i] = view.getUint8(o + 12);
    frame.status[i] = view.getUint8(o + 13);
    frame.flags[i] = view.getUint8(o + 14);
  }
  return frame;
}

/** 회전각(rad)을 −π ~ π로 정규화한 뒤 rad × 10,000을 반올림한 정수 (Java TelemetryEncoder.headingToRaw와 같음). */
export function headingToRaw(rad: number): number {
  const twoPi = 2 * Math.PI;
  // Java Math.IEEEremainder와 같게: 몫을 짝수 쪽으로 반올림
  const q = rad / twoPi;
  let n = Math.round(q);
  // Math.round는 0.5를 +∞ 쪽으로 올리므로, 정확히 절반이고 홀수가 되면 한 칸 내려 짝수로 맞춤
  if (Math.abs(q - Math.trunc(q)) === 0.5 && n % 2 !== 0) n -= 1;
  const normalized = rad - n * twoPi;
  // Java Math.round와 같게: 0.5는 +∞ 쪽으로
  return Math.floor(normalized * HEADING_SCALE + 0.5);
}

/** 인코딩할 로봇 한 대의 값 (목 데이터 · 테스트용. 실제 방송은 서버가 인코딩합니다). */
export type RobotTelemetryInput = {
  robotIndex: number;
  x: number;
  y: number;
  headingRad: number;
  battery: number;
  status: number;
  flags: number;
};

/** 스냅샷을 인코딩합니다. 서버 인코더와 같은 바이트를 만듭니다 (골든 샘플로 확인). */
export function encodeTelemetry(
  tick: number,
  serverTimeMs: number,
  robots: readonly RobotTelemetryInput[],
): ArrayBuffer {
  const buf = new ArrayBuffer(frameBytes(robots.length));
  const view = new DataView(buf);
  view.setUint16(0, TELEMETRY_MAGIC, true);
  view.setUint8(2, TELEMETRY_VERSION);
  view.setUint8(3, TELEMETRY_TYPE_SNAPSHOT);
  view.setUint32(4, tick >>> 0, true);
  view.setFloat64(8, serverTimeMs, true);
  view.setUint16(16, robots.length, true);
  view.setUint16(18, 0, true);
  robots.forEach((r, i) => {
    const o = HEADER_BYTES + i * ROBOT_RECORD_BYTES;
    view.setUint16(o, r.robotIndex, true);
    view.setFloat32(o + 2, r.x, true);
    view.setFloat32(o + 6, r.y, true);
    view.setInt16(o + 10, headingToRaw(r.headingRad), true);
    view.setUint8(o + 12, Math.max(0, Math.min(100, r.battery)));
    view.setUint8(o + 13, r.status);
    view.setUint8(o + 14, r.flags);
    view.setUint8(o + 15, 0);
  });
  return buf;
}
