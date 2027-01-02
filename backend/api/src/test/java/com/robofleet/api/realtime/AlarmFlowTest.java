package com.robofleet.api.realtime;

import static org.assertj.core.api.Assertions.assertThat;

import com.robofleet.api.TestcontainersConfiguration;
import com.robofleet.api.alarm.AlarmService;
import com.robofleet.sim.engine.AlarmEvent;
import com.robofleet.sim.engine.AlarmSeverity;
import com.robofleet.sim.engine.AlarmType;
import com.robofleet.sim.engine.SimAlarm;
import jakarta.websocket.ContainerProvider;
import jakarta.websocket.WebSocketContainer;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * 알람 흐름 (설계서 6-3 · 7-2): 시뮬레이터 알람 → DB 저장 → WebSocket 알림 → REST 확인 · 조회 → 해소. FleetWebSocketTest와
 * 같은 설정이라 스프링 컨텍스트(DB 컨테이너)를 같이 씁니다.
 */
@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {"robofleet.ws.max-sessions=2", "robofleet.command.failure-rate=0"})
@Import(TestcontainersConfiguration.class)
class AlarmFlowTest {

    @Value("${local.server.port}")
    int port;

    @Autowired JsonMapper json;

    @Autowired AlarmService alarms;

    @Autowired SessionRegistry sessions;

    private final HttpClient http = HttpClient.newHttpClient();
    private WebSocketSession session;

    private FleetWebSocketTest.Recorder connect() throws Exception {
        WebSocketContainer container = ContainerProvider.getWebSocketContainer();
        container.setDefaultMaxBinaryMessageBufferSize(64 * 1024);
        FleetWebSocketTest.Recorder recorder = new FleetWebSocketTest.Recorder();
        session =
                new StandardWebSocketClient(container)
                        .execute(recorder, "ws://localhost:" + port + WebSocketConfig.PATH)
                        .get(5, TimeUnit.SECONDS);
        assertThat(recorder.next()).isInstanceOf(TextMessage.class); // HELLO
        return recorder;
    }

    @BeforeEach
    void 이전_테스트_세션이_정리될_때까지_기다린다() throws InterruptedException {
        for (int i = 0; i < 50 && !sessions.isEmpty(); i++) {
            Thread.sleep(100);
        }
    }

    @AfterEach
    void 세션을_닫는다() throws Exception {
        if (session != null && session.isOpen()) {
            session.close();
        }
    }

    /** {@code type} 이벤트 중 알람 {@code key}(관련 로봇 · 유형으로 구분)에 해당하는 것을 기다립니다 */
    private JsonNode nextEvent(FleetWebSocketTest.Recorder recorder, String type, AlarmType alarm)
            throws InterruptedException {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
        while (System.nanoTime() < deadline) {
            WebSocketMessage<?> m = recorder.messages.poll(200, TimeUnit.MILLISECONDS);
            if (m instanceof TextMessage text) {
                JsonNode node = json.readTree(text.getPayload());
                if (node.path("type").asString().equals(type)
                        && node.path("payload").path("type").asString().equals(alarm.name())) {
                    return node;
                }
            }
        }
        throw new AssertionError(type + " " + alarm + " 이벤트가 오지 않았습니다");
    }

    private HttpResponse<String> send(String method, String path) throws Exception {
        HttpRequest request =
                HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
                        .method(method, HttpRequest.BodyPublishers.noBody())
                        .build();
        return http.send(request, HttpResponse.BodyHandlers.ofString());
    }

    /** 브라우저처럼 Origin을 붙인 요청 (headers: 이름, 값, 이름, 값 …) */
    private HttpResponse<String> sendFrom(
            String origin, String method, String path, String... headers) throws Exception {
        HttpRequest.Builder request =
                HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
                        .method(method, HttpRequest.BodyPublishers.noBody())
                        .header("Origin", origin);
        for (int i = 0; i + 1 < headers.length; i += 2) {
            request.header(headers[i], headers[i + 1]);
        }
        return http.send(request.build(), HttpResponse.BodyHandlers.ofString());
    }

    private static AlarmEvent event(AlarmEvent.Kind kind, SimAlarm alarm) {
        return new AlarmEvent(kind, alarm, 1);
    }

