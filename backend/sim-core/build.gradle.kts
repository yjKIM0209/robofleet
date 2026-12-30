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

// 골든 파일(저장소 루트 protocol/)이 바뀌어도 테스트를 다시 돌립니다.
tasks.named<Test>("test") {
    inputs.dir(rootProject.file("../protocol")).withPathSensitivity(PathSensitivity.RELATIVE)
}

// 맵 JSON v1 다시 만들기: cd backend && ./gradlew :sim-core:exportMap
// 맵 생성 규칙(WarehouseMapGenerator)을 바꿨다면 실행해서 protocol/maps/warehouse-v1.json 을 같은 PR에 넣습니다.
tasks.register<JavaExec>("exportMap") {
    group = "robofleet"
    description = "맵 JSON v1(protocol/maps/warehouse-v1.json)을 다시 만듭니다"
    classpath = sourceSets["main"].runtimeClasspath
    mainClass.set("com.robofleet.sim.map.MapExport")
    args(rootProject.file("../protocol/maps/warehouse-v1.json").absolutePath)
}

// 텔레메트리 골든 샘플 다시 만들기: cd backend && ./gradlew :sim-core:exportTelemetryGolden
// 샘플(테스트 코드 TelemetryGoldenSamples)이나 인코더를 바꿨다면 실행해서 protocol/golden/ 을 같은 PR에 넣습니다.
tasks.register<JavaExec>("exportTelemetryGolden") {
    group = "robofleet"
    description = "텔레메트리 골든 샘플(protocol/golden/telemetry-*)을 다시 만듭니다"
    classpath = sourceSets["test"].runtimeClasspath
    mainClass.set("com.robofleet.sim.protocol.TelemetryGoldenExport")
    args(rootProject.file("../protocol/golden").absolutePath)
}
