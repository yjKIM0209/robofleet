package com.robofleet.api.realtime;

import static org.assertj.core.api.Assertions.assertThat;

import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import java.nio.ByteBuffer;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.web.socket.BinaryMessage;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.PingMessage;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketMessage;

class SessionRegistryTest {

    private final MutableClock clock = new MutableClock(1_000_000);
    private final SimpleMeterRegistry meters = new SimpleMeterRegistry();
    private final WsProperties props =
            new WsProperties(
                    2,
                    Duration.ofMinutes(30),
                    Duration.ofSeconds(15),
                    Duration.ofSeconds(1),
                    4,
                    List.of("http://localhost:[*]"));
    private final SessionRegistry registry = new SessionRegistry(props, clock, meters);
    private final TelemetryBroadcaster broadcaster = new TelemetryBroadcaster(registry);

    private static ByteBuffer frame(int marker) {
        return ByteBuffer.wrap(new byte[] {(byte) marker, 1, 2, 3});
    }

    private static int marker(WebSocketMessage<?> m) {
        return ((BinaryMessage) m).getPayload().get(0);
    }

    /**
     * 전송 스레드가 방금 보낸 메시지의 '보내는 중' 표시를 지울 때까지 기다립니다. 테스트는 메시지를 받자마자 시계를 옮기는데, 그 사이 전송 스레드가 아직 표시를 못
     * 지웠으면 sweep이 느린 세션으로 잘못 보고 끊습니다.
     */
    private void awaitSent(FleetClient... clients) throws InterruptedException {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(2);
        for (FleetClient client : clients) {
            while (client.sendingMillis(clock.millis() + 1) != 0) {
                assertThat(System.nanoTime() < deadline).isTrue();
                Thread.sleep(1);
            }
        }
    }

    @Test
    void HELLO를_먼저_보내고_상한을_넘으면_등록하지_않는다() throws Exception {
        FakeSession a = new FakeSession("a");
        FleetClient client = registry.open(a, new TextMessage("hello"));
        assertThat(a.getAttributes().get(FleetClient.ATTRIBUTE)).isEqualTo(client);
        broadcaster.broadcast(frame(7), 1);
        assertThat(a.next()).isInstanceOf(TextMessage.class);
        assertThat(marker(a.next())).isEqualTo(7);

        assertThat(registry.open(new FakeSession("b"), new TextMessage("hello"))).isNotNull();
        assertThat(registry.open(new FakeSession("c"), new TextMessage("hello"))).isNull();
        assertThat(registry.size()).isEqualTo(2);

        registry.remove(client);
        assertThat(registry.size()).isEqualTo(1);
        assertThat(meters.get("robofleet.ws.sessions").gauge().value()).isEqualTo(1.0);
    }

    @Test
    void 숨긴_탭은_1초에_한_번만_받고_다시_보이면_매_틱_받는다() throws Exception {
        FakeSession s = new FakeSession("s");
        FleetClient client = registry.open(s, new TextMessage("hello"));
        s.next();
        client.setVisible(false);
        for (int tick = 1; tick <= 25; tick++) {
            broadcaster.broadcast(frame(tick), tick);
        }
        assertThat(marker(s.next())).isEqualTo(10);
        assertThat(marker(s.next())).isEqualTo(20);
        client.setVisible(true);
        broadcaster.broadcast(frame(26), 26);
        assertThat(marker(s.next())).isEqualTo(26);
        assertThat(s.sent.isEmpty()).isTrue();
    }

    @Test
    void 세션마다_같은_바이트를_따로_읽는다() throws Exception {
        FakeSession a = new FakeSession("a");
        FakeSession b = new FakeSession("b");
        registry.open(a, new TextMessage("hello"));
        registry.open(b, new TextMessage("hello"));
        a.next();
        b.next();
        broadcaster.broadcast(frame(9), 1);
        BinaryMessage ma = (BinaryMessage) a.next();
        // 한 세션이 버퍼를 다 읽어도 다른 세션의 위치는 그대로다
        ma.getPayload().position(ma.getPayload().limit());
        assertThat(((BinaryMessage) b.next()).getPayload().remaining()).isEqualTo(4);
    }

    @Test
    void 느린_세션은_오래된_프레임을_버리고_1초_넘게_막히면_끊는다() throws Exception {
        FakeSession slow = new FakeSession("slow");
        registry.open(slow, new TextMessage("hello"));
        slow.next();
        slow.hold();
        broadcaster.broadcast(frame(1), 1); // 전송 스레드가 이 프레임에서 막힘
        Thread.sleep(100);
        for (int tick = 2; tick <= 10; tick++) {
            broadcaster.broadcast(frame(tick), tick);
        }
        // 대기열 4개만 남고 나머지(가장 오래된 것부터)는 버림
        assertThat(meters.get("robofleet.ws.dropped").counter().count()).isEqualTo(5.0);

        clock.advance(Duration.ofMillis(1500));
        registry.sweep();
        assertThat(slow.closeStatus()).isEqualTo(CloseStatus.SESSION_NOT_RELIABLE);
    }

    @Test
    void 무조작_30분이면_4002로_끊고_ACTIVE면_유지하며_15초마다_ping() throws Exception {
        FakeSession quiet = new FakeSession("quiet");
        FakeSession busy = new FakeSession("busy");
        FleetClient idle = registry.open(quiet, new TextMessage("hello"));
        FleetClient active = registry.open(busy, new TextMessage("hello"));
        quiet.next();
        busy.next();
        awaitSent(idle, active);

        clock.advance(Duration.ofSeconds(16));
        registry.sweep();
        assertThat(quiet.next()).isInstanceOf(PingMessage.class);
        assertThat(busy.next()).isInstanceOf(PingMessage.class);
        awaitSent(idle, active);

        clock.advance(Duration.ofMinutes(20));
        active.markActive();
        clock.advance(Duration.ofMinutes(11));
        registry.sweep();
        assertThat(quiet.closeStatus()).isEqualTo(SessionRegistry.IDLE);
        assertThat(busy.closeStatus()).isNull();
    }
}
