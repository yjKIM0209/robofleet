package com.robofleet.api.robot;

/**
 * 로봇 모델 제원 (protocol/openapi-v1.yaml {@code RobotModel}). 지금은 한 기종뿐입니다.
 *
 * @param name 모델명
 * @param widthM 폭 (m)
 * @param lengthM 길이 (m)
 * @param maxPayloadKg 최대 적재 (kg)
 * @param maxSpeedMps 최고 속도 (m/s, 시뮬레이터 주행 속도와 같음)
 */
public record RobotModel(
        String name, double widthM, double lengthM, int maxPayloadKg, double maxSpeedMps) {

    /** 창고 로봇 기본 기종 (화면설계서 M02 탑뷰 0.6 × 0.9m) */
    public static final RobotModel AMR_S200 = new RobotModel("AMR-S200", 0.6, 0.9, 200, 1.5);
}
