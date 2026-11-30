-- 013 v2. 문제해결 성장 지표 (5축 오각형), 파일럿 수정본
-- 선행: database/v3/sql 001~011 (012 CELL 보상 정합성과는 독립. 012 적용 여부와 무관하게 실행 가능)
-- 설계 문서: growth/성장지표-설계.html, 구현 가이드: growth/구현가이드.md
--
-- 구조
--   평가 사전 4개 : eval_clues, eval_causes, eval_cause_support, eval_tests  (사건 버전별, 관리자가 시드로 적재)
--   기록 보완 1개 : repair_revealed_clues  (보이드가 알려준 단서. 관찰력에서 힌트 후 언급 제외용)
--   분석 결과 3개 : utterance_labels, utterance_label_clues, run_axis_counts
--   뷰 2개        : utterance_labels_effective(검수 라벨 우선), growth_axis_scores(오각형 그래프가 읽는 값)
-- 1~5절은 원안 013의 8개 테이블 구조를 유지하고 6절에서 교차 검증·버전·기록 필드를 확장한다.
-- 013 미적용 DB 전용: 이미 v1을 적용한 DB에는 직접 다시 실행하지 않는다.
BEGIN;

-- 0. 복합 FK 대상 (같은 도전·같은 사건 버전의 기록만 연결되게)
ALTER TABLE dorobus.repair_messages
    ADD CONSTRAINT repair_messages_identity_key UNIQUE (id, run_id, content_version_id);
ALTER TABLE dorobus.repair_hint_events
    ADD CONSTRAINT repair_hint_events_identity_key UNIQUE (id, run_id, content_version_id);

-- 1. 평가 사전 -----------------------------------------------------------------

CREATE TABLE dorobus.eval_clues (
    content_version_id UUID NOT NULL,
    clue_key TEXT NOT NULL,
    eval_code TEXT NOT NULL,
    is_distractor BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT eval_clues_pkey PRIMARY KEY (content_version_id, clue_key),
    CONSTRAINT eval_clues_code_key UNIQUE (content_version_id, eval_code),
    CONSTRAINT eval_clues_clue_fkey FOREIGN KEY (content_version_id, clue_key) REFERENCES dorobus.repair_clues (content_version_id, clue_key),
    CONSTRAINT eval_clues_code_check CHECK (eval_code ~ '^[CD][0-9]+$'),
    CONSTRAINT eval_clues_distractor_check CHECK (is_distractor = (eval_code LIKE 'D%'))
);
COMMENT ON TABLE dorobus.eval_clues IS '평가 사전: 게임 단서에 붙인 평가 번호. C=일반 단서, D=헷갈리는 단서(오답 원인을 지지)';

CREATE TABLE dorobus.eval_causes (
    content_version_id UUID NOT NULL,
    cause_code TEXT NOT NULL,
    label TEXT NOT NULL,
    is_true_cause BOOLEAN NOT NULL,
    problem_key TEXT,
    wrong_hypothesis_code TEXT,
    CONSTRAINT eval_causes_pkey PRIMARY KEY (content_version_id, cause_code),
    CONSTRAINT eval_causes_case_fkey FOREIGN KEY (content_version_id) REFERENCES dorobus.repair_case_versions (content_version_id),
    CONSTRAINT eval_causes_problem_fkey FOREIGN KEY (content_version_id, problem_key) REFERENCES dorobus.repair_problems (content_version_id, problem_key),
    CONSTRAINT eval_causes_wrong_fkey FOREIGN KEY (content_version_id, wrong_hypothesis_code) REFERENCES dorobus.repair_wrong_hypotheses (content_version_id, code),
    CONSTRAINT eval_causes_problem_key UNIQUE (content_version_id, problem_key),
    CONSTRAINT eval_causes_wrong_key UNIQUE (content_version_id, wrong_hypothesis_code),
    CONSTRAINT eval_causes_code_check CHECK (cause_code ~ '^R[0-9]+$'),
    CONSTRAINT eval_causes_label_check CHECK (btrim(label) <> ''),
    -- 정답 원인은 게임의 원인 문제와 반드시 연결. 오답 원인은 게임 오답 유형과 연결하거나(권장) 사전에만 둘 수 있음
    CONSTRAINT eval_causes_kind_check CHECK (
        (is_true_cause AND problem_key IS NOT NULL AND wrong_hypothesis_code IS NULL)
        OR (NOT is_true_cause AND problem_key IS NULL))
);
COMMENT ON TABLE dorobus.eval_causes IS '평가 사전: 원인 목록(R 번호). 정답 원인은 repair_problems, 오답 원인은 repair_wrong_hypotheses와 연결';

