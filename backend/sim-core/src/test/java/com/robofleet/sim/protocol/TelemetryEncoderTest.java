package com.robofleet.sim.protocol;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

class TelemetryEncoderTest {

    private static final Path GOLDEN = Path.of("..", "..", "protocol", "golden");

    @Test
    void 골든_샘플과_바이트_단위로_같다() throws IOException {
        for (TelemetryGoldenSamples.Sample s : TelemetryGoldenSamples.ALL) {
            byte[] golden = Files.readAllBytes(GOLDEN.resolve(s.name() + ".bin"));
            assertThat(TelemetryGoldenExport.bytes(s))
                    .as("%s: 샘플이 바뀌었으면 :sim-core:exportTelemetryGolden 으로 다시 만드세요", s.name())
                    .containsExactly(golden);
            String json =
                    Files.readString(GOLDEN.resolve(s.name() + ".json"), StandardCharsets.UTF_8);
            assertThat(TelemetryGoldenExport.json(s)).as("%s 기대값 JSON", s.name()).isEqualTo(json);
        }
    }

    @Test
    void 로봇_1000대_프레임은_16020바이트() {
        List<RobotTelemetry> robots = new ArrayList<>();
        for (int i = 0; i < 1_000; i++) {
            robots.add(new RobotTelemetry(i, i % 60 + 0.5f, i % 40 + 0.5f, 0, 50, 0, 0));
        }
        ByteBuffer buf = TelemetryEncoder.encode(1, 0, robots);
        assertThat(buf.remaining()).isEqualTo(16_020);
        assertThat(TelemetryFormat.frameBytes(1_000)).isEqualTo(16_020);
    }

    @Test
    void 헤더는_리틀_엔디언_RF로_시작한다() {
        ByteBuffer buf = TelemetryEncoder.encode(7, 0, List.of());
        assertThat(buf.get(0)).isEqualTo((byte) 0x46); // 'F'
        assertThat(buf.get(1)).isEqualTo((byte) 0x52); // 'R'
        assertThat(buf.order(ByteOrder.LITTLE_ENDIAN).getInt(4)).isEqualTo(7);
    }

    @Test
    void 회전각은_가장_가까운_값으로_정규화한다() {
        assertThat(TelemetryEncoder.headingToRaw(Math.PI / 2)).isEqualTo((short) 15_708);
        assertThat(TelemetryEncoder.headingToRaw(3 * Math.PI / 2)).isEqualTo((short) -15_708);
        assertThat(TelemetryEncoder.headingToRaw(2 * Math.PI + 0.1)).isEqualTo((short) 1_000);
        assertThat(TelemetryEncoder.headingToRaw(Math.PI)).isEqualTo((short) 31_416);
        assertThat(TelemetryEncoder.headingToRaw(-Math.PI)).isEqualTo((short) -31_416);
    }

    @Test
    void 범위를_벗어난_값은_거부하고_배터리는_0에서_100으로_자른다() {
        assertThatThrownBy(
                        () ->
                                TelemetryEncoder.encode(
                                        0, 0, List.of(new RobotTelemetry(0, 0, 0, 0, 50, 8, 0))))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(
                        () ->
                                TelemetryEncoder.encode(
                                        0, 0, List.of(new RobotTelemetry(0, 0, 0, 0, 50, 0, 8))))
                .isInstanceOf(IllegalArgumentException.class);
        ByteBuffer buf =
                TelemetryEncoder.encode(0, 0, List.of(new RobotTelemetry(0, 0, 0, 0, 150, 0, 0)));
        assertThat(buf.get(TelemetryFormat.HEADER_BYTES + 12)).isEqualTo((byte) 100);
    }
}
