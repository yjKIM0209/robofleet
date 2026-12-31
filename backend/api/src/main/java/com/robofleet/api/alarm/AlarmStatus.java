package com.robofleet.api.alarm;

/** 알람 상태 (설계서 6-3): ACTIVE → ACKED(운영자 확인) → CLEARED(조건 해소). 확인 없이 해소되면 ACTIVE → CLEARED. */
public enum AlarmStatus {
    ACTIVE,
    ACKED,
    CLEARED
}
