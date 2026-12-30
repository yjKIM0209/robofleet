package com.robofleet.api;

import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Bean;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * 테스트용 PostgreSQL 컨테이너. 운영과 같은 PostgreSQL 17을 Docker로 띄우고, {@link ServiceConnection}이 DataSource 연결
 * 정보를 자동으로 채웁니다. DB가 필요한 테스트는 {@code @Import(TestcontainersConfiguration.class)}를 붙입니다.
 *
 * <p>Docker가 켜져 있어야 합니다 (윈도우 · 맥은 Docker Desktop, CI는 GitHub 러너의 Docker).
 */
@TestConfiguration(proxyBeanMethods = false)
public class TestcontainersConfiguration {

    /** docker-compose.yml과 같은 이미지 버전. */
    static final String POSTGRES_IMAGE = "postgres:17.12";

    @Bean
    @ServiceConnection
    PostgreSQLContainer postgres() {
        return new PostgreSQLContainer(POSTGRES_IMAGE);
    }
}
