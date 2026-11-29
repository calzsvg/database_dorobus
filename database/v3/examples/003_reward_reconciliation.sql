-- 조회 전용: 운영 DB에 적용하기 전/후에 실행할 수 있다.
-- 각 SELECT 결과가 0행이면 해당 정합성 검사를 통과한다.

-- 1) 양수 보상 수령과 동일 operation_id·사용자·금액의 보상 거래가 없는 행
SELECT c.user_id,c.reward_key,c.operation_id,c.cell_amount,t.amount AS ledger_amount,t.reason
FROM dorobus.reward_claims c
LEFT JOIN dorobus.cell_transactions t USING(user_id,operation_id)
WHERE c.cell_amount > 0 AND
  (t.id IS NULL OR t.amount <> c.cell_amount OR t.reason NOT IN ('content_reward','repair_reward'));

-- 2) 수령 기록이 없는 보상 거래 (또는 불일치하는 지급액)
SELECT t.user_id,t.operation_id,t.amount,c.cell_amount
FROM dorobus.cell_transactions t
LEFT JOIN dorobus.reward_claims c USING(user_id,operation_id)
WHERE t.reason IN ('content_reward','repair_reward') AND
  (c.id IS NULL OR c.cell_amount <> t.amount OR t.amount <= 0);

-- 3) 사용자별 operation_id 중복 수령
SELECT user_id,operation_id,count(*) AS claim_count
FROM dorobus.reward_claims GROUP BY user_id,operation_id HAVING count(*) > 1;

-- 4) 지갑 잔액과 모든 CELL 거래(구매·보상 등)의 합계 불일치
SELECT coalesce(w.user_id,t.user_id) AS user_id,w.balance,t.total AS ledger_total
FROM dorobus.wallets w
FULL JOIN (SELECT user_id,sum(amount) AS total FROM dorobus.cell_transactions GROUP BY user_id) t USING(user_id)
WHERE coalesce(w.balance,0) <> coalesce(t.total,0) OR (w.user_id IS NULL AND t.user_id IS NOT NULL);
