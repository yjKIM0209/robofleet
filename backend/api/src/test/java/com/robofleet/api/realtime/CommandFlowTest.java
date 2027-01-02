package com.robofleet.api.realtime;

import static org.assertj.core.api.Assertions.assertThat;

import com.robofleet.api.TestcontainersConfiguration;
import jakarta.websocket.ContainerProvider;
import jakarta.websocket.WebSocketContainer;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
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
 * 원격 명령 흐름 (설계서 6-4 · 7-1 · 7-2): 접수(202) → WebSocket으로 SENT · ACKED · DONE → 조회. 로봇 목록 · 상세.
 * FleetWebSocketTest와 같은 설정이라 스프링 컨텍스트(DB 컨테이너)를 같이 씁니다.
 */
@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {"robofleet.ws.max-sessions=2", "robofleet.command.failure-rate=0"})
@Import(TestcontainersConfiguration.class)
class CommandFlowTest {

    @Value("${local.server.port}")
    int port;

    @Autowired JsonMapper json;

    @Autowired SessionRegistry sessions;

    private final HttpClient http = HttpClient.newHttpClient();
    private WebSocketSession session;
    private FleetWebSocketTest.Recorder recorder;

    @BeforeEach
    void 접속한다() throws Exception {
        for (int i = 0; i < 50 && !sessions.isEmpty(); i++) {
            Thread.sleep(100);
        }
        WebSocketContainer container = ContainerProvider.getWebSocketContainer();
        container.setDefaultMaxBinaryMessageBufferSize(64 * 1024);
        recorder = new FleetWebSocketTest.Recorder();
        session =
                new StandardWebSocketClient(container)
                        .execute(recorder, "ws://localhost:" + port + WebSocketConfig.PATH)
                        .get(5, TimeUnit.SECONDS);
        assertThat(recorder.next()).isInstanceOf(TextMessage.class); // HELLO
    }

    @AfterEach
    void 닫는다() throws Exception {
        if (session != null && session.isOpen()) {
            session.close();
        }
    }

    private HttpResponse<String> get(String path) throws Exception {
        return http.send(
                HttpRequest.newBuilder(URI.create("http://localhost:" + port + path)).build(),
                HttpResponse.BodyHandlers.ofString());
    }

    private HttpResponse<String> command(String robotCode, String type, String key)
            throws Exception {
        HttpRequest.Builder request =
                HttpRequest.newBuilder(
                                URI.create(
                                        "http://localhost:"
                                                + port
                                                + "/api/v1/robots/"
                                                + robotCode
                                                + "/commands"))
                        .header("Content-Type", "application/json")
                        .POST(HttpRequest.BodyPublishers.ofString("{\"type\":\"" + type + "\"}"));
        if (key != null) {
            request.header("Idempotency-Key", key);
        }
        return http.send(request.build(), HttpResponse.BodyHandlers.ofString());
    }

    private HttpResponse<String> post(String path) throws Exception {
        return http.send(
                HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
                        .POST(HttpRequest.BodyPublishers.noBody())
                        .build(),
                HttpResponse.BodyHandlers.ofString());
    }

    /** 이 명령의 COMMAND_UPDATED 상태들을 끝(DONE · FAILED · TIMEOUT · REJECTED)까지 모읍니다 */
    private List<String> statusesUntilFinal(String id) throws InterruptedException {
        List<String> seen = new ArrayList<>();
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
        while (System.nanoTime() < deadline) {
            WebSocketMessage<?> m = recorder.messages.poll(200, TimeUnit.MILLISECONDS);
            if (!(m instanceof TextMessage text)) {
                continue;
            }
            JsonNode node = json.readTree(text.getPayload());
            if (!node.path("type").asString().equals("COMMAND_UPDATED")
                    || !node.path("payload").path("id").asString().equals(id)) {
                continue;
            }
            String status = node.path("payload").path("status").asString();
            seen.add(status);
            if (List.of("DONE", "FAILED", "TIMEOUT", "REJECTED").contains(status)) {
                return seen;
            }
        }
        throw new AssertionError("명령 " + id + "이 끝나지 않았습니다: " + seen);
    }

    /** 일시정지 · 장애가 아닌 로봇 하나 (이전 테스트가 바꿔 둔 로봇은 건너뜀) */
    private String freeRobot(int from) throws Exception {
        for (int i = from; i < from + 50; i++) {
            String code = String.format("AMR-%04d", i);
            String status =
                    json.readTree(get("/api/v1/robots/" + code).body()).path("status").asString();
            if (!status.equals("PAUSED") && !status.equals("ERROR")) {
                return code;
            }
        }
        throw new AssertionError("명령을 보낼 로봇이 없습니다");
    }

