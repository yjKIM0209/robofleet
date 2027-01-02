import { createStore } from 'zustand/vanilla';

/**
 * 선택한 로봇 · 따라가기 · 경로선 (화면설계서 D-9 · M02-9). React 기능(로봇 상세 · 알람 · 맵 도구)과 렌더 티커가 함께 씁니다.
 * - 고르는 곳: 맵 클릭 · 코드 검색 · 알람 위치 보기 · 주소 `/?robot=`. 고르면 따라가기가 기본으로 켜집니다.
 * - 따라가기를 끄는 것: 맵 드래그 · 맞춤 · Esc · 선택 해제(×) · 상세 패널 버튼. 휠 줌은 유지합니다.
 * - 티커는 구독하지 않고 매 프레임 `getState()`로 읽습니다 (docs/guide/web-realtime.md 4장).
 * 로봇 번호 = 텔레메트리 robotIndex (AMR-0001 = 0).
 */
export type SelectionState = {
  robot: number | null;
  follow: boolean;
  /** 고를 때마다 1씩 늘어남 (같은 로봇을 다시 골라도). 패널이 상세 탭으로 바꾸고, 카메라가 그 로봇으로 한 번 옮겨 갈 때 씀 */
  seq: number;
  /** 선택 로봇이 지날 칸 id (로봇 상세가 서버 응답에서 넣음). 다른 로봇 것이면 그리지 않음 */
  route: { robot: number; nodes: readonly number[] } | null;
};

export type SelectionActions = {
  select(robot: number): void;
  clear(): void;
  setFollow(follow: boolean): void;
  setRoute(robot: number, nodes: readonly number[]): void;
};

export type SelectionStore = ReturnType<typeof createSelectionStore>;

export function createSelectionStore() {
  return createStore<SelectionState & SelectionActions>()((set, get) => ({
    robot: null,
    follow: false,
    seq: 0,
    route: null,
    select(robot) {
      const keepRoute = get().route?.robot === robot;
      set((s) => ({
        robot,
        follow: true,
        seq: s.seq + 1,
        route: keepRoute ? s.route : null,
      }));
    },
    clear() {
      if (get().robot === null) return;
      set((s) => ({ robot: null, follow: false, seq: s.seq + 1, route: null }));
    },
    setFollow(follow) {
      const s = get();
      const next = follow && s.robot !== null;
      if (s.follow !== next) set({ follow: next });
    },
    setRoute(robot, nodes) {
      const s = get();
      if (s.robot !== robot) return;
      if (s.route?.robot === robot && sameNodes(s.route.nodes, nodes)) return;
      set({ route: { robot, nodes } });
    },
  }));
}

function sameNodes(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** 화면에 맵이 하나라 선택도 하나입니다. */
export const selection = createSelectionStore();
