package com.robofleet.api.realtime;

import io.micrometer.core.instrument.Counter;
import java.io.IOException;
import java.time.Clock;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.BlockingQueue;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.WebSocketMessage;
import org.springframework.web.socket.WebSocketSession;

/**
 * 접속한 세션 하나. 보낼 메시지는 길이가 정해진 대기열에 넣고, 세션 전용 전송 스레드가 차례로 보냅니다.
 *
 * <ul>
 *   <li>틱 스레드는 대기열에 넣기만 하고 바로 돌아갑니다. 느린 세션이 틱이나 다른 세션을 막지 않습니다.
 *   <li>대기열이 차면 가장 오래된 메시지를 버립니다. 텔레메트리는 매번 전체 스냅샷이라 최신 것만 있으면 됩니다.
 *   <li>한 세션에는 이 스레드 하나만 보냅니다 (서블릿 WebSocket은 동시에 두 메시지를 보낼 수 없음).
 * </ul>
 */
final class FleetClient {

    /** 세션 속성 이름: 이 세션의 {@code FleetClient} */
    static final String ATTRIBUTE = FleetClient.class.getName();

    private static final Logger log = LoggerFactory.getLogger(FleetClient.class);
    private static final long IDLE = -1;

    private final WebSocketSession session;
    private final Clock clock;
    private final BlockingQueue<WebSocketMessage<?>> queue;
    private final Counter bytesSent;
    private final Counter dropped;
    private final Thread sender;

    private volatile boolean visible = true;
    private volatile long lastActiveMs;
    private volatile long sendingSinceMs = IDLE;

    FleetClient(
            WebSocketSession session,
            Clock clock,
            int queueLimit,
            Counter bytesSent,
            Counter dropped) {
        this.session = session;
        this.clock = clock;
        this.queue = new ArrayBlockingQueue<>(queueLimit);
        this.bytesSent = bytesSent;
        this.dropped = dropped;
        this.lastActiveMs = clock.millis();
        this.sender =
                Thread.ofPlatform()
                        .daemon()
                        .name("ws-send-" + session.getId())
                        .unstarted(this::pump);
    }

    String id() {
        return session.getId();
    }

    void start() {
        sender.start();
    }

    /** 보낼 메시지를 대기열에 넣습니다. 대기열이 차서 오래된 메시지를 버렸으면 false. */
    boolean offer(WebSocketMessage<?> message) {
        boolean clean = true;
        while (!queue.offer(message)) {
            if (queue.poll() != null) {
                dropped.increment();
                clean = false;
            }
        }
        return clean;
    }

    boolean isVisible() {
        return visible;
    }

    /** {@code VIEW} 메시지: 숨긴 탭이면 1Hz로만 받습니다. */
    void setVisible(boolean visible) {
        this.visible = visible;
    }

    /** {@code ACTIVE} 메시지: 무조작 타이머를 처음으로 돌립니다. */
    void markActive() {
        lastActiveMs = clock.millis();
    }

    long idleMillis(long nowMs) {
        return nowMs - lastActiveMs;
    }

    /** 지금 보내고 있는 메시지가 얼마나 오래 걸리는 중인지 (보내는 중이 아니면 0) */
    long sendingMillis(long nowMs) {
        long since = sendingSinceMs;
        return since == IDLE ? 0 : nowMs - since;
    }

    int queued() {
        return queue.size();
    }

    void close(CloseStatus status) {
        try {
            if (session.isOpen()) {
                session.close(status);
            }
        } catch (IOException | RuntimeException e) {
            log.debug("세션 {} 닫기 실패: {}", id(), e.toString());
        }
    }

    /** 연결이 끝났을 때: 전송 스레드를 멈춥니다. */
    void stop() {
        sender.interrupt();
        queue.clear();
    }

    private void pump() {
        try {
            while (!Thread.currentThread().isInterrupted()) {
                WebSocketMessage<?> message = queue.take();
                int bytes = message.getPayloadLength();
                sendingSinceMs = clock.millis();
                try {
                    session.sendMessage(message);
                    bytesSent.increment(bytes);
                } finally {
                    sendingSinceMs = IDLE;
                }
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } catch (IOException | RuntimeException e) {
            log.debug("세션 {} 전송 실패, 연결을 닫습니다: {}", id(), e.toString());
            close(CloseStatus.SERVER_ERROR);
        }
    }
}