CREATE TABLE dorobus.eval_cause_support (
    content_version_id UUID NOT NULL,
    cause_code TEXT NOT NULL,
    clue_key TEXT NOT NULL,
    CONSTRAINT eval_cause_support_pkey PRIMARY KEY (content_version_id, cause_code, clue_key),
    CONSTRAINT eval_cause_support_cause_fkey FOREIGN KEY (content_version_id, cause_code) REFERENCES dorobus.eval_causes (content_version_id, cause_code),
    CONSTRAINT eval_cause_support_clue_fkey FOREIGN KEY (content_version_id, clue_key) REFERENCES dorobus.eval_clues (content_version_id, clue_key)
);
COMMENT ON TABLE dorobus.eval_cause_support IS '평가 사전: 이 단서가 이 원인을 지지한다. 정답 여부와 무관(헷갈리는 단서로 오답을 주장해도 근거 있는 추론)';

CREATE TABLE dorobus.eval_tests (
    content_version_id UUID NOT NULL,
    test_code TEXT NOT NULL,
    label TEXT NOT NULL,
    is_controlled BOOLEAN NOT NULL,
    CONSTRAINT eval_tests_pkey PRIMARY KEY (content_version_id, test_code),
    CONSTRAINT eval_tests_case_fkey FOREIGN KEY (content_version_id) REFERENCES dorobus.repair_case_versions (content_version_id),
    CONSTRAINT eval_tests_code_check CHECK (test_code ~ '^T[0-9]+$'),
    CONSTRAINT eval_tests_label_check CHECK (btrim(label) <> '')
);
COMMENT ON TABLE dorobus.eval_tests IS '평가 사전: 아이가 말로 제안할 만한 확인 방법(T 번호)과 통제 여부(한 조건만 바꾸는가)';

-- 2. 기록 보완 -----------------------------------------------------------------

CREATE TABLE dorobus.repair_revealed_clues (
    id BIGINT GENERATED ALWAYS AS IDENTITY,
    run_id UUID NOT NULL,
    content_version_id UUID NOT NULL,
    clue_key TEXT NOT NULL,
    reveal_kind TEXT NOT NULL,
    hint_event_id UUID,
    void_message_id BIGINT,
    attempt_id UUID,
    labeled_by TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT repair_revealed_clues_pkey PRIMARY KEY (id),
    CONSTRAINT repair_revealed_clues_run_fkey FOREIGN KEY (run_id, content_version_id) REFERENCES dorobus.repair_runs (id, content_version_id),
    CONSTRAINT repair_revealed_clues_clue_fkey FOREIGN KEY (content_version_id, clue_key) REFERENCES dorobus.repair_clues (content_version_id, clue_key),
    CONSTRAINT repair_revealed_clues_hint_fkey FOREIGN KEY (hint_event_id, run_id, content_version_id) REFERENCES dorobus.repair_hint_events (id, run_id, content_version_id),
    CONSTRAINT repair_revealed_clues_message_fkey FOREIGN KEY (void_message_id, run_id, content_version_id) REFERENCES dorobus.repair_messages (id, run_id, content_version_id),
    CONSTRAINT repair_revealed_clues_attempt_fkey FOREIGN KEY (attempt_id, run_id, content_version_id) REFERENCES dorobus.learning_attempts (id, repair_run_id, content_version_id),
    CONSTRAINT repair_revealed_clues_source_check CHECK (num_nonnulls(hint_event_id, void_message_id, attempt_id) = 1),
    CONSTRAINT repair_revealed_clues_kind_check CHECK (reveal_kind IN ('unlock', 'told')),
    CONSTRAINT repair_revealed_clues_by_check CHECK (labeled_by IN ('rule', 'llm', 'reviewer'))
);
CREATE UNIQUE INDEX repair_revealed_clues_hint_uq ON dorobus.repair_revealed_clues (hint_event_id, clue_key, reveal_kind) WHERE hint_event_id IS NOT NULL;
CREATE UNIQUE INDEX repair_revealed_clues_message_uq ON dorobus.repair_revealed_clues (void_message_id, clue_key, reveal_kind) WHERE void_message_id IS NOT NULL;
CREATE UNIQUE INDEX repair_revealed_clues_attempt_uq ON dorobus.repair_revealed_clues (attempt_id, clue_key, reveal_kind) WHERE attempt_id IS NOT NULL;
CREATE INDEX repair_revealed_clues_run_idx ON dorobus.repair_revealed_clues (run_id);
COMMENT ON TABLE dorobus.repair_revealed_clues IS '보이드가 알려준 단서. unlock=조사 버튼만 열어 줌, told=단서 내용을 직접 말해 줌. 관찰력은 told 이후 언급을 제외';
COMMENT ON COLUMN dorobus.repair_revealed_clues.hint_event_id IS '힌트 기록. revealed_clue_key로 연 단서는 unlock';
COMMENT ON COLUMN dorobus.repair_revealed_clues.void_message_id IS '보이드 대화 답(speaker=void)에서 알려준 단서. 분석 코드가 speaker를 확인';
COMMENT ON COLUMN dorobus.repair_revealed_clues.attempt_id IS '가설 판정 피드백(learning_attempts.feedback_text)에서 알려준 단서. 예: 배터리는 정상이었어';

