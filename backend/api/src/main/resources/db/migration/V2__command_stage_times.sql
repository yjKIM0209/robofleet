-- 명령 단계 시각 (설계서 6-4): 요청 → 전송(sent_at) → 로봇 수신 확인(acked_at) → 완료(completed_at).
-- 응답의 latencyMs(요청 → 수신 확인)를 계산하고, 명령 기록 화면에서 단계별 시각을 보여 주려고 둡니다.
ALTER TABLE robot_commands
    ADD COLUMN sent_at  TIMESTAMPTZ,
    ADD COLUMN acked_at TIMESTAMPTZ;

-- 로봇 상세의 "처리 중인 명령"과 서버 재시작 정리는 끝나지 않은 명령만 찾습니다.
CREATE INDEX idx_commands_open ON robot_commands (robot_id, requested_at DESC)
    WHERE status IN ('REQUESTED', 'SENT', 'ACKED');
