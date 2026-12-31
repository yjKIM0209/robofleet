package com.robofleet.api.common;

import com.robofleet.api.realtime.WsProperties;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * REST API의 교차 출처 허용 (CORS). 웹(로컬 개발 :15173, 배포 주소)이 API 서버(:18080)를 부르려면 필요합니다.
 *
 * <p>허용할 웹 주소는 WebSocket과 같은 목록({@code robofleet.ws.allowed-origins})을 씁니다. 주소 목록이 둘로 갈라져 한쪽만 고치는
 * 일을 막기 위해서입니다. 목록에 없는 출처의 요청은 403으로 거절합니다.
 */
@Configuration(proxyBeanMethods = false)
public class WebCorsConfig implements WebMvcConfigurer {

    private final WsProperties props;

    public WebCorsConfig(WsProperties props) {
        this.props = props;
    }

    @Override
    public void addCorsMappings(CorsRegistry registry) {
        registry.addMapping("/api/**")
                .allowedOriginPatterns(props.allowedOrigins().toArray(String[]::new))
                .allowedMethods("GET", "POST", "PUT", "PATCH", "DELETE")
                .allowedHeaders("*")
                .exposedHeaders("Content-Disposition")
                .maxAge(3600);
    }
}