-- 3. 분석 결과 -----------------------------------------------------------------

CREATE TABLE dorobus.utterance_labels (
    id BIGINT GENERATED ALWAYS AS IDENTITY,
    run_id UUID NOT NULL,
    content_version_id UUID NOT NULL,
    message_id BIGINT,
    attempt_id UUID,
    labeled_by TEXT NOT NULL,
    describes_state BOOLEAN NOT NULL DEFAULT false,
    cause_code TEXT,
    test_code TEXT,
    test_other_change_count INTEGER,
    is_answer_request BOOLEAN NOT NULL DEFAULT false,
    model_id TEXT,
    prompt_version TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT utterance_labels_pkey PRIMARY KEY (id),
    CONSTRAINT utterance_labels_identity_key UNIQUE (id, content_version_id),
    CONSTRAINT utterance_labels_message_fkey FOREIGN KEY (message_id, run_id, content_version_id) REFERENCES dorobus.repair_messages (id, run_id, content_version_id),
    CONSTRAINT utterance_labels_attempt_fkey FOREIGN KEY (attempt_id, run_id, content_version_id) REFERENCES dorobus.learning_attempts (id, repair_run_id, content_version_id),
    CONSTRAINT utterance_labels_cause_fkey FOREIGN KEY (content_version_id, cause_code) REFERENCES dorobus.eval_causes (content_version_id, cause_code),
    CONSTRAINT utterance_labels_test_fkey FOREIGN KEY (content_version_id, test_code) REFERENCES dorobus.eval_tests (content_version_id, test_code),
    CONSTRAINT utterance_labels_source_check CHECK (num_nonnulls(message_id, attempt_id) = 1),
    CONSTRAINT utterance_labels_by_check CHECK (labeled_by IN ('auto', 'reviewer')),
    CONSTRAINT utterance_labels_auto_version_check CHECK (labeled_by <> 'auto' OR (model_id IS NOT NULL AND prompt_version IS NOT NULL)),
    CONSTRAINT utterance_labels_test_check CHECK (test_code IS NULL OR test_other_change_count IS NULL),
    CONSTRAINT utterance_labels_other_count_check CHECK (test_other_change_count IS NULL OR test_other_change_count >= 1),
    -- 원안 4.2: 원인을 함께 말하면 답 요청이 아니라 원인 주장
    CONSTRAINT utterance_labels_answer_request_check CHECK (NOT (is_answer_request AND cause_code IS NOT NULL))
);
CREATE UNIQUE INDEX utterance_labels_message_uq ON dorobus.utterance_labels (message_id, labeled_by) WHERE message_id IS NOT NULL;
CREATE UNIQUE INDEX utterance_labels_attempt_uq ON dorobus.utterance_labels (attempt_id, labeled_by) WHERE attempt_id IS NOT NULL;
CREATE INDEX utterance_labels_run_idx ON dorobus.utterance_labels (run_id);
COMMENT ON TABLE dorobus.utterance_labels IS '아이 발화(직접 입력 대화 또는 제출 답안) 한 건의 분류. auto=키워드 규칙(답 요청)+LLM(나머지), reviewer=팀원 검수. 점수는 reviewer가 있으면 reviewer를 쓴다';
COMMENT ON COLUMN dorobus.utterance_labels.test_other_change_count IS '사전에 없는 확인 제안일 때 바꾸자고 한 조건 수. 1이면 통제된 제안';

CREATE TABLE dorobus.utterance_label_clues (
    label_id BIGINT NOT NULL,
    content_version_id UUID NOT NULL,
    clue_key TEXT NOT NULL,
    CONSTRAINT utterance_label_clues_pkey PRIMARY KEY (label_id, clue_key),
    CONSTRAINT utterance_label_clues_label_fkey FOREIGN KEY (label_id, content_version_id) REFERENCES dorobus.utterance_labels (id, content_version_id) ON DELETE CASCADE,
    CONSTRAINT utterance_label_clues_clue_fkey FOREIGN KEY (content_version_id, clue_key) REFERENCES dorobus.eval_clues (content_version_id, clue_key)
);
COMMENT ON TABLE dorobus.utterance_label_clues IS '발화 한 건이 언급한 단서(여러 개 가능)';

