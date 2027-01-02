package com.robofleet.api.command;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** 원격 명령 API (protocol/openapi-v1.yaml {@code commands}). 명령의 OPERATOR 권한 검사는 로그인 기능에서 붙입니다. */
@RestController
@RequestMapping("/api/v1")
@Tag(name = "commands")
public class CommandController {

    private final CommandService commands;

    public CommandController(CommandService commands) {
        this.commands = commands;
    }

    @PostMapping("/robots/{robotCode}/commands")
    @ResponseStatus(HttpStatus.ACCEPTED)
    @Operation(
            operationId = "sendRobotCommand",
            summary = "개별 로봇 명령 (PAUSE · RESUME · RETURN_HOME · RESET)",
            description =
                    "요청을 기록하고 바로 202를 돌려줍니다. 최종 결과는 WS COMMAND_UPDATED로 받습니다 (낙관적 업데이트 없음)."
                            + " 같은 로봇에 처리 중인 명령이 있으면 202 + status REJECTED로 답하고 이력에 남깁니다."
                            + " 같은 Idempotency-Key로 다시 보내면 처음 명령을 돌려줍니다.")
    public Command send(
            @PathVariable String robotCode,
            @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
            @Valid @RequestBody RobotCommandRequest request) {
        return commands.request(robotCode, request.type(), idempotencyKey);
    }

    @GetMapping("/commands")
    @Operation(operationId = "listCommands", summary = "명령 이력 (보관 30일)")
    public CommandPage list(
            @RequestParam(required = false) List<CommandStatus> status,
            @RequestParam(required = false) List<CommandType> type,
            @RequestParam(required = false) CommandTarget target,
            @RequestParam(required = false) String robotCode,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME)
                    Instant from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME)
                    Instant to,
            @RequestParam(defaultValue = "0") @Min(0) int page,
            @RequestParam(defaultValue = "20") @Min(1) @Max(500) int size) {
        return commands.list(
                new CommandService.CommandQuery(
                        status, type, target, robotCode, from, to, page, size));
    }

    @GetMapping("/commands/{commandId}")
    @Operation(operationId = "getCommand", summary = "명령 상태 · 상세")
    public Command get(@PathVariable UUID commandId) {
        return commands.get(commandId);
    }
}
