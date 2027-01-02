package com.robofleet.api.robot;

/**
 * 로봇 목록 한 줄 (protocol/openapi-v1.yaml {@code RobotSummary})
 *
 * @param index 텔레메트리 robotIndex (0부터)
 * @param homeNodeId 정해진 주차 위치가 없으면 null (가까운 선반 칸에 주차)
 */
public record RobotSummary(int index, String code, String model, Integer homeNodeId) {}
