package com.robofleet.api.realtime;

import com.robofleet.api.sim.SimulationRunner;
import com.robofleet.sim.SimConstants;
import com.robofleet.sim.protocol.TelemetryFormat;
import java.io.IOException;
import java.time.Clock;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.AbstractWebSocketHandler;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * {@code /ws/fleet} 실시간 채널 ({@code protocol/ws-v1.md}).
 *
 * <ul>
 *   <li>접속하면 {@code HELLO}(프로토콜 버전 · 틱 주기 · 현재 seq · 시뮬레이터 상태)를 먼저 보내고, 이후 틱마다 바이너리 스냅샷을 받습니다.
 *   <li>클라이언트 메시지: {@code VIEW}(숨긴 탭이면 1Hz), {@code ACTIVE}(무조작 타이머 초기화). 모르는 메시지는 무시합니다.
 * </ul>
 *
 * <p>1회용 티켓 검사는 로그인 · 보안 작업에서 붙입니다. 지금은 허용한 웹 주소(Origin)에서만 접속을 받습니다.
 */
@Component
public class FleetWebSocketHandler extends AbstractWebSocketHandler {

    private static final Logger log = LoggerFactory.getLogger(FleetWebSocketHandler.class);

    private final SessionRegistry sessions;
    private final SimulationRunner simulation;
    private final EventPublisher events;
    private final JsonMapper json;
    private final Clock clock;

    public FleetWebSocketHandler(
            SessionRegistry sessions,
            SimulationRunner simulation,
            EventPublisher events,
            JsonMapper json,
            Clock clock) {
        this.sessions = sessions;
        this.simulation = simulation;
        this.events = events;
        this.json = json;
        this.clock = clock;
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) throws IOException {
        FleetClient client = events.open(session, seq -> new TextMessage(hello(seq)));
        if (client == null) {
            session.close(SessionRegistry.FULL);
        }
    }

    private String hello(long seq) {
        HelloPayload hello =
                new HelloPayload(
                        TelemetryFormat.VERSION, SimConstants.TICK_HZ, seq, simulation.state());
        return json.writeValueAsString(new WsEvent<>("HELLO", seq, clock.millis(), hello));
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) {
        FleetClient client = (FleetClient) session.getAttributes().get(FleetClient.ATTRIBUTE);
        if (client == null) {
            return;
        }
        JsonNode node;
        try {
            node = json.readTree(message.getPayload());
        } catch (JacksonException e) {
            log.debug("세션 {}: JSON이 아닌 메시지를 무시합니다", session.getId());
            return;
        }
        switch (node.path("type").asString()) {
            case "VIEW" -> {
                JsonNode visible = node.get("visible");
                if (visible != null && visible.isBoolean()) {
                    client.setVisible(visible.booleanValue());
                }
            }
            case "ACTIVE" -> client.markActive();
            default -> log.debug("세션 {}: 모르는 메시지 무시", session.getId());
        }
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        FleetClient client = (FleetClient) session.getAttributes().remove(FleetClient.ATTRIBUTE);
        if (client != null) {
            sessions.remove(client);
        }
    }

    @Override
    public void handleTransportError(WebSocketSession session, Throwable exception) {
        log.debug("세션 {} 전송 오류: {}", session.getId(), exception.toString());
    }
}
