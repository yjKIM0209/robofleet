import org.springframework.boot.gradle.tasks.run.BootRun

plugins {
    alias(libs.plugins.spring.boot)
}

dependencies {
    implementation(platform(libs.spring.boot.bom))
    implementation(project(":sim-core"))

    implementation(libs.spring.boot.starter.webmvc)
    implementation(libs.spring.boot.starter.websocket)
    implementation(libs.spring.boot.starter.validation)
    implementation(libs.spring.boot.starter.actuator)
    implementation(libs.springdoc.webmvc.ui)

    // DB: 스키마는 Flyway 마이그레이션(src/main/resources/db/migration)만 바꿉니다 (설계서 10장)
    implementation(libs.spring.boot.starter.data.jpa)
    implementation(libs.spring.boot.starter.flyway)
    implementation(libs.flyway.database.postgresql)
    runtimeOnly(libs.postgresql)

    // Security는 2주차에 추가합니다.

    testImplementation(libs.spring.boot.starter.test)
    testImplementation(libs.spring.boot.starter.webmvc.test)
    // DB가 필요한 테스트는 Testcontainers(PostgreSQL 17)로 실제 DB를 띄웁니다 (H2 대신)
    testImplementation(libs.spring.boot.testcontainers)
    testImplementation(libs.testcontainers.postgresql)
    testImplementation(libs.testcontainers.junit.jupiter)
    testRuntimeOnly(libs.junit.platform.launcher)
}

springBoot {
    mainClass.set("com.robofleet.api.ApiApplication")
}

// ./gradlew :api:bootRun 은 local 프로필로 실행합니다.
tasks.named<BootRun>("bootRun") {
    args("--spring.profiles.active=local")
}

// ./gradlew :api:bootTestRun 은 DB 컨테이너(Testcontainers)를 함께 띄워 local 프로필로 실행합니다.
tasks.named<BootRun>("bootTestRun") {
    args("--spring.profiles.active=local")
}
