package com.robofleet.api.robot;

import com.robofleet.api.alarm.AlarmService;
import com.robofleet.api.command.CommandService;
import com.robofleet.api.sim.SimulationRunner;
import com.robofleet.sim.engine.RobotView;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/** 로봇 API (protocol/openapi-v1.yaml {@code robots}) */
@RestController
@RequestMapping("/api/v1/robots")
@Tag(name = "robots")
public class RobotController {

    /** 틱 스레드가 로봇 상태를 넘겨주기까지 기다리는 최대 시간 (보통 100ms 안) */
    static final long WAIT_MILLIS = 2_000;

    private final FleetDirectory fleet;
    private final SimulationRunner runner;
    private final CommandService commands;
    private final AlarmService alarms;

    public RobotController(
            FleetDirectory fleet,
            SimulationRunner runner,
            CommandService commands,
            AlarmService alarms) {
        this.fleet = fleet;
        this.runner = runner;
        this.commands = commands;
        this.alarms = alarms;
    }

    @GetMapping
    @Operation(
            operationId = "listRobots",
            summary = "로봇 전체 목록 (페이지 없음)",
            description = "순서가 텔레메트리 robotIndex와 같습니다. WS FLEET_RESET을 받으면 다시 조회합니다.")
    public RobotListResponse list() {
        List<RobotSummary> robots = new ArrayList<>(fleet.robotCount());
        for (int i = 0; i < fleet.robotCount(); i++) {
            robots.add(new RobotSummary(i, RobotCodes.code(i), RobotModel.AMR_S200.name(), null));
        }
        return new RobotListResponse(robots, List.of(RobotModel.AMR_S200));
    }

    @GetMapping("/{robotCode}")
    @Operation(
            operationId = "getRobot",
            summary = "로봇 상세 (모델 제원 · 고장 부위 · 처리 중 명령 · 최근 알람 3건 · 하는 일 · 경로)")
    public RobotDetail get(@PathVariable String robotCode) {
        int robot = RobotCodes.index(robotCode);
        if (robot < 0 || robot >= fleet.robotCount()) {
            throw new ResponseStatusException(
                    HttpStatus.NOT_FOUND, "로봇(" + robotCode + ")을 찾을 수 없습니다");
        }
        RobotView view = view(robot);
        return new RobotDetail(
                robot,
                RobotCodes.code(robot),
                RobotModel.AMR_S200.name(),
                RobotModel.AMR_S200,
                null,
                view == null ? null : view.fault(),
                null,
                commands.pending(robot).orElse(null),
                alarms.recent(fleet.robotId(robot), 3),
                view == null ? null : view.status(),
                view == null ? null : view.task(),
                view != null && view.parked(),
                view != null && view.loaded(),
                view == null || view.goalNode() < 0 ? null : view.goalNode(),
                view == null ? List.of() : view.route());
    }

    /** 틱 스레드에서 만든 로봇 상태. 부하 측정 모드(운영 시뮬레이터 없음)면 null */
    private RobotView view(int robot) {
        try {
            return runner.inspect(robot).get(WAIT_MILLIS, TimeUnit.MILLISECONDS);
        } catch (ExecutionException e) {
            if (e.getCause() instanceof IllegalStateException) {
                return null;
            }
            throw new IllegalStateException("로봇 상태를 읽지 못했습니다", e.getCause());
        } catch (TimeoutException e) {
            throw new ResponseStatusException(
                    HttpStatus.SERVICE_UNAVAILABLE, "시뮬레이터가 응답하지 않습니다. 잠시 후 다시 시도해 주세요");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "요청이 중단되었습니다");
        }
    }
}
