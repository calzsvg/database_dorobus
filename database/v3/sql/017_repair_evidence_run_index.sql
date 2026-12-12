-- 017. 선택 근거 조회 인덱스: 이미 만들어진 DB(미니PC)에 002의 repair_attempt_evidence_run_idx를 더한다.
-- 성장 지표 계산(growth-score.mjs)은 repair_attempt_evidence를 WHERE run_id = $1로 읽는데,
-- 기본키 (attempt_id, clue_key)는 attempt_id로 시작해 이 조회에 쓰이지 않아 테이블 전체를 훑는다.
-- 새로 만드는 DB는 002에서 이미 생기므로 IF NOT EXISTS로 건너뛴다.
CREATE INDEX IF NOT EXISTS repair_attempt_evidence_run_idx ON dorobus.repair_attempt_evidence(run_id);
