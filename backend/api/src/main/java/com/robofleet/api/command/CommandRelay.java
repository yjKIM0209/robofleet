package com.robofleet.api.command;

import com.robofleet.sim.engine.RobotCommand;
import com.robofleet.sim.engine.Simulator;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Optional;
import java.util.SplittableRandom;
import java.util.UUID;
import java.util.concurrent.ConcurrentLinkedQueue;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * 명령 중계 (설계서 6-4). 요청은 아무 스레드에서나 {@link #submit}으로 넣고, 틱 스레드가 100ms마다 {@link #step}으로 진행합니다 —
 * 시뮬레이터는 틱 스레드만 바꿉니다.
 *
 * <ol>
 *   <li>새 요청: 지금 상태로 보낼 수 없으면 REJECTED, 아니면 SENT (로봇에 flags bit2 표시)
 *   <li>로봇 응답 지연 100~300ms 뒤: 약 2%는 FAILED(통신 오류 흉내), 나머지는 ACKED
 *   <li>다음 100ms에 실행: 성공이면 DONE, 그 사이 상태가 바뀌어 할 수 없으면 FAILED
 *   <li>5초 안에 수신 확인이 없으면 TIMEOUT
 * </ol>
 *
 * <p>접속자가 없어 시뮬레이터 틱을 건너뛰는 동안에도 진행합니다. 응답 지연 · 실패에는 따로 둔 난수를 써서 시뮬레이터 움직임(시드 결정성)에 영향을 주지 않습니다.
 */
@Component
public class CommandRelay {

    static final double DEFAULT_FAILURE_RATE = 0.02;

    /** 수신 확인을 기다리는 최대 단계 (100ms × 50 = 5초) */
    static final int TIMEOUT_STEPS = 50;

    static final String STRESS_REFUSAL = "부하 측정 모드에서는 명령을 보낼 수 없습니다";
    static final String LINK_FAILURE = "로봇이 명령을 받지 못했습니다 (통신 오류). 다시 시도하세요";
    static final String TIMEOUT_REASON = "5초 안에 로봇이 응답하지 않았습니다";

    private record Order(UUID id, int robot, RobotCommand type) {}

    private static final class Flight {
        final Order order;
        int ackIn;
        int age;
        boolean acked;

        Flight(Order order, int ackIn) {
            this.order = order;
            this.ackIn = ackIn;
        }
    }

    private final ConcurrentLinkedQueue<Order> inbox = new ConcurrentLinkedQueue<>();

    /** 보낸 뒤 끝나지 않은 명령 (틱 스레드만) */
    private final List<Flight> flights = new ArrayList<>();

    private final SplittableRandom random;
    private final double failureRate;
    private final int minAckSteps;
    private final int maxAckSteps;

    /** 운영 기본값: 응답 지연 100~300ms, 실패율 2% */
    public CommandRelay() {
        this(DEFAULT_FAILURE_RATE);
    }

    /**
     * @param failureRate 통신 오류로 실패하는 비율 ({@code robofleet.command.failure-rate}, 기본 0.02). 테스트는 0으로
     *     둡니다
     */
    @Autowired
    public CommandRelay(@Value("${robofleet.command.failure-rate:0.02}") double failureRate) {
        this(new SplittableRandom(), failureRate, 1, 3);
    }

    /** 테스트: 난수 · 실패율 · 응답 지연(단계 수)을 정합니다 */
    CommandRelay(SplittableRandom random, double failureRate, int minAckSteps, int maxAckSteps) {
        this.random = random;
        this.failureRate = failureRate;
        this.minAckSteps = minAckSteps;
        this.maxAckSteps = maxAckSteps;
    }

    /** 명령을 넣습니다 (아무 스레드). 결과는 {@link #step}이 내는 이벤트로 옵니다. */
    public void submit(UUID id, int robot, RobotCommand type) {
        inbox.add(new Order(id, robot, type));
    }

    /**
     * 한 단계(100ms) 진행합니다. 틱 스레드에서만 부릅니다. {@code sim}이 null이면(부하 측정 모드) 새 요청을 모두 거부합니다.
     *
     * @return 이번 단계에 생긴 상태 변화 (보낸 순서)
     */
    public List<CommandEvent> step(Simulator sim, Instant now) {
        List<CommandEvent> out = new ArrayList<>();
        Iterator<Flight> it = flights.iterator();
        while (it.hasNext()) {
            Flight f = it.next();
            f.age++;
            CommandEvent done = null;
            if (f.acked) {
                Optional<String> failed = sim.execute(f.order.robot(), f.order.type());
                done =
                        event(
                                f.order,
                                failed.isEmpty() ? CommandStatus.DONE : CommandStatus.FAILED,
                                now,
                                failed.orElse(null));
            } else if (f.age >= TIMEOUT_STEPS) {
                done = event(f.order, CommandStatus.TIMEOUT, now, TIMEOUT_REASON);
            } else if (--f.ackIn <= 0) {
                if (random.nextDouble() < failureRate) {
                    done = event(f.order, CommandStatus.FAILED, now, LINK_FAILURE);
                } else {
                    f.acked = true;
                    out.add(event(f.order, CommandStatus.ACKED, now, null));
                }
            }
            if (done != null) {
                out.add(done);
                sim.markCommand(f.order.robot(), false);
                it.remove();
            }
        }
        Order order;
        while ((order = inbox.poll()) != null) {
            if (sim == null) {
                out.add(event(order, CommandStatus.REJECTED, now, STRESS_REFUSAL));
                continue;
            }
            Optional<String> refused = sim.rejectReason(order.robot(), order.type());
            if (refused.isPresent()) {
                out.add(event(order, CommandStatus.REJECTED, now, refused.get()));
                continue;
            }
            sim.markCommand(order.robot(), true);
            int ackIn = minAckSteps + random.nextInt(maxAckSteps - minAckSteps + 1);
            flights.add(new Flight(order, ackIn));
            out.add(event(order, CommandStatus.SENT, now, null));
        }
        return out;
    }

    private static CommandEvent event(
            Order order, CommandStatus status, Instant at, String reason) {
        return new CommandEvent(order.id(), order.robot(), status, at, reason);
    }
}
