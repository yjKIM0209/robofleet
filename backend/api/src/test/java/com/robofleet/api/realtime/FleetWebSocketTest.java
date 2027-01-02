package com.robofleet.api.realtime;

import static org.assertj.core.api.Assertions.assertThat;

import com.robofleet.api.TestcontainersConfiguration;
import com.robofleet.sim.protocol.TelemetryFormat;
import jakarta.websocket.ContainerProvider;
import jakarta.websocket.WebSocketContainer;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.web.socket.BinaryMessage;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.handler.AbstractWebSocketHandler;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** 실제 서버를 띄워 {@code /ws/fleet}에 접속해 봅니다 (protocol/ws-v1.md). */
@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {"robofleet.ws.max-sessions=2", "robofleet.command.failure-rate=0"})
@Import(TestcontainersConfiguration.class)
class FleetWebSocketTest {

    @Value("${local.server.port}")
    int port;

    @Autowired JsonMapper json;

    @Autowired SessionRegistry sessions;

    /** 테스트가 연 세션. 실패해도 다음 테스트에 남지 않게 끝날 때 모두 닫습니다 */
    private final List<WebSocketSession> opened = new ArrayList<>();

    /** 받은 메시지와 종료 상태를 모으는 테스트 클라이언트 */
    static final class Recorder extends AbstractWebSocketHandler {
        final BlockingQueue<WebSocketMessage<?>> messages = new LinkedBlockingQueue<>();
        final CompletableFuture<CloseStatus> closed = new CompletableFuture<>();

        @Override
        protected void handleTextMessage(WebSocketSession session, TextMessage message) {
            messages.add(message);
        }

        @Override
        protected void handleBinaryMessage(WebSocketSession session, BinaryMessage message) {
            messages.add(message);
        }

        @Override
        public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
            closed.complete(status);
        }

        WebSocketMessage<?> next() throws InterruptedException {
            return messages.poll(3, TimeUnit.SECONDS);
        }

        BinaryMessage nextFrame() throws InterruptedException {
            while (true) {
                WebSocketMessage<?> m = next();
                if (m == null || m instanceof BinaryMessage) {
                    return (BinaryMessage) m;
                }
            }
        }
    }

    private WebSocketSession connect(Recorder recorder) throws Exception {
        // 스냅샷 한 장이 16KB라 기본 수신 버퍼(8KB)를 늘립니다
        WebSocketContainer container = ContainerProvider.getWebSocketContainer();
        container.setDefaultMaxBinaryMessageBufferSize(64 * 1024);
        WebSocketSession session =
                new StandardWebSocketClient(container)
                        .execute(recorder, "ws://localhost:" + port + WebSocketConfig.PATH)
                        .get(5, TimeUnit.SECONDS);
        opened.add(session);
        return session;
    }

    /**
     * 접속하고 HELLO까지 받습니다. 클라이언트 쪽 연결 완료는 서버가 세션을 등록하기 전에 올 수 있어, 서버가 등록 뒤에 보내는 HELLO를 받아야 "등록됨"이
     * 보장됩니다.
     */
    private WebSocketSession connectAndAwaitHello(Recorder recorder) throws Exception {
        WebSocketSession session = connect(recorder);
        assertThat(recorder.next()).isInstanceOf(TextMessage.class);
        return session;
    }

    @AfterEach
    void 연_세션을_모두_닫는다() throws Exception {
        for (WebSocketSession session : opened) {
            if (session.isOpen()) {
                session.close();
            }
        }
        opened.clear();
    }

    @BeforeEach
    void 이전_테스트_세션이_정리될_때까지_기다린다() throws InterruptedException {
        for (int i = 0; i < 50 && !sessions.isEmpty(); i++) {
            Thread.sleep(100);
        }
        assertThat(sessions.size()).isEqualTo(0);
    }

    @Test
    void 접속하면_HELLO_다음_10Hz_스냅샷을_받는다() throws Exception {
        Recorder recorder = new Recorder();
        connect(recorder);

        JsonNode hello = json.readTree(((TextMessage) recorder.next()).getPayload());
        assertThat(hello.path("type").asString()).isEqualTo("HELLO");
        assertThat(hello.path("payload").path("protocolVersion").asInt()).isEqualTo(1);
        assertThat(hello.path("payload").path("tickHz").asInt()).isEqualTo(10);
        assertThat(hello.path("payload").path("sim").path("robotCount").asInt()).isEqualTo(1000);
        assertThat(hello.path("payload").path("sim").path("maxActive").asInt()).isEqualTo(100);

        List<Long> ticks = new ArrayList<>();
        long start = System.nanoTime();
        for (int i = 0; i < 10; i++) {
            ByteBuffer frame = recorder.nextFrame().getPayload().order(ByteOrder.LITTLE_ENDIAN);
            assertThat(frame.remaining()).isEqualTo(TelemetryFormat.frameBytes(1000));
            assertThat(frame.getShort(0) & 0xFFFF).isEqualTo(TelemetryFormat.MAGIC);
            assertThat(frame.getShort(16) & 0xFFFF).isEqualTo(1000);
            ticks.add(frame.getInt(4) & 0xFFFFFFFFL);
        }
        double seconds = (System.nanoTime() - start) / 1e9;
        for (int i = 1; i < ticks.size(); i++) {
            assertThat(ticks.get(i)).isGreaterThan(ticks.get(i - 1));
        }
        // 10장에 약 0.9초 (10Hz). CI 편차를 감안해 넉넉하게
        assertThat(seconds).isLessThan(2.5);
    }

    @Test
    void 숨긴_탭은_1Hz로_받는다() throws Exception {
        Recorder recorder = new Recorder();
        WebSocketSession session = connectAndAwaitHello(recorder);
        session.sendMessage(new TextMessage("{\"type\":\"VIEW\",\"visible\":false}"));
        Thread.sleep(300); // 이미 보낸 프레임이 도착할 시간
        recorder.messages.clear();
        Thread.sleep(2_100);
        int frames = 0;
        for (WebSocketMessage<?> m : recorder.messages) {
            if (m instanceof BinaryMessage) {
                frames++;
            }
        }
        assertThat(frames).isGreaterThanOrEqualTo(1);
        assertThat(frames).isLessThanOrEqualTo(3);

        session.sendMessage(new TextMessage("{\"type\":\"VIEW\",\"visible\":true}"));
        assertThat(recorder.nextFrame()).isNotNull();
    }

    @Test
    void 동시_접속_상한을_넘으면_4001로_끊는다() throws Exception {
        Recorder first = new Recorder();
        Recorder second = new Recorder();
        Recorder third = new Recorder();
        connectAndAwaitHello(first); // 상한 2명: 앞의 두 세션이 서버에 등록된 뒤
        connectAndAwaitHello(second);
        connect(third);
        assertThat(third.closed.get(5, TimeUnit.SECONDS).getCode()).isEqualTo(4001);
        assertThat(first.closed.isDone()).isFalse();
        assertThat(sessions.size()).isEqualTo(2);
    }
}
