package com.robofleet.api.realtime;

import java.time.Clock;
import java.util.function.LongFunction;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketMessage;
import org.springframework.web.socket.WebSocketSession;
import tools.jackson.databind.json.JsonMapper;

/**
 * JSON 이벤트 발행 ({@code protocol/ws-v1.md}): 순번 {@code seq}를 하나 올리고 모든 세션 대기열에 넣습니다.
 *
 * <p>순번 증가 · 대기열 넣기와 새 세션 등록(HELLO의 현재 seq)을 같은 잠금 안에서 해서, 접속하는 순간 발행된 이벤트도 순번이 어긋나지 않습니다 — HELLO의
 * seq 다음 번호부터 빠짐없이 받습니다.
 */
@Component
public class EventPublisher {

    private final SessionRegistry sessions;
    private final EventSequence sequence;
    private final JsonMapper json;
    private final Clock clock;

    public EventPublisher(
            SessionRegistry sessions, EventSequence sequence, JsonMapper json, Clock clock) {
        this.sessions = sessions;
        this.sequence = sequence;
        this.json = json;
        this.clock = clock;
    }

    /** 이벤트 하나를 발행하고 그 순번을 돌려줍니다. */
    public synchronized long publish(String type, Object payload) {
        long seq = sequence.next();
        TextMessage message =
                new TextMessage(
                        json.writeValueAsString(new WsEvent<>(type, seq, clock.millis(), payload)));
        for (FleetClient client : sessions.clients()) {
            client.offer(message);
        }
        return seq;
    }

    /** 새 세션 등록: 지금 순번으로 첫 메시지(HELLO)를 만들어 먼저 넣고 방송 대상에 넣습니다. 상한을 넘으면 null. */
    synchronized FleetClient open(
            WebSocketSession session, LongFunction<WebSocketMessage<?>> hello) {
        return sessions.open(session, hello.apply(sequence.current()));
    }
}
