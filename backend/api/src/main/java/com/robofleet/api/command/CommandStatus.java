package com.robofleet.api.command;

import java.util.EnumSet;
import java.util.Set;

/** 명령 상태 (설계서 6-4): REQUESTED → SENT → ACKED → DONE, 실패는 FAILED · TIMEOUT(5초) · REJECTED */
public enum CommandStatus {
    REQUESTED,
    SENT,
    ACKED,
    DONE,
    FAILED,
    TIMEOUT,
    REJECTED;

    /** 아직 끝나지 않은 상태 (이 동안 같은 로봇의 새 명령은 거부) */
    public static final Set<CommandStatus> OPEN = EnumSet.of(REQUESTED, SENT, ACKED);

    public boolean isFinal() {
        return !OPEN.contains(this);
    }
}
