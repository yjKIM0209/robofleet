package com.robofleet.api.robot;

import com.robofleet.api.alarm.Alarm;
import com.robofleet.api.command.Command;
import com.robofleet.api.mission.Mission;
import com.robofleet.sim.engine.FaultComponent;
import com.robofleet.sim.engine.RobotStatus;
import java.util.List;

/**
 * 로봇 상세 (protocol/openapi-v1.yaml {@code RobotDetail}, 화면설계서 M02).
 *
 * @param faultComponent 장애(ERROR)일 때 고장 부위
 * @param currentMission 진행 중인 미션 (미션 저장 기능 전에는 null — 대신 {@code task} · {@code goalNodeId})
 * @param pendingCommand 처리 중인 명령 (있으면 그 로봇의 명령 버튼을 막음)
 * @param recentAlarms 최근 알람 3건 (최신순)
 * @param status 지금 상태 (텔레메트리와 같음, 요청 시점)
 * @param task 하는 일 (PICK · DROP · PARK · CHARGE, 없으면 null)
 * @param parked 선반 아래 주차 위치에 서 있음
 * @param loaded 짐 있음
 * @param goalNodeId 목적지 칸 (없으면 null)
 * @param route 지금부터 목적지까지 지날 칸 (화면의 경로선)
 */
public record RobotDetail(
        int index,
        String code,
        String model,
        RobotModel modelSpec,
        Integer homeNodeId,
        FaultComponent faultComponent,
        Mission currentMission,
        Command pendingCommand,
        List<Alarm> recentAlarms,
        RobotStatus status,
        String task,
        boolean parked,
        boolean loaded,
        Integer goalNodeId,
        List<Integer> route) {}
