import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';

export async function verifyRewardIntegrity({db,pool,check}) {
  const uid=randomUUID(), operation=randomUUID();
  const q=async(s,p=[]) => (await db.query(s,p)).rows;
  await q("INSERT INTO dorobus.users(id,login_id,display_name,role,auth_subject,birth_date) VALUES($1,$2::text,'CELL 검증','student',$2::text,DATE '2014-05-01')",[uid,'reward-'+uid]);
  async function inRuntime(fn,{rollback=false}={}) {
    const c=await pool.connect();
    try {
      await c.query('BEGIN');
      const result=await fn(c);
      await c.query(rollback?'ROLLBACK':'COMMIT');
      return result;
    } catch(e) { await c.query('ROLLBACK'); throw e; }
    finally { c.release(); }
  }
  const grant=(c,key,op,amount) => c.query('SELECT dorobus.grant_cell_reward($1,$2,$3,$4) AS reward',[uid,key,op,amount]).then(r=>r.rows[0].reward);
  const pay=(key,op,amount) => inRuntime(c=>grant(c,key,op,amount));
  async function snapshot() {
    const [r]=await q(`SELECT
      (SELECT count(*) FROM dorobus.reward_claims WHERE user_id=$1) AS claims,
      (SELECT count(*) FROM dorobus.cell_transactions WHERE user_id=$1) AS ledger,
      (SELECT coalesce(sum(amount),0) FROM dorobus.cell_transactions WHERE user_id=$1) AS total,
      (SELECT balance FROM dorobus.wallets WHERE user_id=$1) AS balance`,[uid]);
    return Object.fromEntries(Object.entries(r).map(([k,v])=>[k,v===null?null:Number(v)]));
  }
  const expected=(claims,ledger,balance)=>({claims,ledger,total:balance,balance});
  await check('012: CELL 보상 3개 표 원자적 지급 및 같은 operation_id',async()=>{
    const r=await pay('test:first',operation,50);
    assert.equal(r.paid,true); assert.equal(r.operation_id,operation); assert.equal(Number(r.balance),50);
    assert.deepEqual(await snapshot(),expected(1,1,50));
    const [row]=await q(`SELECT c.operation_id, c.cell_amount, t.amount FROM dorobus.reward_claims c
      JOIN dorobus.cell_transactions t USING(user_id,operation_id) WHERE c.user_id=$1`,[uid]);
    assert.equal(row.operation_id,operation); assert.equal(Number(row.cell_amount),Number(row.amount));
  });
  await check('012: 동일 요청 재시도 및 새 operation_id로 동일 보상 재요청은 중복 지급 없음',async()=>{
    for(const op of [operation,randomUUID()]) {
      const r=await pay('test:first',op,50); assert.equal(r.paid,false); assert.equal(r.operation_id,operation);
    }
    assert.deepEqual(await snapshot(),expected(1,1,50));
  });
  await check('012: operation_id 재사용·다른 지급액 재요청 거부',async()=>{
    await assert.rejects(()=>pay('test:other',operation,50),e=>e.code==='23505');
    await assert.rejects(()=>pay('test:first',randomUUID(),51),e=>e.code==='22023');
    assert.deepEqual(await snapshot(),expected(1,1,50));
  });
  await check('012: 트랜잭션 롤백 시 세 표 모두 지급 전 상태',async()=>{
    await inRuntime(c=>grant(c,'test:rollback',randomUUID(),25),{rollback:true});
    assert.deepEqual(await snapshot(),expected(1,1,50));
  });
  await check('012: 중복 동시 요청은 한 번만 지급',async()=>{
    const results=await Promise.all([pay('test:concurrent',randomUUID(),20),pay('test:concurrent',randomUUID(),20)]);
    assert.equal(results.filter(r=>r.paid).length,1); assert.equal(results[0].operation_id,results[1].operation_id);
    assert.deepEqual(await snapshot(),expected(2,2,70));
  });
  await check('012: 0 CELL 보상은 수령만 기록하고 원장·잔액에 영향 없음',async()=>{
    await pay('test:zero',randomUUID(),0);
    assert.deepEqual(await snapshot(),expected(3,2,70));
  });
  await check('012: 런타임의 세 표 직접 쓰기 권한 제한',async()=>{
    for(const [sql,args] of [
      ['UPDATE dorobus.wallets SET balance=100 WHERE user_id=$1',[uid]],
      ["INSERT INTO dorobus.reward_claims(user_id,reward_key,operation_id,cell_amount) VALUES($1,'test:direct',$2,9)",[uid,randomUUID()]],
      ["INSERT INTO dorobus.cell_transactions(user_id,operation_id,amount,reason) VALUES($1,$2,9,'content_reward')",[uid,randomUUID()]],
    ]) await assert.rejects(()=>inRuntime(c=>c.query(sql,args)),e=>e.code==='42501');
    assert.deepEqual(await snapshot(),expected(3,2,70));
  });
  async function rejectDeferred(insert) {
    await db.exec('BEGIN');
    try {
      await insert();
      await assert.rejects(()=>db.exec('SET CONSTRAINTS ALL IMMEDIATE'),e=>e.code==='23503');
    } finally { await db.exec('ROLLBACK'); }
  }
  await check('012: 수령 또는 원장 한쪽만 존재하는 불완전 지급 거부',async()=>{
    await rejectDeferred(()=>q("INSERT INTO dorobus.reward_claims(user_id,reward_key,operation_id,cell_amount) VALUES($1,'test:orphan',$2,9)",[uid,randomUUID()]));
    await rejectDeferred(()=>q("INSERT INTO dorobus.cell_transactions(user_id,operation_id,amount,reason) VALUES($1,$2,9,'content_reward')",[uid,randomUUID()]));
  });
  await check('012: operation_id 일치하더라도 지급액이 다르면 거부',async()=>{
    const op=randomUUID();
    await rejectDeferred(async()=>{
      await q("INSERT INTO dorobus.reward_claims(user_id,reward_key,operation_id,cell_amount) VALUES($1,'test:mismatch',$2,9)",[uid,op]);
      await q("INSERT INTO dorobus.cell_transactions(user_id,operation_id,amount,reason) VALUES($1,$2,10,'content_reward')",[uid,op]);
    });
    assert.deepEqual(await snapshot(),expected(3,2,70));
  });
}
