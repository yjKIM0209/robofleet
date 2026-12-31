package com.robofleet.api.realtime;

import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.Gauge;
import io.micrometer.core.instrument.MeterRegistry;
import java.time.Clock;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.PingMessage;
import org.springframework.web.socket.WebSocketMessage;
import org.springframework.web.socket.WebSocketSession;

/**
 * 접속 중인 세션 목록과 연결 관리 (설계서 9-4 · 13-3).
 *
 * <ul>
 *   <li>동시 접속 상한을 넘으면 종료 코드 4001로 끊습니다.
 *   <li>1초마다: 느린 세션(한 메시지가 {@code sendTimeLimit}보다 오래 걸림) · 무조작 세션(4002)을 끊고, 15초마다 ping을 보냅니다.
 * </ul>
 */
@Component
public class SessionRegistry {

    /** 동시 접속 상한 초과 (protocol/ws-v1.md) */
    public static final CloseStatus FULL = new CloseStatus(4001, "too many sessions");

    /** 무조작 종료 (protocol/ws-v1.md) */
    public static final CloseStatus IDLE = new CloseStatus(4002, "idle");

    private static final Logger log = LoggerFactory.getLogger(SessionRegistry.class);

    private final WsProperties props;
    private final Clock clock;
    private final Counter bytesSent;
    private final Counter dropped;
    private final List<FleetClient> clients = new CopyOnWriteArrayList<>();
    private long nextPingAtMs;

    public SessionRegistry(WsProperties props, Clock clock, MeterRegistry meters) {
        this.props = props;
        this.clock = clock;
        this.bytesSent = meters.counter("robofleet.ws.bytes.sent");
        this.dropped = meters.counter("robofleet.ws.dropped");
        Gauge.builder("robofleet.ws.sessions", clients, List::size).register(meters);
        this.nextPingAtMs = clock.millis() + props.pingInterval().toMillis();
    }

    /**
     * 새 세션을 등록합니다. 세션 속성에 클라이언트를 먼저 붙이고(뒤이어 오는 VIEW · ACTIVE가 찾을 수 있게), {@code first}(HELLO)를 가장 먼저
     * 보내도록 대기열에 넣은 뒤 방송 대상에 넣습니다. 상한을 넘었으면 등록하지 않고 null (호출한 쪽이 {@link #FULL}로 끊음).
     */
    synchronized FleetClient open(WebSocketSession session, WebSocketMessage<?> first) {
        if (clients.size() >= props.maxSessions()) {
            log.info("동시 접속 상한 {}명 초과 — 세션 {} 종료(4001)", props.maxSessions(), session.getId());
            return null;
        }
        FleetClient client =
                new FleetClient(session, clock, props.queueLimit(), bytesSent, dropped);
        session.getAttributes().put(FleetClient.ATTRIBUTE, client);
        client.offer(first);
        client.start();
        clients.add(client);
        log.info("세션 {} 접속 (현재 {}명)", client.id(), clients.size());
        return client;
    }

    void remove(FleetClient client) {
        client.stop();
        if (clients.remove(client)) {
            log.info("세션 {} 종료 (현재 {}명)", client.id(), clients.size());
        }
    }

    /** 방송 대상 (접속 순서). 틱마다 읽으므로 복사 없이 순회할 수 있는 목록입니다. */
    List<FleetClient> clients() {
        return clients;
    }

    public int size() {
        return clients.size();
    }

    public boolean isEmpty() {
        return clients.isEmpty();
    }

    /** 1초마다: 느린 세션 · 무조작 세션 정리, ping. */
    @Scheduled(fixedDelay = 1000)
    public void sweep() {
        long now = clock.millis();
        boolean ping = now >= nextPingAtMs;
        if (ping) {
            nextPingAtMs = now + props.pingInterval().toMillis();
        }
        for (FleetClient client : clients) {
            if (client.sendingMillis(now) > props.sendTimeLimit().toMillis()) {
                log.info("세션 {} 전송 지연 — 연결을 닫습니다", client.id());
                client.close(CloseStatus.SESSION_NOT_RELIABLE);
            } else if (client.idleMillis(now) > props.idleTimeout().toMillis()) {
                log.info("세션 {} 무조작 {} — 연결을 닫습니다(4002)", client.id(), props.idleTimeout());
                client.close(IDLE);
            } else if (ping) {
                client.offer(new PingMessage());
            }
        }
    }
}
