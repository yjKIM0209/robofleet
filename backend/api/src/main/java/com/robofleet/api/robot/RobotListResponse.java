package com.robofleet.api.robot;

import java.util.List;

/** 로봇 전체 목록 (protocol/openapi-v1.yaml {@code RobotListResponse}). 순서가 텔레메트리 robotIndex와 같습니다. */
public record RobotListResponse(List<RobotSummary> robots, List<RobotModel> models) {}
