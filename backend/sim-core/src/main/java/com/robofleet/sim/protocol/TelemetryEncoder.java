package com.robofleet.sim.protocol;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.List;

/**
 * 텔레메트리 스냅샷을 바이너리 v1로 인코딩합니다 (리틀 엔디언). 명세: {@code protocol/telemetry-v1.md}.
 *
 * <p>서버 방송과 녹화(데모 모드)가 같은 인코더를 씁니다. 결과는 {@code protocol/golden/}의 골든 샘플과 바이트 단위로 같아야 합니다.
 */
public final class TelemetryEncoder {

    private TelemetryEncoder() {}

    /** 새 버퍼에 인코딩합니다. 반환 버퍼는 읽기 위치 0, 끝 = 프레임 크기입니다. */
    public static ByteBuffer encode(long tick, double serverTimeMs, List<RobotTelemetry> robots) {
        ByteBuffer buf = ByteBuffer.allocate(TelemetryFormat.frameBytes(robots.size()));
        encodeInto(buf, tick, serverTimeMs, robots);
        return buf.flip();
    }

    /** 주어진 버퍼의 현재 위치부터 씁니다. 버퍼의 바이트 순서를 리틀 엔디언으로 바꿉니다. */
    public static void encodeInto(
            ByteBuffer buf, long tick, double serverTimeMs, List<RobotTelemetry> robots) {
        int count = robots.size();
        if (count > TelemetryFormat.MAX_ROBOTS) {
            throw new IllegalArgumentException("로봇 수가 너무 많습니다: " + count);
        }
        buf.order(ByteOrder.LITTLE_ENDIAN);
        buf.putShort((short) TelemetryFormat.MAGIC);
        buf.put((byte) TelemetryFormat.VERSION);
        buf.put((byte) TelemetryFormat.TYPE_SNAPSHOT);
        buf.putInt((int) tick); // u32: 하위 32비트
        buf.putDouble(serverTimeMs);
        buf.putShort((short) count);
        buf.putShort((short) 0);
        for (RobotTelemetry r : robots) {
            putRobot(buf, r);
        }
    }

    private static void putRobot(ByteBuffer buf, RobotTelemetry r) {
        if (r.robotIndex() < 0 || r.robotIndex() > 0xFFFF) {
            throw new IllegalArgumentException("robotIndex 범위 밖: " + r.robotIndex());
        }
        if (r.status() < 0 || r.status() > TelemetryFormat.MAX_STATUS) {
            throw new IllegalArgumentException("status 범위 밖: " + r.status());
        }
        if ((r.flags() & ~TelemetryFormat.FLAG_MASK) != 0) {
            throw new IllegalArgumentException("정의되지 않은 flags 비트: " + r.flags());
        }
        buf.putShort((short) r.robotIndex());
        buf.putFloat(r.x());
        buf.putFloat(r.y());
        buf.putShort(headingToRaw(r.headingRad()));
        buf.put((byte) Math.max(0, Math.min(100, r.battery())));
        buf.put((byte) r.status());
        buf.put((byte) r.flags());
        buf.put((byte) 0);
    }

    /** 회전각(rad)을 −π ~ π로 정규화한 뒤 rad × 10,000을 반올림해 i16으로 바꿉니다 (−31416 ~ 31416). */
    public static short headingToRaw(double headingRad) {
        double normalized = Math.IEEEremainder(headingRad, 2 * Math.PI);
        return (short) Math.round(normalized * TelemetryFormat.HEADING_SCALE);
    }
}
