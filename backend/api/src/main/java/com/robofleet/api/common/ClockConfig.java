package com.robofleet.api.common;

import java.time.Clock;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** 서버 시각. 테스트에서 시계를 바꿔 끼울 수 있게 {@code Clock.systemUTC()}를 직접 부르지 않고 이 빈을 받습니다. */
@Configuration(proxyBeanMethods = false)
public class ClockConfig {

    @Bean
    Clock clock() {
        return Clock.systemUTC();
    }
}
