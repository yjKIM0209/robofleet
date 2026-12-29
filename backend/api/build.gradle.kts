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

    // DB(JPA · Flyway · PostgreSQL)와 Security는 0단계 계약 작업(Flyway V1)과 2주차에 추가합니다.

    testImplementation(libs.spring.boot.starter.test)
    testImplementation(libs.spring.boot.starter.webmvc.test)
    testRuntimeOnly(libs.junit.platform.launcher)
}

springBoot {
    mainClass.set("com.robofleet.api.ApiApplication")
}

// ./gradlew :api:bootRun 은 local 프로필로 실행합니다.
tasks.named<BootRun>("bootRun") {
    args("--spring.profiles.active=local")
}
