plugins {
    `java-library`
}

// 순수 Java 모듈: Spring 의존성을 넣지 않습니다.
// (테스트 라이브러리 버전만 Spring Boot BOM에서 가져옵니다)
dependencies {
    testImplementation(platform(libs.spring.boot.bom))
    testImplementation(libs.junit.jupiter)
    testImplementation(libs.assertj.core)
    testRuntimeOnly(libs.junit.platform.launcher)
}
