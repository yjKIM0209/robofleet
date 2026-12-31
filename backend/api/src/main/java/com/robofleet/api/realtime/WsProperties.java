package com.robofleet.api.realtime;

import java.time.Duration;
import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * WebSocket 설정 ({@code robofleet.ws.*}). 설계서 7-2 · 9-4 · 13-3.
 *
 * @param maxSessions 동시 접속 상한. 넘으면 종료 코드 4001
 * @param idleTimeout 이 시간 동안 {@code ACTIVE}가 없으면 종료 코드 4002
 * @param pingInterval 서버 ping 주기 (연결 유지)
 * @param sendTimeLimit 한 메시지 전송이 이보다 오래 걸리면 느린 세션으로 보고 끊음
 * @param queueLimit 세션별 보낼 메시지 대기열 길이. 넘으면 가장 오래된 메시지를 버림
 * @param allowedOrigins 접속을 허용할 웹 주소 패턴 (예: {@code https://robofleet.pages.dev})
 */
@ConfigurationProperties("robofleet.ws")
public record WsProperties(
        @DefaultValue("20") int maxSessions,
        @DefaultValue("30m") Duration idleTimeout,
        @DefaultValue("15s") Duration pingInterval,
        @DefaultValue("1s") Duration sendTimeLimit,
        @DefaultValue("32") int queueLimit,
        @DefaultValue({"http://localhost:[*]", "http://127.0.0.1:[*]"})
                List<String> allowedOrigins) {}
