package com.robofleet.api.sim;

import java.util.List;

/**
 * 장애 시나리오 주입 결과 (protocol/openapi-v1.yaml {@code ScenarioResult}).
 *
 * @param scenario 시나리오 이름 (deadlock · battery-drain · robot-fault)
 * @param robots 영향을 받은 로봇 코드
 */
public record ScenarioResult(String scenario, List<String> robots) {}
