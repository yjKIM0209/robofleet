package com.robofleet.api.realtime;

import java.net.InetSocketAddress;
import java.net.URI;
import java.security.Principal;
import java.util.List;
import java.util.Map;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import org.springframework.http.HttpHeaders;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.WebSocketExtension;
import org.springframework.web.socket.WebSocketMessage;
import org.springframework.web.socket.WebSocketSession;

/** 테스트용 세션: 보낸 메시지를 모아 두고, {@link #hold()}로 전송을 멈춰 느린 클라이언트를 흉내 냅니다. */
final class FakeSession implements WebSocketSession {

    final BlockingQueue<WebSocketMessage<?>> sent = new LinkedBlockingQueue<>();
    private final String id;
    private final Map<String, Object> attributes = new ConcurrentHashMap<>();
    private volatile CountDownLatch gate;
    private volatile CloseStatus closeStatus;

    FakeSession(String id) {
        this.id = id;
    }

    /** 다음 전송부터 {@link #release()}할 때까지 막습니다. */
    void hold() {
        gate = new CountDownLatch(1);
    }

    void release() {
        CountDownLatch g = gate;
        gate = null;
        if (g != null) {
            g.countDown();
        }
    }

    CloseStatus closeStatus() {
        return closeStatus;
    }

    /** 메시지 하나를 기다려 꺼냅니다 (없으면 null). */
    WebSocketMessage<?> next() throws InterruptedException {
        return sent.poll(2, TimeUnit.SECONDS);
    }

    @Override
    public void sendMessage(WebSocketMessage<?> message) {
        CountDownLatch g = gate;
        if (g != null) {
            try {
                g.await();
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        }
        sent.add(message);
    }

    @Override
    public boolean isOpen() {
        return closeStatus == null;
    }

    @Override
    public void close() {
        close(CloseStatus.NORMAL);
    }

    @Override
    public void close(CloseStatus status) {
        closeStatus = status;
        release();
    }

    @Override
    public String getId() {
        return id;
    }

    @Override
    public Map<String, Object> getAttributes() {
        return attributes;
    }

    @Override
    public URI getUri() {
        return URI.create("ws://localhost/ws/fleet");
    }

    @Override
    public HttpHeaders getHandshakeHeaders() {
        return new HttpHeaders();
    }

    @Override
    public Principal getPrincipal() {
        return null;
    }

    @Override
    public InetSocketAddress getLocalAddress() {
        return null;
    }

    @Override
    public InetSocketAddress getRemoteAddress() {
        return null;
    }

    @Override
    public String getAcceptedProtocol() {
        return null;
    }

    @Override
    public void setTextMessageSizeLimit(int messageSizeLimit) {}

    @Override
    public int getTextMessageSizeLimit() {
        return 0;
    }

    @Override
    public void setBinaryMessageSizeLimit(int messageSizeLimit) {}

    @Override
    public int getBinaryMessageSizeLimit() {
        return 0;
    }

    @Override
    public List<WebSocketExtension> getExtensions() {
        return List.of();
    }
}
