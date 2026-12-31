package com.robofleet.sim.engine;

/** 알람 심각도. 이름 순서(CRITICAL &lt; MAJOR &lt; MINOR)가 심각한 순서와 같아 이름으로 정렬해도 됩니다. */
public enum AlarmSeverity {
    CRITICAL,
    MAJOR,
    MINOR
}