    @Test
    void 알람이_저장되고_알려지며_확인하면_ACKED_해소되면_CLEARED() throws Exception {
        FleetWebSocketTest.Recorder recorder = connect();
        SimAlarm deadlock =
                new SimAlarm(
                        "DEADLOCK:test-4-9",
                        AlarmType.DEADLOCK,
                        AlarmSeverity.CRITICAL,
                        4,
                        List.of(4, 9),
                        Map.of("nodeId", 123, "waitSeconds", 3));
        alarms.onAlarmEvents(List.of(event(AlarmEvent.Kind.RAISED, deadlock)));

        JsonNode raised = nextEvent(recorder, "ALARM_RAISED", AlarmType.DEADLOCK).path("payload");
        long id = raised.path("id").asLong();
        assertThat(raised.path("status").asString()).isEqualTo("ACTIVE");
        assertThat(raised.path("severity").asString()).isEqualTo("CRITICAL");
        assertThat(raised.path("robotCode").asString()).isEqualTo("AMR-0005");
        assertThat(raised.path("relatedRobots").get(1).asString()).isEqualTo("AMR-0010");
        assertThat(raised.path("detail").path("nodeId").asInt()).isEqualTo(123);

        HttpResponse<String> ack = send("POST", "/api/v1/alarms/" + id + "/ack");
        assertThat(ack.statusCode()).isEqualTo(200);
        assertThat(json.readTree(ack.body()).path("status").asString()).isEqualTo("ACKED");
        JsonNode updated = nextEvent(recorder, "ALARM_UPDATED", AlarmType.DEADLOCK).path("payload");
        assertThat(updated.path("status").asString()).isEqualTo("ACKED");

        HttpResponse<String> again = send("POST", "/api/v1/alarms/" + id + "/ack");
        assertThat(again.statusCode()).isEqualTo(409);
        assertThat(json.readTree(again.body()).path("status").asInt()).isEqualTo(409);

        alarms.onAlarmEvents(List.of(event(AlarmEvent.Kind.CLEARED, deadlock)));
        JsonNode cleared = nextEvent(recorder, "ALARM_UPDATED", AlarmType.DEADLOCK).path("payload");
        assertThat(cleared.path("status").asString()).isEqualTo("CLEARED");
        assertThat(cleared.path("ackedAt").isNull()).isFalse(); // 확인 기록은 남음

        JsonNode console =
                json.readTree(send("GET", "/api/v1/alarms?status=ACTIVE&status=ACKED").body());
        for (JsonNode alarm : console.path("content")) {
            assertThat(alarm.path("id").asLong() != id).isTrue();
        }
        assertThat(send("GET", "/api/v1/alarms/" + id).statusCode()).isEqualTo(200);
        assertThat(send("GET", "/api/v1/alarms/987654321").statusCode()).isEqualTo(404);
        assertThat(send("POST", "/api/v1/alarms/987654321/ack").statusCode()).isEqualTo(404);
    }

