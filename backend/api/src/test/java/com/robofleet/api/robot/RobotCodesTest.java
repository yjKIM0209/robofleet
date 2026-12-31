package com.robofleet.api.robot;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class RobotCodesTest {

    @Test
    void 번호_0이_AMR_0001이고_형식이_틀리면_마이너스_1() {
        assertThat(RobotCodes.code(0)).isEqualTo("AMR-0001");
        assertThat(RobotCodes.code(4999)).isEqualTo("AMR-5000");
        assertThat(RobotCodes.index("AMR-0123")).isEqualTo(122);
        assertThat(RobotCodes.index("AMR-12")).isEqualTo(-1);
        assertThat(RobotCodes.index(null)).isEqualTo(-1);
    }
}
