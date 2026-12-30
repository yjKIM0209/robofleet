package com.robofleet.sim.map;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

/**
 * 맵 JSON v1 파일을 다시 만듭니다. {@code cd backend && ./gradlew :sim-core:exportMap}으로 실행합니다.
 *
 * <p>맵 생성 규칙을 바꿨다면 이 명령으로 {@code protocol/maps/warehouse-v1.json}을 다시 만들어 같은 PR에 넣습니다.
 */
public final class MapExport {

    private MapExport() {}

    public static void main(String[] args) throws IOException {
        if (args.length != 1) {
            throw new IllegalArgumentException("사용법: MapExport <출력 파일 경로>");
        }
        Path out = Path.of(args[0]);
        Files.createDirectories(out.toAbsolutePath().getParent());
        Files.writeString(
                out, MapJson.write(WarehouseMapGenerator.generate()), StandardCharsets.UTF_8);
        System.out.println("wrote map JSON: " + out.toAbsolutePath().normalize());
    }
}
