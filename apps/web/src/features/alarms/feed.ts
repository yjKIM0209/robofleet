import type { LiveEvent } from '@/worker/messages';
import { applyAlarm, sortAlarms, type Alarm } from './model';

/** 피드가 쿼리 캐시를 고치는 방법 (테스트에서는 배열 하나로 바꿉니다) */
export type AlarmFeedTarget = {
  /** 캐시에 목록이 있으면 고침 (아직 없으면 아무것도 안 함 — 진행 중인 조회가 반영함) */
  update(change: (list: Alarm[]) => Alarm[]): void;
  /** REST로 다시 맞춤 */
  refetch(): void;
};

/**
 * 실시간 알람 이벤트를 REST 목록과 맞추는 규칙 (설계서 7-3 · 8-4, docs/guide/web-api.md 3장).
 * - HELLO(연결 · 다시 연결): 순번을 기억하고 REST로 다시 맞춥니다 — 끊긴 동안의 변화는 이벤트로 오지 않습니다.
 * - 이벤트: 캐시에 바로 반영. 순번이 HELLO · 직전 이벤트 + 1이 아니면(건너뜀) REST로 다시 맞춥니다.
 * - REST 조회 중에 온 이벤트는 따로 모아 두었다가 응답 목록에 다시 반영합니다. 조회 응답이 그 이벤트보다 먼저 만들어졌을 수 있어서입니다.
 *   이벤트는 알람의 전체 상태라 같은 것을 두 번 반영해도 결과가 같습니다.
 */
export class AlarmFeed {
  private lastSeq: number | null = null;
  private loading = 0;
  private duringLoad: Alarm[] = [];
  private target: AlarmFeedTarget | null = null;

  /** 쿼리 캐시에 붙임. 떼는 함수를 돌려줍니다 */
  attach(target: AlarmFeedTarget): () => void {
    this.target = target;
    return () => {
      if (this.target === target) this.target = null;
    };
  }

  hello(seq: number): void {
    this.lastSeq = seq;
    this.target?.refetch();
  }

  event(event: LiveEvent): void {
    const skipped = this.lastSeq !== null && event.seq !== this.lastSeq + 1;
    this.lastSeq = event.seq;
    if (event.type === 'ALARM_RAISED' || event.type === 'ALARM_UPDATED') {
      const alarm = event.payload;
      if (this.loading > 0) this.duringLoad.push(alarm);
      this.target?.update((list) => applyAlarm(list, alarm));
    }
    // 명령 이벤트도 같은 순번을 쓰므로 순번 확인에는 셉니다 (알람 목록은 그대로)
    if (skipped) this.target?.refetch();
  }

  /** REST 조회를 감쌉니다: 응답을 정렬하고, 조회하는 동안 온 이벤트를 다시 반영합니다 */
  async load(fetchOpen: () => Promise<Alarm[]>): Promise<Alarm[]> {
    this.loading++;
    const from = this.duringLoad.length;
    try {
      let list = sortAlarms(await fetchOpen());
      for (const alarm of this.duringLoad.slice(from)) list = applyAlarm(list, alarm);
      return list;
    } finally {
      this.loading--;
      if (this.loading === 0) this.duringLoad = [];
    }
  }
}

/** 화면에 알람 목록이 하나라 피드도 하나입니다. */
export const alarmFeed = new AlarmFeed();
