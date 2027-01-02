package com.robofleet.api.sim;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * 시뮬레이터 설정 ({@code robofleet.sim.*}). 설계서 6-6 기본값: 보유 1,000대 · 동시 운행 상한 100.
 *
 * @param seed 난수 시드. 같은 시드면 같은 움직임 (녹화 · 버그 재현)
 * @param robotCount 보유 로봇 수
 * @param maxActive 동시 운행 상한
 * @param pauseWhenIdle 접속자가 0명이면 틱을 멈춤 (설계서 9-2, 무료 서버 CPU 절약)
 * @param stressMode 부하 측정 모드: 통행 규칙 · 운행 상한을 끄고 모든 로봇을 움직임 (설계서 9-2 · 11-1, 렌더링 측정용). 공개 데모 서버에서는
 *     무시합니다
 * @param autoResolveDeadlock 자동 데드락 해소 (설계서 9-3). 끄면 데드락이 저절로 풀리지 않아 운영자가 복귀(RETURN_HOME) 등 명령으로
 *     풉니다 — "알람 → 확인 → 조치" 시연용
 */
@ConfigurationProperties("robofleet.sim")
public record SimProperties(
        @DefaultValue("1") long seed,
        @DefaultValue("1000") int robotCount,
        @DefaultValue("100") int maxActive,
        @DefaultValue("true") boolean pauseWhenIdle,
        @DefaultValue("false") boolean stressMode,
        @DefaultValue("true") boolean autoResolveDeadlock) {}
