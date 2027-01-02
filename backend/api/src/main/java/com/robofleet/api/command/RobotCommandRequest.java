package com.robofleet.api.command;

import com.robofleet.sim.engine.RobotCommand;
import jakarta.validation.constraints.NotNull;

/** 개별 로봇 명령 요청 (protocol/openapi-v1.yaml {@code RobotCommandRequest}) */
public record RobotCommandRequest(@NotNull RobotCommand type) {}