CREATE TABLE dorobus.run_axis_counts (
    run_id UUID NOT NULL,
    axis TEXT NOT NULL,
    numerator INTEGER NOT NULL,
    denominator INTEGER NOT NULL,
    excluded_reason TEXT,
    rule_version TEXT NOT NULL,
    computed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT run_axis_counts_pkey PRIMARY KEY (run_id, axis),
    CONSTRAINT run_axis_counts_run_fkey FOREIGN KEY (run_id) REFERENCES dorobus.repair_runs (id),
    CONSTRAINT run_axis_counts_axis_check CHECK (axis IN ('observation', 'reasoning', 'experiment', 'revision', 'persistence')),
    CONSTRAINT run_axis_counts_range_check CHECK (numerator >= 0 AND numerator <= denominator),
    -- 분모가 0이면 그 사건은 이 축 계산에서 빠진다(불필요한 행동 미감점). 이유를 반드시 남긴다
    CONSTRAINT run_axis_counts_excluded_check CHECK ((denominator = 0) = (excluded_reason IS NOT NULL)),
    CONSTRAINT run_axis_counts_rule_check CHECK (btrim(rule_version) <> '')
);
COMMENT ON TABLE dorobus.run_axis_counts IS '사건(도전) 1회의 축별 분자·분모. 분기 점수는 이 값을 합산한다(사건별 비율의 평균이 아님)';

-- 4. 뷰 ------------------------------------------------------------------------

CREATE VIEW dorobus.utterance_labels_effective AS
SELECT DISTINCT ON (COALESCE(l.message_id::text, l.attempt_id::text)) l.*
FROM dorobus.utterance_labels l
ORDER BY COALESCE(l.message_id::text, l.attempt_id::text), (l.labeled_by = 'reviewer') DESC, l.id DESC;
COMMENT ON VIEW dorobus.utterance_labels_effective IS '발화별로 점수에 쓰는 라벨 한 개. 검수 라벨이 있으면 검수 라벨';

CREATE VIEW dorobus.growth_axis_scores AS
WITH runs AS (
    SELECT r.id, r.user_id,
           to_char((COALESCE(r.completed_at, r.updated_at) AT TIME ZONE 'Asia/Seoul'), 'YYYY-"Q"Q') AS quarter
    FROM dorobus.repair_runs r
), sums AS (
    SELECT runs.user_id, runs.quarter, c.axis,
           sum(c.numerator)::int AS numerator_sum,
           sum(c.denominator)::int AS denominator_sum,
           count(*) FILTER (WHERE c.denominator > 0)::int AS counted_runs
    FROM dorobus.run_axis_counts c JOIN runs ON runs.id = c.run_id
    GROUP BY runs.user_id, runs.quarter, c.axis
), rated AS (
    SELECT s.*,
           CASE s.axis WHEN 'experiment' THEN 3 WHEN 'revision' THEN 3 ELSE 5 END AS min_denominator,
           CASE WHEN s.denominator_sum > 0 THEN round(s.numerator_sum::numeric / s.denominator_sum, 4) END AS ratio
    FROM sums s
)
SELECT user_id, quarter, axis,
       CASE axis WHEN 'observation' THEN 1 WHEN 'reasoning' THEN 2 WHEN 'experiment' THEN 3 WHEN 'revision' THEN 4 ELSE 5 END AS axis_order,
       CASE axis WHEN 'observation' THEN '관찰력' WHEN 'reasoning' THEN '추론력' WHEN 'experiment' THEN '실험 설계'
                 WHEN 'revision' THEN '생각 수정' ELSE '끈기·자기 주도' END AS axis_label,
       numerator_sum, denominator_sum, counted_runs, min_denominator, ratio,
       CASE WHEN denominator_sum < min_denominator THEN NULL
            WHEN numerator_sum = 0 THEN 1
            WHEN numerator_sum * 3 < denominator_sum THEN 2
            WHEN numerator_sum * 3 < denominator_sum * 2 THEN 3
            ELSE 4 END AS score,
       CASE WHEN denominator_sum < min_denominator THEN 'insufficient' ELSE 'ok' END AS status
FROM rated;
COMMENT ON VIEW dorobus.growth_axis_scores IS '학생·분기·축별 점수(1~4). 분모가 최소치 미만이면 score NULL, status=insufficient(그래프 점선)';

