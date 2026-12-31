package com.robofleet.api.realtime;

/**
 * 서버 → 클라이언트 JSON 이벤트 봉투 ({@code protocol/ws-v1.md}). {@code payload}는 REST 응답과 같은 스키마입니다 (ADR
 * 0015).
 *
 * @param type 이벤트 종류 ({@code HELLO} · {@code ALARM_RAISED} …)
 * @param seq 이벤트 순번. 건너뛰면 클라이언트가 REST로 다시 맞춥니다
 * @param ts 서버 시각 (epoch ms)
 */
public record WsEvent<T>(String type, long seq, long ts, T payload) {}
