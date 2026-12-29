package com.robofleet.sim;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class SimConstantsTest {

    @Test
    void 틱은_100ms_주기_10Hz() {
        assertThat(SimConstants.TICK_MILLIS).isEqualTo(100);
        assertThat(SimConstants.TICK_HZ).isEqualTo(10);
    }
}
