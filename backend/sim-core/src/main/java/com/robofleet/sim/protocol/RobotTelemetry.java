package com.robofleet.sim.protocol;

/**
 * 스냅샷에 담기는 로봇 한 대의 값.
 *
 * @param robotIndex 로봇 번호 ({@code GET /robots} 순서, 0~65535)
 * @param x 위치(m)
 * @param y 위치(m)
 * @param headingRad 회전각(rad). 인코딩할 때 −π ~ π로 정규화합니다
 * @param battery 배터리(%) 0~100
 * @param status 상태 코드 0~7 (설계서 6-2)
 * @param flags {@link TelemetryFormat#FLAG_LOADED} · {@link TelemetryFormat#FLAG_ALARM} · {@link
 *     TelemetryFormat#FLAG_COMMAND} 조합
 */
public record RobotTelemetry(
        int robotIndex, float x, float y, double headingRad, int battery, int status, int flags) {}
