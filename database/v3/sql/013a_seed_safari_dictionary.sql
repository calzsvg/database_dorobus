-- 013a. 파일럿 사건(사파리 '언덕에서 멈추는 투어 차량') 평가 사전 초안
-- 선행: 013_growth_metrics.sql, examples/001_content.sql(사건 9개 시드)
-- 상태: 초안. 팀 검토 후 확정한다(특히 지지 관계). 단서 키·원인 키는 실제 게임 시드에서 가져왔다.
BEGIN;

-- 사파리 사건 버전 (examples/001_content.sql의 repair:safari v1)
-- b880aae0-c8e6-55cc-8ac2-b04cd94173c3

-- 단서: 게임의 9개 단서 전부에 평가 번호를 붙인다. 관찰력은 "실제 단서를 짚었는가"를 보므로
--       원인을 지지하지 않는 단서(정상 확인)도 단서로 인정한다.
INSERT INTO dorobus.eval_clues (content_version_id, clue_key, eval_code, is_distractor) VALUES
 ('b880aae0-c8e6-55cc-8ac2-b04cd94173c3', 'guide',   'C1', false), -- 다른 차는 괜찮은데 3호차만 그래
 ('b880aae0-c8e6-55cc-8ac2-b04cd94173c3', 'cargo',   'C2', false), -- 축제 특식 먹이를 3호차에 실었어
 ('b880aae0-c8e6-55cc-8ac2-b04cd94173c3', 'weight',  'C3', false), -- 3호차 짐칸 210kg, 기준 초과
 ('b880aae0-c8e6-55cc-8ac2-b04cd94173c3', 'rear',    'C4', false), -- 3호차 차체 뒤쪽이 낮게 내려앉음
 ('b880aae0-c8e6-55cc-8ac2-b04cd94173c3', 'run',     'C5', false), -- 평지는 잘 달리고 오르막에서만 멈춤, 바퀴는 헛돌지 않음
 ('b880aae0-c8e6-55cc-8ac2-b04cd94173c3', 'guide2',  'C6', false), -- 사육사가 3호차에 뭘 실었다던데
 ('b880aae0-c8e6-55cc-8ac2-b04cd94173c3', 'battery', 'C7', false), -- 배터리 정상
 ('b880aae0-c8e6-55cc-8ac2-b04cd94173c3', 'tire',    'C8', false), -- 바퀴 공기압 정상
 ('b880aae0-c8e6-55cc-8ac2-b04cd94173c3', 'log',     'C9', false); -- 3호차 승객이 오히려 적음

-- 원인: 정답 1개(게임 problem_key=overload) + 오답 3개(게임 오답 유형과 연결)
INSERT INTO dorobus.eval_causes (content_version_id, cause_code, label, is_true_cause, problem_key, wrong_hypothesis_code) VALUES
 ('b880aae0-c8e6-55cc-8ac2-b04cd94173c3', 'R1', '먹이 상자 때문에 무게 초과', true,  'overload', NULL),
 ('b880aae0-c8e6-55cc-8ac2-b04cd94173c3', 'R2', '배터리 문제',               false, NULL, 'battery'),
 ('b880aae0-c8e6-55cc-8ac2-b04cd94173c3', 'R3', '승객이 많아서',             false, NULL, 'passengers'),
 ('b880aae0-c8e6-55cc-8ac2-b04cd94173c3', 'R4', '바퀴 문제(미끄러짐·공기압)', false, NULL, 'wheel');

-- 지지 관계: 정답 여부와 별개. 오답 원인도 그럴듯한 근거가 있으면 연결한다(근거 있는 오답 = 근거 있는 추론).
INSERT INTO dorobus.eval_cause_support (content_version_id, cause_code, clue_key) VALUES
 ('b880aae0-c8e6-55cc-8ac2-b04cd94173c3', 'R1', 'cargo'),
 ('b880aae0-c8e6-55cc-8ac2-b04cd94173c3', 'R1', 'weight'),
 ('b880aae0-c8e6-55cc-8ac2-b04cd94173c3', 'R1', 'rear'),
 ('b880aae0-c8e6-55cc-8ac2-b04cd94173c3', 'R1', 'run'),
 ('b880aae0-c8e6-55cc-8ac2-b04cd94173c3', 'R1', 'guide'),
 ('b880aae0-c8e6-55cc-8ac2-b04cd94173c3', 'R1', 'guide2'),
 ('b880aae0-c8e6-55cc-8ac2-b04cd94173c3', 'R3', 'guide'), -- 3호차만 문제 → 3호차에 사람이 많았나?
 ('b880aae0-c8e6-55cc-8ac2-b04cd94173c3', 'R3', 'rear');  -- 차체가 내려앉음 → 사람이 많이 탔나?
