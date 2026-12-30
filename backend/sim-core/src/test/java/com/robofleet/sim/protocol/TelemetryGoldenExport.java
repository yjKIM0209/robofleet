package com.robofleet.sim.protocol;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Locale;

/**
 * 텔레메트리 골든 샘플({@code .bin} + 기대값 {@code .json})을 다시 만듭니다. {@code cd backend && ./gradlew
 * :sim-core:exportTelemetryGolden}으로 실행합니다.
 */
final class TelemetryGoldenExport {

    private TelemetryGoldenExport() {}

    public static void main(String[] args) throws IOException {
        if (args.length != 1) {
            throw new IllegalArgumentException("사용법: TelemetryGoldenExport <protocol/golden 폴더>");
        }
        Path dir = Path.of(args[0]);
        Files.createDirectories(dir);
        for (TelemetryGoldenSamples.Sample s : TelemetryGoldenSamples.ALL) {
            Files.write(dir.resolve(s.name() + ".bin"), bytes(s));
            Files.writeString(dir.resolve(s.name() + ".json"), json(s), StandardCharsets.UTF_8);
            System.out.println("wrote " + s.name() + " (.bin, .json)");
        }
    }

    static byte[] bytes(TelemetryGoldenSamples.Sample s) {
        ByteBuffer buf = TelemetryEncoder.encode(s.tick(), s.serverTimeMs(), s.robots());
        byte[] out = new byte[buf.remaining()];
        buf.get(out);
        return out;
    }

    /** 기대값 JSON. 디코더가 읽어야 하는 값을 그대로 적습니다 (heading은 저장된 정수 headingRaw). */
    static String json(TelemetryGoldenSamples.Sample s) {
        StringBuilder sb = new StringBuilder();
        sb.append("{\n");
        sb.append("  \"description\": \"").append(s.description()).append("\",\n");
        sb.append("  \"magic\": ").append(TelemetryFormat.MAGIC).append(",\n");
        sb.append("  \"version\": ").append(TelemetryFormat.VERSION).append(",\n");
        sb.append("  \"type\": ").append(TelemetryFormat.TYPE_SNAPSHOT).append(",\n");
        sb.append("  \"tick\": ").append(s.tick() & 0xFFFF_FFFFL).append(",\n");
        sb.append("  \"serverTimeMs\": ").append((long) s.serverTimeMs()).append(",\n");
        sb.append("  \"count\": ").append(s.robots().size()).append(",\n");
        sb.append("  \"bytes\": ")
                .append(TelemetryFormat.frameBytes(s.robots().size()))
                .append(",\n");
        sb.append("  \"robots\": [");
        for (int i = 0; i < s.robots().size(); i++) {
            RobotTelemetry r = s.robots().get(i);
            sb.append(i == 0 ? "\n" : ",\n");
            sb.append(
                    String.format(
                            Locale.ROOT,
                            "    { \"robotIndex\": %d, \"x\": %s, \"y\": %s, \"headingRaw\": %d,"
                                    + " \"battery\": %d, \"status\": %d, \"flags\": %d }",
                            r.robotIndex(),
                            Float.toString(r.x()),
                            Float.toString(r.y()),
                            TelemetryEncoder.headingToRaw(r.headingRad()),
                            Math.max(0, Math.min(100, r.battery())),
                            r.status(),
                            r.flags()));
        }
        sb.append(s.robots().isEmpty() ? "]\n" : "\n  ]\n");
        sb.append("}\n");
        return sb.toString();
    }
}