-- 5. 권한 ----------------------------------------------------------------------
-- 사전은 관리자 계정이 시드로 넣고 런타임은 읽기만 한다. 분석 결과는 재계산을 위해 지우고 다시 쓸 수 있다.
GRANT SELECT ON dorobus.eval_clues, dorobus.eval_causes, dorobus.eval_cause_support, dorobus.eval_tests TO dorobus_app_runtime;
GRANT SELECT, INSERT, DELETE ON dorobus.repair_revealed_clues, dorobus.utterance_labels, dorobus.utterance_label_clues TO dorobus_app_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON dorobus.run_axis_counts TO dorobus_app_runtime;
GRANT SELECT ON dorobus.utterance_labels_effective, dorobus.growth_axis_scores TO dorobus_app_runtime;

-- 6. v2 보완 (신규 테이블은 위 8개 그대로, 013 미적용 DB용)
ALTER TABLE dorobus.repair_runs
 ADD COLUMN age_at_run INTEGER CHECK(age_at_run >= 0),
 ADD COLUMN persona_code TEXT CHECK(persona_code IN ('P1','P2','P3','P4','P5')),
 ADD COLUMN growth_event_counter BIGINT NOT NULL DEFAULT 0 CHECK(growth_event_counter >= 0),
 ADD COLUMN analysis_status TEXT NOT NULL DEFAULT 'pending' CHECK(analysis_status IN ('pending','processing','ready','failed')),
 ADD COLUMN active_analysis_id UUID,
 ADD COLUMN analysis_manifest JSONB NOT NULL DEFAULT '{}'::jsonb CHECK(jsonb_typeof(analysis_manifest)='object'),
 ADD COLUMN llm_usage JSONB NOT NULL DEFAULT '{}'::jsonb CHECK(jsonb_typeof(llm_usage)='object'),
 ADD CONSTRAINT growth_ready_check CHECK(analysis_status <> 'ready' OR (active_analysis_id IS NOT NULL AND phase='completed'));
CREATE FUNCTION dorobus.snapshot_growth_age() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 SELECT dorobus.age_on(u.birth_date,(NEW.started_at AT TIME ZONE 'Asia/Seoul')::date) INTO NEW.age_at_run FROM dorobus.users u WHERE u.id=NEW.user_id;
 RETURN NEW;
END $$;
CREATE TRIGGER growth_snapshot_age BEFORE INSERT ON dorobus.repair_runs FOR EACH ROW EXECUTE FUNCTION dorobus.snapshot_growth_age();

-- 서버는 입력 시점에 reserve_growth_event를 호출해 순서를 예약한다. 결과 저장 시에는 별도 순서를 발급한다.
CREATE FUNCTION dorobus.reserve_growth_event(p_run UUID) RETURNS BIGINT LANGUAGE plpgsql AS $$
DECLARE n BIGINT;
BEGIN
 UPDATE dorobus.repair_runs SET growth_event_counter=growth_event_counter+1 WHERE id=p_run RETURNING growth_event_counter INTO n;
 IF n IS NULL THEN RAISE EXCEPTION 'growth run not found'; END IF;
 RETURN n;
END $$;
ALTER TABLE dorobus.repair_messages ADD COLUMN event_order BIGINT CHECK(event_order>0);
ALTER TABLE dorobus.repair_clue_discoveries ADD COLUMN event_order BIGINT CHECK(event_order>0);
ALTER TABLE dorobus.repair_hint_events ADD COLUMN event_order BIGINT CHECK(event_order>0);
ALTER TABLE dorobus.learning_attempts ADD COLUMN event_order BIGINT CHECK(event_order>0),
 ADD COLUMN input_event_order BIGINT CHECK(input_event_order>0), ADD COLUMN input_at TIMESTAMPTZ,
 ADD CONSTRAINT growth_attempt_order_check CHECK(input_event_order IS NULL OR (event_order IS NOT NULL AND input_event_order<event_order AND input_at IS NOT NULL));