-- R2(배터리), R4(바퀴)를 지지하는 단서는 이 사건에 없다. 이 원인들은 근거 없는 주장으로만 나온다.

-- 확인 방법: 아이가 말로 제안할 만한 것
INSERT INTO dorobus.eval_tests (content_version_id, test_code, label, is_controlled) VALUES
 ('b880aae0-c8e6-55cc-8ac2-b04cd94173c3', 'T1', '먹이 상자만 내리고(옮기고) 같은 언덕을 다시 달려 본다', true),
 ('b880aae0-c8e6-55cc-8ac2-b04cd94173c3', 'T2', '먹이 상자를 내리면서 바퀴·배터리 등 다른 것도 같이 바꿔 달려 본다', false),
 ('b880aae0-c8e6-55cc-8ac2-b04cd94173c3', 'T3', '먹이 상자만 다른 차에 옮겨 싣고 그 차가 느려지는지 본다', true);

-- v2: 의미 정의, 경계 반례, 실제 시험 매핑. 이 사전은 파일럿 초기안이다.
UPDATE dorobus.eval_clues e SET semantic_criterion=c.fact_text FROM dorobus.repair_clues c
 WHERE e.content_version_id=c.content_version_id AND e.clue_key=c.clue_key AND e.content_version_id='b880aae0-c8e6-55cc-8ac2-b04cd94173c3';
UPDATE dorobus.eval_clues SET positive_examples=ARRAY['먹이 상자가 실려 있어','짐이 가득해'],negative_examples=ARRAY['먹이를 실어야 할까?','상자가 없네'] WHERE content_version_id='b880aae0-c8e6-55cc-8ac2-b04cd94173c3' AND clue_key='cargo';
UPDATE dorobus.eval_clues SET positive_examples=ARRAY['배터리는 멀쩡해','충전에는 문제가 없어'],negative_examples=ARRAY['배터리 고장','배터리 상태가 어때?'] WHERE content_version_id='b880aae0-c8e6-55cc-8ac2-b04cd94173c3' AND clue_key='battery';
UPDATE dorobus.eval_causes SET semantic_criterion=label WHERE content_version_id='b880aae0-c8e6-55cc-8ac2-b04cd94173c3';
UPDATE dorobus.eval_causes SET positive_examples=ARRAY['짐이 많아서 무거워졌어','먹이 때문에 언덕을 못 올라'],negative_examples=ARRAY['짐이 많네','짐 때문은 아니야'] WHERE content_version_id='b880aae0-c8e6-55cc-8ac2-b04cd94173c3' AND cause_code='R1';
UPDATE dorobus.eval_causes SET refuting_clues=ARRAY['battery'],negative_examples=ARRAY['배터리는 정상이야'] WHERE content_version_id='b880aae0-c8e6-55cc-8ac2-b04cd94173c3' AND cause_code='R2';
UPDATE dorobus.eval_causes SET refuting_clues=ARRAY['log'] WHERE content_version_id='b880aae0-c8e6-55cc-8ac2-b04cd94173c3' AND cause_code='R3';
UPDATE dorobus.eval_causes SET refuting_clues=ARRAY['run','tire'] WHERE content_version_id='b880aae0-c8e6-55cc-8ac2-b04cd94173c3' AND cause_code='R4';
-- C1('3호차만 문제')은 어느 고장에도 성립하므로 독립 지지로 인정하지 않는다.
DELETE FROM dorobus.eval_cause_support WHERE content_version_id='b880aae0-c8e6-55cc-8ac2-b04cd94173c3' AND clue_key='guide';
UPDATE dorobus.eval_tests SET game_test_key='truck_run',changed_controls=ARRAY['cargo'] WHERE content_version_id='b880aae0-c8e6-55cc-8ac2-b04cd94173c3' AND test_code='T1';
-- T3은 다른 차량 조작이 현 게임에서 불가능해 실행 평가에서는 제외한다.
COMMIT;
