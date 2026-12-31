package com.robofleet.api.realtime;

import com.robofleet.api.sim.SimState;

/**
 * 연결 직후 한 번 보내는 {@code HELLO}의 payload.
 *
 * @param protocolVersion 텔레메트리 · 이벤트 프로토콜 버전
 * @param tickHz 텔레메트리 주기 (Hz)
 * @param seq 현재 이벤트 순번 (다음 이벤트는 seq + 1)
 * @param sim 시뮬레이터 상태
 */
public record HelloPayload(int protocolVersion, int tickHz, long seq, SimState sim) {}
