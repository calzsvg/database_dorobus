-- CELL 보상 수령·원장·지갑을 하나의 DB 함수와 트랜잭션으로 관리한다.
-- 001~005 이후 적용 가능. 운영 적용 전 기존 원장/잔액 정합성 검토 필수.
BEGIN;

-- 양수 보상만 원장과 연결한다. 0 CELL 보상에는 0원 거래를 만들지 않는다.
ALTER TABLE dorobus.reward_claims
  ADD COLUMN ledger_amount BIGINT GENERATED ALWAYS AS (NULLIF(cell_amount,0)) STORED,
  ADD CONSTRAINT reward_claims_user_operation_key UNIQUE (user_id,operation_id),
  ADD CONSTRAINT reward_claims_operation_amount_key UNIQUE (user_id,operation_id,cell_amount);

ALTER TABLE dorobus.cell_transactions
  ADD COLUMN reward_amount BIGINT GENERATED ALWAYS AS
    (CASE WHEN reason IN ('content_reward','repair_reward') THEN amount ELSE NULL END) STORED,
  ADD CONSTRAINT cell_transactions_reward_positive CHECK (reward_amount IS NULL OR reward_amount > 0),
  ADD CONSTRAINT cell_transactions_reward_operation_amount_key UNIQUE (user_id,operation_id,reward_amount);

-- 양방향 FK: 같은 사용자, operation_id, 지급액의 보상 행과 원장 행이 모두 있어야 커밋된다.
-- 지연 제약이므로 한 트랜잭션 안에서 두 행을 차례로 추가할 수 있다.
ALTER TABLE dorobus.reward_claims ADD CONSTRAINT reward_claims_ledger_fk
  FOREIGN KEY (user_id,operation_id,ledger_amount)
  REFERENCES dorobus.cell_transactions(user_id,operation_id,reward_amount)
  DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE dorobus.cell_transactions ADD CONSTRAINT cell_transactions_reward_claim_fk
  FOREIGN KEY (user_id,operation_id,reward_amount)
  REFERENCES dorobus.reward_claims(user_id,operation_id,cell_amount)
  DEFERRABLE INITIALLY DEFERRED;

-- 기존 데이터가 불일치하면 자동 보정하지 말고 마이그레이션 전체를 중단한다.
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM dorobus.wallets w
    FULL JOIN (SELECT user_id,sum(amount) AS total FROM dorobus.cell_transactions GROUP BY user_id) t USING (user_id)
    WHERE coalesce(w.balance,0) <> coalesce(t.total,0)
       OR (w.user_id IS NULL AND t.user_id IS NOT NULL)
  ) THEN RAISE EXCEPTION 'CELL wallet/ledger mismatch: reconcile existing records before applying 012'; END IF;
END $$;

-- 신뢰된 서버가 보상 자격·금액·고정 보상 키를 결정한 뒤 호출한다.
-- 호출자가 별도의 BEGIN을 열면 콘텐츠 완료 등 다른 처리와도 함께 롤백된다.
CREATE FUNCTION dorobus.grant_cell_reward(
  p_user_id UUID, p_reward_key TEXT, p_operation_id UUID, p_amount BIGINT,
  p_source_repair_run_id UUID DEFAULT NULL, p_claimed_at TIMESTAMPTZ DEFAULT now()
) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, dorobus
AS $$
DECLARE
  existing dorobus.reward_claims%ROWTYPE;
  result_balance BIGINT;