    @Test
    void 명령을_접수하면_전송_수신_확인_완료가_차례로_알려지고_같은_키는_처음_명령을_돌려준다() throws Exception {
        String robot = freeRobot(700);
        String key = UUID.randomUUID().toString();
        HttpResponse<String> accepted = command(robot, "PAUSE", key);
        assertThat(accepted.statusCode()).isEqualTo(202);
        JsonNode body = json.readTree(accepted.body());
        String id = body.path("id").asString();
        assertThat(body.path("status").asString()).isEqualTo("REQUESTED");
        assertThat(body.path("robotCode").asString()).isEqualTo(robot);
        assertThat(body.path("target").asString()).isEqualTo("ROBOT");

        assertThat(statusesUntilFinal(id)).isEqualTo(List.of("REQUESTED", "SENT", "ACKED", "DONE"));
        JsonNode done = json.readTree(get("/api/v1/commands/" + id).body());
        assertThat(done.path("status").asString()).isEqualTo("DONE");
        assertThat(done.path("latencyMs").asInt()).isGreaterThanOrEqualTo(100);
        assertThat(done.path("completedAt").isNull()).isFalse();
        assertThat(json.readTree(get("/api/v1/robots/" + robot).body()).path("status").asString())
                .isEqualTo("PAUSED");

        // 같은 키로 다시: 새 명령 없이 처음 명령 (이미 끝난 상태)
        HttpResponse<String> again = command(robot, "PAUSE", key);
        assertThat(again.statusCode()).isEqualTo(202);
        assertThat(json.readTree(again.body()).path("id").asString()).isEqualTo(id);
        assertThat(command(robot, "RESUME", key).statusCode()).isEqualTo(409);

        // 다시 움직이게 두어 다른 테스트에 영향 없게
        String resume =
                json.readTree(command(robot, "RESUME", UUID.randomUUID().toString()).body())
                        .path("id")
                        .asString();
        assertThat(statusesUntilFinal(resume).getLast()).isEqualTo("DONE");

        JsonNode history =
                json.readTree(get("/api/v1/commands?robotCode=" + robot + "&size=5").body());
        assertThat(history.path("content").get(0).path("id").asString()).isEqualTo(resume);
    }

    @Test
    void 처리_중이면_거부하고_잘못된_요청은_400_없는_로봇은_404() throws Exception {
        String robot = freeRobot(760);
        String first =
                json.readTree(command(robot, "PAUSE", UUID.randomUUID().toString()).body())
                        .path("id")
                        .asString();
        JsonNode busy =
                json.readTree(command(robot, "RESUME", UUID.randomUUID().toString()).body());
        assertThat(busy.path("status").asString()).isEqualTo("REJECTED");
        assertThat(busy.path("failureReason").asString())
                .isEqualTo("처리 중인 명령이 있습니다. 끝난 뒤 다시 시도하세요");
        assertThat(statusesUntilFinal(first).getLast()).isEqualTo("DONE");

        // 상태 검증 거부: 일시정지된 로봇에 다시 일시정지
        String again =
                json.readTree(command(robot, "PAUSE", UUID.randomUUID().toString()).body())
                        .path("id")
                        .asString();
        assertThat(statusesUntilFinal(again)).isEqualTo(List.of("REQUESTED", "REJECTED"));
        assertThat(
                        json.readTree(get("/api/v1/commands/" + again).body())
                                .path("failureReason")
                                .asString())
                .isEqualTo("이미 일시정지 상태입니다");
        statusesUntilFinal(
                json.readTree(command(robot, "RESUME", UUID.randomUUID().toString()).body())
                        .path("id")
                        .asString());

        assertThat(command(robot, "PAUSE", null).statusCode()).isEqualTo(400);
        assertThat(command(robot, "PAUSE", "not-a-uuid").statusCode()).isEqualTo(400);
        assertThat(command(robot, "JUMP", UUID.randomUUID().toString()).statusCode())
                .isEqualTo(400);
        assertThat(command("AMR-9999", "PAUSE", UUID.randomUUID().toString()).statusCode())
                .isEqualTo(404);
        assertThat(get("/api/v1/commands/" + UUID.randomUUID()).statusCode()).isEqualTo(404);
    }

    @Test
    void 로봇_목록과_상세를_주고_장애_로봇은_리셋으로_복구한다() throws Exception {
        JsonNode list = json.readTree(get("/api/v1/robots").body());
        assertThat(list.path("robots").size()).isEqualTo(1000);
        assertThat(list.path("robots").get(0).path("code").asString()).isEqualTo("AMR-0001");
        assertThat(list.path("models").get(0).path("name").asString()).isEqualTo("AMR-S200");
        assertThat(get("/api/v1/robots/AMR-9999").statusCode()).isEqualTo(404);

        String robot =
                json.readTree(post("/api/v1/sim/scenarios/robot-fault").body())
                        .path("robots")
                        .get(0)
                        .asString();
        JsonNode faulty = json.readTree(get("/api/v1/robots/" + robot).body());
        assertThat(faulty.path("status").asString()).isEqualTo("ERROR");
        assertThat(faulty.path("faultComponent").asString().isEmpty()).isFalse();
        assertThat(faulty.path("modelSpec").path("maxSpeedMps").asDouble()).isEqualTo(1.5);
        assertThat(faulty.path("route").isArray()).isTrue();
        assertThat(faulty.path("currentMission").isNull()).isTrue();

        String reset =
                json.readTree(command(robot, "RESET", UUID.randomUUID().toString()).body())
                        .path("id")
                        .asString();
        assertThat(statusesUntilFinal(reset).getLast()).isEqualTo("DONE");
        JsonNode recovered = json.readTree(get("/api/v1/robots/" + robot).body());
        assertThat(recovered.path("faultComponent").isNull()).isTrue();
        assertThat(recovered.path("status").asString().equals("ERROR")).isFalse();
        assertThat(recovered.path("pendingCommand").isNull()).isTrue();
        // 최근 알람: 방금 해소된 장애 알람이 맨 앞 (저장 스레드가 반영할 때까지 잠깐 기다림)
        JsonNode recent = recovered.path("recentAlarms");
        for (int i = 0; i < 20 && !firstIsClearedFault(recent); i++) {
            Thread.sleep(100);
            recent = json.readTree(get("/api/v1/robots/" + robot).body()).path("recentAlarms");
        }
        assertThat(firstIsClearedFault(recent)).isTrue();
    }

    private static boolean firstIsClearedFault(JsonNode recent) {
        return recent.size() > 0
                && recent.get(0).path("type").asString().equals("ROBOT_FAULT")
                && recent.get(0).path("status").asString().equals("CLEARED");
    }
}
