package com.robofleet.api.robot;

/** 로봇 코드 ↔ 텔레메트리 번호. 번호 0이 {@code AMR-0001}입니다 (API · 화면에 보이는 이름). */
public final class RobotCodes {

    private RobotCodes() {}

    public static String code(int index) {
        return String.format("AMR-%04d", index + 1);
    }

    /** {@code AMR-0123} → 122. 형식이 맞지 않으면 -1 */
    public static int index(String code) {
        if (code == null || !code.matches("AMR-\\d{4}")) {
            return -1;
        }
        return Integer.parseInt(code.substring(4)) - 1;
    }
}