BEGIN
  IF p_user_id IS NULL OR p_operation_id IS NULL OR p_reward_key IS NULL
     OR btrim(p_reward_key) = '' OR char_length(p_reward_key) > 200
     OR p_amount IS NULL OR p_amount < 0 OR p_claimed_at IS NULL THEN
    RAISE EXCEPTION 'invalid reward parameters' USING ERRCODE = '22023';
  END IF;

  -- 같은 학생의 보상 요청을 직렬화한다. 최초 지갑이 없어도 동시 지급이 안전하다.
  PERFORM 1 FROM dorobus.users WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'reward user not found' USING ERRCODE = '23503'; END IF;

  SELECT * INTO existing FROM dorobus.reward_claims
    WHERE user_id = p_user_id AND operation_id = p_operation_id;
  IF FOUND AND existing.reward_key <> p_reward_key THEN
    RAISE EXCEPTION 'operation_id already belongs to another reward' USING ERRCODE = '23505';
  END IF;
  IF EXISTS (SELECT 1 FROM dorobus.cell_transactions t WHERE t.user_id = p_user_id
              AND t.operation_id = p_operation_id AND NOT EXISTS (
                SELECT 1 FROM dorobus.reward_claims c WHERE c.user_id=t.user_id AND c.operation_id=t.operation_id)) THEN
    RAISE EXCEPTION 'operation_id already belongs to another transaction' USING ERRCODE = '23505';
  END IF;

  SELECT * INTO existing FROM dorobus.reward_claims
    WHERE user_id = p_user_id AND reward_key = p_reward_key;
  IF FOUND THEN
    IF existing.cell_amount <> p_amount OR existing.source_repair_run_id IS DISTINCT FROM p_source_repair_run_id THEN
      RAISE EXCEPTION 'reward replay differs from original' USING ERRCODE = '22023';
    END IF;
    SELECT balance INTO result_balance FROM dorobus.wallets WHERE user_id = p_user_id;
    RETURN jsonb_build_object('paid',false,'operation_id',existing.operation_id,
                              'cell_amount',existing.cell_amount,'balance',coalesce(result_balance,0));
  END IF;

  INSERT INTO dorobus.reward_claims(user_id,reward_key,operation_id,cell_amount,source_repair_run_id,claimed_at)
    VALUES(p_user_id,p_reward_key,p_operation_id,p_amount,p_source_repair_run_id,p_claimed_at);
  IF p_amount > 0 THEN
    INSERT INTO dorobus.cell_transactions(user_id,amount,reason,operation_id,created_at)
      VALUES(p_user_id,p_amount,CASE WHEN p_source_repair_run_id IS NULL THEN 'content_reward' ELSE 'repair_reward' END,
             p_operation_id,p_claimed_at);
    INSERT INTO dorobus.wallets(user_id,balance) VALUES(p_user_id,p_amount)
      ON CONFLICT(user_id) DO UPDATE SET balance=dorobus.wallets.balance+EXCLUDED.balance
      RETURNING balance INTO result_balance;
  ELSE
    SELECT balance INTO result_balance FROM dorobus.wallets WHERE user_id = p_user_id;
  END IF;
  RETURN jsonb_build_object('paid',p_amount > 0,'operation_id',p_operation_id,
                            'cell_amount',p_amount,'balance',coalesce(result_balance,0));
END;
$$;

-- 런타임이 세 표 중 일부만 별도로 수정하지 못하게 한다.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON dorobus.reward_claims,dorobus.cell_transactions,dorobus.wallets FROM dorobus_app_runtime;
REVOKE UPDATE(balance,updated_at) ON dorobus.wallets FROM dorobus_app_runtime;
REVOKE ALL ON FUNCTION dorobus.grant_cell_reward(UUID,TEXT,UUID,BIGINT,UUID,TIMESTAMPTZ) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION dorobus.grant_cell_reward(UUID,TEXT,UUID,BIGINT,UUID,TIMESTAMPTZ) TO dorobus_app_runtime;
COMMENT ON FUNCTION dorobus.grant_cell_reward(UUID,TEXT,UUID,BIGINT,UUID,TIMESTAMPTZ) IS '서버 전용 원자적 CELL 보상 지급. 사용자별 reward_key와 operation_id 재처리 방지.';
COMMENT ON COLUMN dorobus.reward_claims.ledger_amount IS '양수 지급액만 같은 사용자·operation_id의 보상 원장 행과 연결';
COMMENT ON COLUMN dorobus.cell_transactions.reward_amount IS 'CELL 보상 거래에만 수령 행과 같은 금액으로 연결';
COMMIT;