    @Test
    void 심각도가_바뀌면_알리고_목록은_필터와_심각도_최신순_정렬을_따른다() throws Exception {
        FleetWebSocketTest.Recorder recorder = connect();
        SimAlarm low =
                new SimAlarm(
                        "LOW_BATTERY:test-1",
                        AlarmType.LOW_BATTERY,
                        AlarmSeverity.MINOR,
                        1,
                        List.of(1),
                        Map.of("battery", 15));
        SimAlarm collision =
                new SimAlarm(
                        "COLLISION_RISK:test-2-3",
                        AlarmType.COLLISION_RISK,
                        AlarmSeverity.MAJOR,
                        2,
                        List.of(2, 3),
                        Map.of("distanceM", 0.5));
        alarms.onAlarmEvents(
                List.of(
                        event(AlarmEvent.Kind.RAISED, low),
                        event(AlarmEvent.Kind.RAISED, collision)));
        nextEvent(recorder, "ALARM_RAISED", AlarmType.COLLISION_RISK);

        SimAlarm veryLow =
                new SimAlarm(
                        low.key(),
                        AlarmType.LOW_BATTERY,
                        AlarmSeverity.MAJOR,
                        1,
                        List.of(1),
                        Map.of("battery", 9));
        alarms.onAlarmEvents(List.of(event(AlarmEvent.Kind.UPDATED, veryLow)));
        JsonNode updated =
                nextEvent(recorder, "ALARM_UPDATED", AlarmType.LOW_BATTERY).path("payload");
        assertThat(updated.path("severity").asString()).isEqualTo("MAJOR");
        assertThat(updated.path("detail").path("battery").asInt()).isEqualTo(9);

        JsonNode byRobot =
                json.readTree(
                        send(
                                        "GET",
                                        "/api/v1/alarms?status=ACTIVE&type=LOW_BATTERY&robotCode=AMR-0002")
                                .body());
        assertThat(byRobot.path("totalElements").asLong()).isEqualTo(1L);
        assertThat(byRobot.path("content").get(0).path("status").asString()).isEqualTo("ACTIVE");

        // 같은 심각도 안에서는 최신순
        JsonNode active =
                json.readTree(
                        send("GET", "/api/v1/alarms?status=ACTIVE&severity=MAJOR&size=500").body());
        Instant previous = null;
        for (JsonNode alarm : active.path("content")) {
            Instant raisedAt = Instant.parse(alarm.path("raisedAt").asString());
            if (previous != null) {
                assertThat(!raisedAt.isAfter(previous)).isTrue();
            }
            previous = raisedAt;
        }
        assertThat(send("GET", "/api/v1/alarms?sort=robotId").statusCode()).isEqualTo(400);
        assertThat(send("GET", "/api/v1/alarms?size=501").statusCode()).isEqualTo(400);

        alarms.onAlarmEvents(
                List.of(
                        event(AlarmEvent.Kind.CLEARED, veryLow),
                        event(AlarmEvent.Kind.CLEARED, collision)));
        nextEvent(recorder, "ALARM_UPDATED", AlarmType.COLLISION_RISK);
    }

    @Test
    void 허용한_웹_주소에서만_REST를_부를_수_있다() throws Exception {
        String web = "http://localhost:15173";
        HttpResponse<String> list = sendFrom(web, "GET", "/api/v1/alarms?size=1");
        assertThat(list.statusCode()).isEqualTo(200);
        assertThat(list.headers().firstValue("Access-Control-Allow-Origin").orElse(""))
                .isEqualTo(web);

        // 확인(POST) 전 브라우저가 먼저 보내는 사전 요청
        HttpResponse<String> preflight =
                sendFrom(
                        web,
                        "OPTIONS",
                        "/api/v1/alarms/1/ack",
                        "Access-Control-Request-Method",
                        "POST");
        assertThat(preflight.statusCode()).isEqualTo(200);
        assertThat(preflight.headers().firstValue("Access-Control-Allow-Methods").orElse(""))
                .contains("POST");

        assertThat(sendFrom("https://example.com", "GET", "/api/v1/alarms?size=1").statusCode())
                .isEqualTo(403);
    }

    @Test
    void 장애_시나리오를_넣으면_실제_시뮬레이터에서_알람이_생긴다() throws Exception {
        FleetWebSocketTest.Recorder recorder = connect();
        HttpResponse<String> injected = send("POST", "/api/v1/sim/scenarios/robot-fault");
        assertThat(injected.statusCode()).isEqualTo(202);
        JsonNode result = json.readTree(injected.body());
        assertThat(result.path("scenario").asString()).isEqualTo("robot-fault");
        String robot = result.path("robots").get(0).asString();
        assertThat(robot.matches("AMR-\\d{4}")).isTrue();

        JsonNode fault;
        do {
            fault = nextEvent(recorder, "ALARM_RAISED", AlarmType.ROBOT_FAULT).path("payload");
        } while (!fault.path("robotCode").asString().equals(robot)); // 이전 실행의 장애 로봇 건너뜀
        assertThat(fault.path("severity").asString()).isEqualTo("CRITICAL");
        assertThat(fault.path("detail").path("component").asString().isEmpty()).isFalse();

        HttpResponse<String> drain = send("POST", "/api/v1/sim/scenarios/battery-drain");
        assertThat(drain.statusCode()).isEqualTo(202);
        assertThat(json.readTree(drain.body()).path("robots").size()).isEqualTo(3);

        HttpResponse<String> unknown = send("POST", "/api/v1/sim/scenarios/meteor");
        assertThat(unknown.statusCode()).isEqualTo(400);
        assertThat(json.readTree(unknown.body()).path("detail").asString().contains("deadlock"))
                .isTrue();
    }
}
