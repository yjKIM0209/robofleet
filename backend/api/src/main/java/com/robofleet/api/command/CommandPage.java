package com.robofleet.api.command;

import java.util.List;

/** 명령 목록 한 페이지 (protocol/openapi-v1.yaml {@code CommandPage}) */
public record CommandPage(
        List<Command> content, int page, int size, long totalElements, int totalPages) {}
