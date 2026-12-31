package com.robofleet.api.alarm;

import java.util.List;

/** 알람 목록 한 페이지 (protocol/openapi-v1.yaml {@code AlarmPage}). 제네릭 대신 이름 있는 record (스키마 이름 고정). */
public record AlarmPage(
        List<Alarm> content, int page, int size, long totalElements, int totalPages) {}
