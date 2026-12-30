package com.robofleet.api;

import org.springframework.boot.SpringApplication;

/**
 * DB를 따로 띄우지 않고 실행하는 개발용 진입점. Testcontainers가 PostgreSQL 컨테이너를 띄우고 연결합니다. {@code cd backend &&
 * ./gradlew :api:bootTestRun}으로 실행합니다 (Docker 필요).
 */
public class TestApiApplication {

    public static void main(String[] args) {
        SpringApplication.from(ApiApplication::main)
                .with(TestcontainersConfiguration.class)
                .run(args);
    }
}
