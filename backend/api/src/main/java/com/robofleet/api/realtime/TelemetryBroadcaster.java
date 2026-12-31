package com.robofleet.api.realtime;

import com.robofleet.sim.SimConstants;
import java.nio.ByteBuffer;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.BinaryMessage;

/**
 * 틱마다 텔레메트리 스냅샷을 모든 세션에 보냅니다 (설계서 9-4).
 *
 * <ul>
 *   <li>인코딩은 틱마다 한 번. 세션마다 같은 바이트를 위치만 따로 가진 버퍼({@link ByteBuffer#duplicate()})로 넘깁니다.
 *   <li>숨긴 탭({@code VIEW visible:false})에는 1초에 한 번(틱 번호가 10의 배수일 때)만 보냅니다.
 *   <li>틱 스레드는 각 세션 대기열에 넣기만 합니다. 실제 전송은 세션별 전송 스레드가 합니다.
 * </ul>
 */
@Component
public class TelemetryBroadcaster {

    /** 숨긴 탭에 보내는 간격 (틱) = 1Hz */
    static final int HIDDEN_EVERY_TICKS = SimConstants.TICK_HZ;

    private final SessionRegistry sessions;

    public TelemetryBroadcaster(SessionRegistry sessions) {
        this.sessions = sessions;
    }

    /** 스냅샷 한 장을 보냅니다. 받을 세션 수를 돌려줍니다. */
    public int broadcast(ByteBuffer frame, long tick) {
        boolean hiddenTick = tick % HIDDEN_EVERY_TICKS == 0;
        int sent = 0;
        for (FleetClient client : sessions.clients()) {
            if (client.isVisible() || hiddenTick) {
                client.offer(new BinaryMessage(frame.duplicate()));
                sent++;
            }
        }
        return sent;
    }
}