ALTER TABLE dorobus.repair_trials ADD COLUMN event_order BIGINT CHECK(event_order>0),
 ADD COLUMN trial_kind TEXT NOT NULL DEFAULT 'unknown' CHECK(trial_kind IN ('verification','repair','unknown')),
 ADD COLUMN proposal_message_id BIGINT, ADD COLUMN proposal_attempt_id UUID,
 ADD COLUMN baseline_trial_id UUID, ADD COLUMN verification_trial_id UUID,
 ADD CONSTRAINT growth_trial_identity UNIQUE(id,run_id,content_version_id),
 ADD CONSTRAINT growth_trial_message_fk FOREIGN KEY(proposal_message_id,run_id,content_version_id) REFERENCES dorobus.repair_messages(id,run_id,content_version_id),
 ADD CONSTRAINT growth_trial_attempt_fk FOREIGN KEY(proposal_attempt_id,run_id,content_version_id) REFERENCES dorobus.learning_attempts(id,repair_run_id,content_version_id),
 ADD CONSTRAINT growth_trial_baseline_fk FOREIGN KEY(baseline_trial_id,run_id,content_version_id) REFERENCES dorobus.repair_trials(id,run_id,content_version_id),
 ADD CONSTRAINT growth_trial_verification_fk FOREIGN KEY(verification_trial_id,run_id,content_version_id) REFERENCES dorobus.repair_trials(id,run_id,content_version_id),
 ADD CONSTRAINT growth_trial_one_proposal CHECK(num_nonnulls(proposal_message_id,proposal_attempt_id)<=1),
 ADD CONSTRAINT growth_trial_no_self CHECK(id IS DISTINCT FROM baseline_trial_id AND id IS DISTINCT FROM verification_trial_id);

CREATE FUNCTION dorobus.assign_growth_event() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE rid UUID;
BEGIN
 IF TG_TABLE_NAME='learning_attempts' THEN rid=NEW.repair_run_id; ELSE rid=NEW.run_id; END IF;
 IF rid IS NOT NULL THEN NEW.event_order=dorobus.reserve_growth_event(rid); END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER growth_message_order BEFORE INSERT ON dorobus.repair_messages FOR EACH ROW EXECUTE FUNCTION dorobus.assign_growth_event();
CREATE TRIGGER growth_attempt_order BEFORE INSERT ON dorobus.learning_attempts FOR EACH ROW EXECUTE FUNCTION dorobus.assign_growth_event();
CREATE TRIGGER growth_hint_order BEFORE INSERT ON dorobus.repair_hint_events FOR EACH ROW EXECUTE FUNCTION dorobus.assign_growth_event();
CREATE TRIGGER growth_discovery_order BEFORE INSERT ON dorobus.repair_clue_discoveries FOR EACH ROW EXECUTE FUNCTION dorobus.assign_growth_event();
CREATE TRIGGER growth_trial_order BEFORE INSERT ON dorobus.repair_trials FOR EACH ROW EXECUTE FUNCTION dorobus.assign_growth_event();

-- 사전의 통제 제안이 실제 게임에서 실행 가능한지와 대상 변수를 명시한다.
ALTER TABLE dorobus.eval_tests ADD COLUMN game_test_key TEXT,
 ADD COLUMN changed_controls TEXT[] NOT NULL DEFAULT ARRAY[]::text[],
 ADD CONSTRAINT growth_eval_test_game_fk FOREIGN KEY(content_version_id,game_test_key) REFERENCES dorobus.repair_tests(content_version_id,test_key);
ALTER TABLE dorobus.eval_clues ADD COLUMN semantic_criterion TEXT,
 ADD COLUMN positive_examples TEXT[] NOT NULL DEFAULT ARRAY[]::text[], ADD COLUMN negative_examples TEXT[] NOT NULL DEFAULT ARRAY[]::text[];
ALTER TABLE dorobus.eval_causes ADD COLUMN semantic_criterion TEXT,
 ADD COLUMN positive_examples TEXT[] NOT NULL DEFAULT ARRAY[]::text[], ADD COLUMN negative_examples TEXT[] NOT NULL DEFAULT ARRAY[]::text[],
 ADD COLUMN refuting_clues TEXT[] NOT NULL DEFAULT ARRAY[]::text[];

-- 버전별 분류 이력 및 복수 검수. 일반 검수자와 합의 라벨을 분리한다.
DROP VIEW dorobus.utterance_labels_effective;
DROP INDEX dorobus.utterance_labels_message_uq;
DROP INDEX dorobus.utterance_labels_attempt_uq;
ALTER TABLE dorobus.utterance_labels ADD COLUMN analysis_id UUID NOT NULL,
 ADD COLUMN reviewer_key TEXT NOT NULL DEFAULT 'auto',
 ADD COLUMN classification_status TEXT NOT NULL DEFAULT 'classified' CHECK(classification_status IN ('classified','uncertain')),
 ADD COLUMN cause_stance TEXT NOT NULL DEFAULT 'asserted' CHECK(cause_stance IN ('asserted','denied','question','none')),
 ADD COLUMN intent TEXT NOT NULL DEFAULT 'other' CHECK(intent IN ('answer_request','hint_request','information_request','self_check','other')),
 ADD COLUMN evidence_text TEXT,
 ADD CONSTRAINT growth_label_reviewer_check CHECK((labeled_by='auto')=(reviewer_key='auto'));
