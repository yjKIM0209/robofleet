import { describe, expect, it } from 'vitest';
import goldenText from '../../../../protocol/maps/warehouse-v1.json?raw';
import { isPocket, nodeId, parseMapV1, zoneCodeAt, type MapEdge } from './map';

const map = parseMapV1(goldenText);

describe('맵 JSON v1 골든 파일 (protocol/maps/warehouse-v1.json)', () => {
  it('크기와 개수가 설계서 6-1과 같다', () => {
    expect(map.width).toBe(60);
    expect(map.height).toBe(40);
    expect(map.nodes).toHaveLength(2_400);
    expect(map.nodes.every((n, i) => n.id === i)).toBe(true);
    expect(map.stations.filter((s) => s.type === 'STATION_PICK')).toHaveLength(15);
    expect(map.stations.filter((s) => s.type === 'STATION_DROP')).toHaveLength(15);
    expect(map.chargers).toHaveLength(40);
    expect(map.zones).toHaveLength(24);
    expect(map.aisleColumns).toHaveLength(7);
    expect(map.passThroughColumns).toHaveLength(6);
  });

  it('노드 좌표는 칸 중심이고, 스테이션 · 충전소 노드 종류가 맞다', () => {
    for (const n of map.nodes) {
      expect(n.x).toBe((n.id % map.width) + 0.5);
      expect(n.y).toBe(Math.floor(n.id / map.width) + 0.5);
    }
    for (const s of [...map.stations, ...map.chargers]) {
      expect(map.nodes[s.node].type).toBe(s.type);
    }
  });

  it('엣지는 이웃한 칸끼리만 잇고, 선반 칸에 닿으면 UNDER_RACK이다', () => {
    const seen = new Set<string>();
    for (const e of map.edges) {
      const a = map.nodes[e.from];
      const b = map.nodes[e.to];
      expect(Math.abs(a.x - b.x) + Math.abs(a.y - b.y)).toBe(1);
      expect(e.kind === 'UNDER_RACK').toBe(a.type === 'RACK' || b.type === 'RACK');
      const key = [Math.min(e.from, e.to), Math.max(e.from, e.to)].join('-');
      expect(seen.has(key)).toBe(false);
      seen.add(key);
    }
  });

  it('외곽 순환로는 반시계 방향이다', () => {
    const edge = (from: number, to: number): MapEdge | undefined =>
      map.edges.find((e) => (e.from === from && e.to === to) || (e.from === to && e.to === from));
    const oneway = (from: number, to: number) => {
      const e = edge(from, to);
      expect(e?.oneway).toBe(true);
      expect(e?.from).toBe(from);
    };
    oneway(nodeId(map, 1, 21), nodeId(map, 1, 20)); // 위쪽: 왼쪽으로
    oneway(nodeId(map, 20, 1), nodeId(map, 21, 1)); // 왼쪽: 아래로
    oneway(nodeId(map, 38, 20), nodeId(map, 38, 21)); // 아래쪽: 오른쪽으로
    oneway(nodeId(map, 21, 58), nodeId(map, 20, 58)); // 오른쪽: 위로
  });

  it('짐 실은 로봇은 선반 밑 없이 모든 피킹에서 모든 하역으로 갈 수 있다', () => {
    const out: number[][] = map.nodes.map(() => []);
    for (const e of map.edges) {
      if (map.nodes[e.to].type !== 'RACK') out[e.from].push(e.to);
      if (!e.oneway && map.nodes[e.from].type !== 'RACK') out[e.to].push(e.from);
    }
    const reach = (start: number) => {
      const seen = new Uint8Array(map.nodes.length);
      const queue = [start];
      seen[start] = 1;
      for (let h = 0; h < queue.length; h++) {
        const u = queue[h];
        if (u !== start && isPocket(map.nodes[u].type)) continue;
        for (const v of out[u]) {
          if (!seen[v]) {
            seen[v] = 1;
            queue.push(v);
          }
        }
      }
      return seen;
    };
    for (const pick of map.stations.filter((s) => s.type === 'STATION_PICK')) {
      const seen = reach(pick.node);
      for (const drop of map.stations.filter((s) => s.type === 'STATION_DROP')) {
        expect(seen[drop.node], `${pick.code} → ${drop.code}`).toBe(1);
      }
    }
  });

  it('구역 코드는 10m 단위 (A1~F4)', () => {
    expect(zoneCodeAt(0.5, 0.5)).toBe('A1');
    expect(zoneCodeAt(59.5, 39.5)).toBe('F4');
    expect(zoneCodeAt(25, 15)).toBe('C2');
  });

  it('다른 형식 버전은 읽지 않는다', () => {
    expect(() => parseMapV1(JSON.stringify({ ...map, version: 2 }))).toThrow();
  });
});
