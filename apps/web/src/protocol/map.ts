/**
 * 맵 JSON v1 타입 (protocol/map-v1.md). 기준 구현은 백엔드 sim-core의 WarehouseMapGenerator입니다.
 */
export type NodeType = 'AISLE' | 'RACK' | 'STATION_PICK' | 'STATION_DROP' | 'CHARGER';
export type EdgeKind = 'AISLE' | 'UNDER_RACK';

export type MapNode = {
  id: number;
  x: number;
  y: number;
  type: NodeType;
  /** RACK에만 있음. 통과 전용 열이면 false. */
  parkable?: boolean;
};

export type MapEdge = {
  from: number;
  to: number;
  kind: EdgeKind;
  /** true면 from → to 방향만 지날 수 있습니다. */
  oneway: boolean;
};

export type Station = {
  code: string;
  type: 'STATION_PICK' | 'STATION_DROP' | 'CHARGER';
  node: number;
};

export type Zone = { code: string; x: number; y: number; width: number; height: number };

export type WarehouseMapV1 = {
  version: 1;
  name: string;
  width: number;
  height: number;
  cellSize: number;
  edgeDefaults: { length: number };
  aisleColumns: number[];
  passThroughColumns: number[];
  zones: Zone[];
  stations: Station[];
  chargers: Station[];
  nodes: MapNode[];
  edges: MapEdge[];
};

/** 포켓 칸(스테이션 · 충전소): 목적지일 때만 들어갑니다. */
export function isPocket(type: NodeType): boolean {
  return type === 'STATION_PICK' || type === 'STATION_DROP' || type === 'CHARGER';
}

/** 칸 (row, col)의 노드 id. */
export function nodeId(map: Pick<WarehouseMapV1, 'width'>, row: number, col: number): number {
  return row * map.width + col;
}

/** 좌표(m)가 속한 구역 코드 (A1~F4). */
export function zoneCodeAt(x: number, y: number): string {
  const col = Math.max(0, Math.min(5, Math.floor(x / 10)));
  const row = Math.max(0, Math.min(3, Math.floor(y / 10)));
  return String.fromCharCode(65 + col) + (row + 1);
}

/** JSON 텍스트를 맵 v1로 읽습니다. 형식 버전이 다르면 오류를 냅니다 (조용히 틀린 맵을 그리지 않음). */
export function parseMapV1(text: string): WarehouseMapV1 {
  const map = JSON.parse(text) as WarehouseMapV1;
  if (map.version !== 1) {
    throw new Error(`지원하지 않는 맵 형식 버전입니다: ${String(map.version)}`);
  }
  if (map.nodes.length !== map.width * map.height) {
    throw new Error('맵 노드 수가 width × height와 다릅니다');
  }
  return map;
}

/**
 * 저장소의 기본 맵(protocol/maps/warehouse-v1.json)을 번들에서 읽습니다. 서버 없이 여는 미리보기 · 데모 화면용이고,
 * 라이브 모드는 GET /api/v1/maps/current를 씁니다. 별도 청크로 나뉘어 첫 화면 번들을 키우지 않습니다.
 */
export async function loadBundledMapV1(): Promise<WarehouseMapV1> {
  const mod = await import('@protocol/maps/warehouse-v1.json?raw');
  return parseMapV1(mod.default);
}
