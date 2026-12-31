package com.robofleet.api.alarm;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.Sort;
import org.springframework.web.server.ResponseStatusException;

class AlarmControllerTest {

    @Test
    void 정렬이_없으면_심각도_다음_최신순이고_모르는_필드는_400() {
        assertThat(AlarmController.parseSort(null)).isEqualTo(AlarmService.defaultSort());
        assertThat(AlarmController.parseSort(List.of("raisedAt,desc", "severity")))
                .isEqualTo(Sort.by(Sort.Order.desc("raisedAt"), Sort.Order.asc("severity")));
        boolean rejected = false;
        try {
            AlarmController.parseSort(List.of("robotId"));
        } catch (ResponseStatusException e) {
            rejected = e.getStatusCode().value() == 400;
        }
        assertThat(rejected).isTrue();
    }

    @Test
    void 열린_알람만_찾을_때만_기간_기본값을_두지_않는다() {
        assertThat(AlarmService.openOnly(List.of(AlarmStatus.ACTIVE, AlarmStatus.ACKED))).isTrue();
        assertThat(AlarmService.openOnly(List.of(AlarmStatus.ACTIVE))).isTrue();
        assertThat(AlarmService.openOnly(List.of(AlarmStatus.ACKED, AlarmStatus.CLEARED)))
                .isFalse();
        assertThat(AlarmService.openOnly(List.of())).isFalse();
    }
}
