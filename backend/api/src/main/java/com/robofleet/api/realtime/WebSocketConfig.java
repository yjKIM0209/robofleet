package com.robofleet.api.realtime;

import org.springframework.context.annotation.Configuration;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;

/** 실시간 채널 주소 {@code /ws/fleet}. 브라우저 접속은 {@code robofleet.ws.allowed-origins}의 웹 주소에서만 받습니다. */
@Configuration(proxyBeanMethods = false)
@EnableWebSocket
public class WebSocketConfig implements WebSocketConfigurer {

    public static final String PATH = "/ws/fleet";

    private final FleetWebSocketHandler handler;
    private final WsProperties props;

    public WebSocketConfig(FleetWebSocketHandler handler, WsProperties props) {
        this.handler = handler;
        this.props = props;
    }

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        registry.addHandler(handler, PATH)
                .setAllowedOriginPatterns(props.allowedOrigins().toArray(String[]::new));
    }
}
