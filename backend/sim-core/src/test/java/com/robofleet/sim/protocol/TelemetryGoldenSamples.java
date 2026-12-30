package com.robofleet.sim.protocol;

import java.util.List;

/**
 * 텔레메트리 골든 샘플 정의. {@code protocol/golden/telemetry-*.bin}과 {@code .json}의 원본입니다.
 *
 * <p>샘플을 바꾸면 {@code ./gradlew :sim-core:exportTelemetryGolden}으로 파일을 다시 만들어 같은 PR에 넣습니다. TS 디코더 ·
 * 인코더도 같은 파일로 테스트합니다.
 */
final class TelemetryGoldenSamples {

    record Sample(
            String name,
            String description,
            long tick,
            double serverTimeMs,
            List<RobotTelemetry> robots) {}

    static final List<Sample> ALL =
            List.of(
                    new Sample(
                            "telemetry-basic",
                            "로봇 3대: 짐 실은 이동 · 선반 아래 대기 · 장애(활성 알람)",
                            123_456L,
                            1_798_596_000_123.0,
                            List.of(
                                    new RobotTelemetry(
                                            0,
                                            12.5f,
                                            3.5f,
                                            Math.PI / 2,
                                            87,
                                            1,
                                            TelemetryFormat.FLAG_LOADED),
                                    new RobotTelemetry(1, 30.5f, 20.5f, 0.0, 100, 0, 0),
                                    new RobotTelemetry(
                                            999,
                                            0.5f,
                                            39.5f,
                                            -Math.PI / 2,
                                            16,
                                            6,
                                            TelemetryFormat.FLAG_ALARM))),
                    new Sample(
                            "telemetry-empty", "로봇 0대 (헤더만)", 0L, 1_798_596_000_000.0, List.of()),
                    new Sample(
                            "telemetry-limits",
                            "경곗값: u32 최대 틱 · u16 최대 번호 · heading ±π와 정규화 · 배터리 0 · 모든 flags",
                            0xFFFF_FFFFL,
                            1_798_596_000_999.0,
                            List.of(
                                    new RobotTelemetry(
                                            65_535,
                                            59.75f,
                                            39.75f,
                                            Math.PI,
                                            0,
                                            7,
                                            TelemetryFormat.FLAG_MASK),
                                    new RobotTelemetry(2, 0.0f, 0.0f, -Math.PI, 100, 0, 0),
                                    new RobotTelemetry(
                                            3,
                                            25.125f,
                                            10.375f,
                                            3 * Math.PI / 2,
                                            50,
                                            5,
                                            TelemetryFormat.FLAG_COMMAND),
                                    new RobotTelemetry(
                                            4, 41.5f, 8.5f, 2 * Math.PI + 0.1, 64, 3, 0))));

    private TelemetryGoldenSamples() {}
}
