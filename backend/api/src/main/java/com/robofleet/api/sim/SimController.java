package com.robofleet.api.sim;

import com.robofleet.api.robot.RobotCodes;
import com.robofleet.sim.engine.Scenario;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/**
 * 시뮬레이터 API (protocol/openapi-v1.yaml {@code sim}). 지금은 장애 시나리오 주입만 있습니다. 관리자(ADMIN) 권한 검사 · 공개 데모
 * 제한(분당 5회 · 5분 뒤 복구)은 로그인 기능과 함께 붙입니다.
 */
@RestController
@RequestMapping("/api/v1/sim")
@Tag(name = "sim")
public class SimController {

    /** 틱 스레드가 시나리오를 넣기까지 기다리는 최대 시간 (보통 100ms 안) */
    static final long WAIT_MILLIS = 2_000;

    private final SimulationRunner runner;

    public SimController(SimulationRunner runner) {
        this.runner = runner;
    }

    @PostMapping("/scenarios/{name}")
    @ResponseStatus(HttpStatus.ACCEPTED)
    @Operation(
            operationId = "injectScenario",
            summary = "장애 시나리오 주입 (deadlock · battery-drain · robot-fault)",
            description =
                    "deadlock: 통과 전용 선반 열에 빈 로봇 2대를 마주 세움 → 3초 뒤 DEADLOCK, 자동 해소면 3초 뒤 우회."
                            + " battery-drain: 운행 로봇 3대 배터리 급감 → LOW_BATTERY (한 대는 MAJOR), 충전을 시작하면 해소."
                            + " robot-fault: 운행 로봇 1대 장애 → ROBOT_FAULT (고장 부위 무작위), RESET 명령으로 해소."
                            + " 넣을 자리 · 로봇이 없거나 부하 측정 모드면 409.")
    public ScenarioResult inject(@PathVariable String name) {
        Scenario scenario =
                Scenario.of(name)
                        .orElseThrow(
                                () ->
                                        new ResponseStatusException(
                                                HttpStatus.BAD_REQUEST,
                                                "알 수 없는 시나리오입니다: "
                                                        + name
                                                        + " (deadlock · battery-drain · robot-fault)"));
        List<Integer> robots = await(scenario);
        if (robots.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, noRoom(scenario));
        }
        return new ScenarioResult(scenario.id, robots.stream().map(RobotCodes::code).toList());
    }

    private List<Integer> await(Scenario scenario) {
        try {
            return runner.inject(scenario).get(WAIT_MILLIS, TimeUnit.MILLISECONDS);
        } catch (ExecutionException e) {
            if (e.getCause() instanceof IllegalStateException refused) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, refused.getMessage());
            }
            throw new IllegalStateException("장애 시나리오를 넣지 못했습니다", e.getCause());
        } catch (TimeoutException e) {
            throw new ResponseStatusException(
                    HttpStatus.SERVICE_UNAVAILABLE, "시뮬레이터가 응답하지 않습니다. 잠시 후 다시 시도해 주세요");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "요청이 중단되었습니다");
        }
    }

    private static String noRoom(Scenario scenario) {
        return switch (scenario) {
            case DEADLOCK -> "지금은 통과 전용 열에 빈 자리나 주차 중인 로봇이 없어 데드락을 만들 수 없습니다";
            case BATTERY_DRAIN, ROBOT_FAULT -> "지금은 운행 중인 로봇이 없어 시나리오를 넣을 수 없습니다";
        };
    }
}
