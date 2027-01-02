package com.robofleet.api.command;

import java.time.Instant;
import java.util.UUID;

/**
 * 명령 중계(틱 스레드)가 낸 상태 변화 한 건. 명령 서비스가 받아 저장 스레드에서 DB에 반영하고 알립니다.
 *
 * @param robot 텔레메트리 robotIndex
 * @param reason 실패 · 거부 이유 (아니면 null)
 */
public record CommandEvent(UUID id, int robot, CommandStatus status, Instant at, String reason) {}
