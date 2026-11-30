-- 014. 성장 지표 보완 (013 growth v2 위에)
-- 1) 연속 점수 score_value: 등급(score, 1~4 정수)은 "이런 성향이 보이는 아이" 설명에만 쓰고, 그래프와 변화 추적은 소수점 둘째 자리 값으로 본다.
--    비율 r(분자/분모)을 등급 구간과 어긋나지 않게 이어 붙였다. 반올림하면 등급과 같다.
--      r = 0          → 1.00              (등급 1)
--      0 < r < 1/3    → 1.5 + 3r  (1.50~2.49, 등급 2)
--      1/3 ≤ r < 2/3  → 1.5 + 3r  (2.50~3.49, 등급 3)
--      2/3 ≤ r ≤ 1    → 3.5 + 1.5(r - 2/3)  (3.50~4.00, 등급 4)
--    등급과 같은 조건(검수 필요, 자료 부족)에서는 NULL. 구간 경계(threshold)는 013과 같이 파일럿 임시값이다.
-- 2) 013 적용 전에 시작한 도전의 나이(age_at_run)를 시작일 기준 만 나이로 채운다.
BEGIN;

CREATE OR REPLACE VIEW dorobus.growth_axis_scores AS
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
 CASE WHEN unresolved_count>0 THEN 'review_required' WHEN denominator_sum<min_denominator THEN 'insufficient' ELSE 'ok' END AS status,
 CASE WHEN unresolved_count>0 OR denominator_sum<min_denominator THEN NULL
      WHEN numerator_sum=0 THEN 1.00
      WHEN numerator_sum*3<denominator_sum*2 THEN round(1.5+3*numerator_sum::numeric/denominator_sum,2)
      ELSE round(3.5+1.5*(numerator_sum::numeric/denominator_sum-2.0/3),2) END AS score_value
 FROM rated;
COMMENT ON VIEW dorobus.growth_axis_scores IS '학생·분기·축별 성장 지표. score=등급(1~4, 성향 설명용), score_value=연속 점수(1.00~4.00, 반올림하면 등급). 검수 필요/자료 부족이면 둘 다 NULL';
COMMENT ON COLUMN dorobus.growth_axis_scores.score_value IS '연속 점수 1.00~4.00. 비율을 등급 구간에 맞춰 이은 값(014 머리말 참고)';

UPDATE dorobus.repair_runs r SET age_at_run = dorobus.age_on(u.birth_date, (r.started_at AT TIME ZONE 'Asia/Seoul')::date)
FROM dorobus.users u WHERE u.id = r.user_id AND r.age_at_run IS NULL AND u.birth_date IS NOT NULL;

COMMIT;