CREATE UNIQUE INDEX utterance_labels_message_uq ON dorobus.utterance_labels(message_id,analysis_id,reviewer_key) WHERE message_id IS NOT NULL;
CREATE UNIQUE INDEX utterance_labels_attempt_uq ON dorobus.utterance_labels(attempt_id,analysis_id,reviewer_key) WHERE attempt_id IS NOT NULL;
ALTER TABLE dorobus.utterance_label_clues ADD COLUMN is_explicit_evidence BOOLEAN NOT NULL DEFAULT false;
CREATE VIEW dorobus.utterance_labels_effective AS
 SELECT DISTINCT ON (analysis_id,COALESCE(message_id::text,attempt_id::text)) l.*
 FROM dorobus.utterance_labels l WHERE reviewer_key IN ('auto','consensus')
 ORDER BY analysis_id,COALESCE(message_id::text,attempt_id::text),(reviewer_key='consensus') DESC,id DESC;
ALTER TABLE dorobus.repair_revealed_clues ADD COLUMN analysis_id UUID NOT NULL;
DROP INDEX dorobus.repair_revealed_clues_hint_uq;
DROP INDEX dorobus.repair_revealed_clues_message_uq;
DROP INDEX dorobus.repair_revealed_clues_attempt_uq;
CREATE UNIQUE INDEX repair_revealed_clues_hint_uq ON dorobus.repair_revealed_clues(analysis_id,hint_event_id,clue_key,reveal_kind) WHERE hint_event_id IS NOT NULL;
CREATE UNIQUE INDEX repair_revealed_clues_message_uq ON dorobus.repair_revealed_clues(analysis_id,void_message_id,clue_key,reveal_kind) WHERE void_message_id IS NOT NULL;
CREATE UNIQUE INDEX repair_revealed_clues_attempt_uq ON dorobus.repair_revealed_clues(analysis_id,attempt_id,clue_key,reveal_kind) WHERE attempt_id IS NOT NULL;

DROP VIEW dorobus.growth_axis_scores;
ALTER TABLE dorobus.run_axis_counts DROP CONSTRAINT run_axis_counts_pkey,
 ADD COLUMN analysis_id UUID NOT NULL, ADD COLUMN rubric_version TEXT NOT NULL DEFAULT 'growth-rubric-v2',
 ADD COLUMN excluded_count INTEGER NOT NULL DEFAULT 0 CHECK(excluded_count>=0),
 ADD COLUMN evidence JSONB NOT NULL DEFAULT '[]'::jsonb CHECK(jsonb_typeof(evidence)='array'),
 ADD PRIMARY KEY(run_id,analysis_id,axis);
CREATE VIEW dorobus.growth_axis_scores AS
 WITH sums AS (
 SELECT r.user_id,to_char(r.completed_at AT TIME ZONE 'Asia/Seoul','YYYY-"Q"Q') AS quarter,c.axis,c.rule_version,c.rubric_version,
 sum(c.numerator)::bigint AS numerator_sum,sum(c.denominator)::bigint AS denominator_sum,sum(c.excluded_count)::bigint AS excluded_count,
 sum((SELECT count(*) FROM jsonb_array_elements(c.evidence) e WHERE e->>'excluded' IN ('classification_uncertain','unmapped_cause','proposal_uncertain','unclassified_trial','baseline_missing_or_different_test','old_cause_or_feedback_unknown','next_claim_uncertain')))::bigint AS unresolved_count,
 count(*) FILTER(WHERE c.denominator>0)::int AS counted_runs,min(r.age_at_run) AS min_age,max(r.age_at_run) AS max_age
 FROM dorobus.run_axis_counts c JOIN dorobus.repair_runs r ON r.id=c.run_id AND r.active_analysis_id=c.analysis_id
 WHERE r.phase='completed' AND r.analysis_status='ready'
 GROUP BY r.user_id,quarter,c.axis,c.rule_version,c.rubric_version), rated AS (
 SELECT *,CASE WHEN axis IN ('experiment','revision') THEN 3 ELSE 5 END AS min_denominator,
 CASE WHEN denominator_sum>0 THEN round(numerator_sum::numeric/denominator_sum,4) END AS ratio FROM sums)
 SELECT *,CASE axis WHEN 'observation' THEN 1 WHEN 'reasoning' THEN 2 WHEN 'experiment' THEN 3 WHEN 'revision' THEN 4 ELSE 5 END AS axis_order,
 CASE axis WHEN 'observation' THEN '관찰력' WHEN 'reasoning' THEN '추론력' WHEN 'experiment' THEN '실험 설계' WHEN 'revision' THEN '생각 수정' ELSE '끈기·자기 주도' END AS axis_label,
 CASE WHEN unresolved_count>0 OR denominator_sum<min_denominator THEN NULL WHEN numerator_sum=0 THEN 1 WHEN numerator_sum*3<denominator_sum THEN 2 WHEN numerator_sum*3<denominator_sum*2 THEN 3 ELSE 4 END AS score,
 CASE WHEN unresolved_count>0 THEN 'review_required' WHEN denominator_sum<min_denominator THEN 'insufficient' ELSE 'ok' END AS status FROM rated;

