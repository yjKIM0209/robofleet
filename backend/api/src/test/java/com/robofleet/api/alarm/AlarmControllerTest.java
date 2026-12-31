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
}