-- 8개 제한을 지켜 실험용 호출 기록은 repair_runs의 JSONB에 저장한다. 요청 키 재시도는 중복 집계하지 않는다.
CREATE FUNCTION dorobus.record_growth_llm_call(p_run UUID,p_call UUID,p_usage JSONB) RETURNS BOOLEAN LANGUAGE plpgsql AS $$
BEGIN
 IF jsonb_typeof(p_usage) IS DISTINCT FROM 'object' OR NOT(p_usage ?& ARRAY['provider','model','call_type','input_tokens','output_tokens','latency_ms','status']) THEN RAISE EXCEPTION 'invalid usage metadata'; END IF;
 IF p_usage->>'status' NOT IN ('ok','error') OR p_usage->>'call_type' NOT IN ('chat','judge','classification') OR COALESCE(p_usage->>'provider','')='' OR COALESCE(p_usage->>'model','')='' THEN RAISE EXCEPTION 'invalid usage type'; END IF;
 IF COALESCE(p_usage->>'latency_ms','') !~ '^[0-9]+$' THEN RAISE EXCEPTION 'invalid latency'; END IF;
 IF p_usage->>'status'='ok' AND (COALESCE(p_usage->>'input_tokens','') !~ '^[0-9]+$' OR COALESCE(p_usage->>'output_tokens','') !~ '^[0-9]+$') THEN RAISE EXCEPTION 'invalid token counts'; END IF;
 IF p_usage->>'cached_tokens' IS NOT NULL AND ((p_usage->>'cached_tokens') !~ '^[0-9]+$' OR (p_usage->>'cached_tokens')::numeric>COALESCE((p_usage->>'input_tokens')::numeric,0)) THEN RAISE EXCEPTION 'invalid cached tokens'; END IF;
 IF p_usage->>'cost_usd' IS NOT NULL AND ((p_usage->>'cost_usd')::numeric<0 OR COALESCE(p_usage->>'pricing_version','')='') THEN RAISE EXCEPTION 'invalid cost or missing pricing version'; END IF;
 UPDATE dorobus.repair_runs SET llm_usage=llm_usage||jsonb_build_object(p_call::text,p_usage)
 WHERE id=p_run AND NOT(llm_usage ? p_call::text);
 RETURN FOUND;
END $$;
CREATE FUNCTION dorobus.validate_growth_publish() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE axes INT; versions INT;
BEGIN
 IF NEW.analysis_status='ready' THEN
 SELECT count(*),count(DISTINCT (rule_version,rubric_version)) INTO axes,versions FROM dorobus.run_axis_counts WHERE run_id=NEW.id AND analysis_id=NEW.active_analysis_id;
 IF axes<>5 OR versions<>1 THEN RAISE EXCEPTION 'growth analysis must contain five axes of one version'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER growth_publish_guard BEFORE UPDATE OF analysis_status,active_analysis_id ON dorobus.repair_runs FOR EACH ROW EXECUTE FUNCTION dorobus.validate_growth_publish();
GRANT UPDATE(growth_event_counter,persona_code,analysis_status,active_analysis_id,analysis_manifest,llm_usage) ON dorobus.repair_runs TO dorobus_app_runtime;
REVOKE DELETE ON dorobus.utterance_labels,dorobus.utterance_label_clues,dorobus.repair_revealed_clues,dorobus.run_axis_counts FROM dorobus_app_runtime;
REVOKE UPDATE ON dorobus.run_axis_counts FROM dorobus_app_runtime;
GRANT SELECT ON dorobus.utterance_labels_effective,dorobus.growth_axis_scores TO dorobus_app_runtime;
GRANT EXECUTE ON FUNCTION dorobus.reserve_growth_event(UUID),dorobus.record_growth_llm_call(UUID,UUID,JSONB) TO dorobus_app_runtime;
COMMIT;
