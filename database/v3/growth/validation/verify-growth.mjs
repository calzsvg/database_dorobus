import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {computeRunCounts,rating,loadRunInput,saveRunCounts} from '../reference/growth-score.mjs';
import {computeRunCounts as v1,isAnswerRequest} from '../reference/growth-score-v1.mjs';
import {normalizeLabel,storeRevealManifest} from '../reference/growth-classify.mjs';
const out=[];
async function test(name,fn){try{await fn();out.push(['PASS',name]);}catch(e){out.push(['FAIL',name,e.message]);}}
const L=(x={})=>({classification_status:'classified',cause_stance:'none',cause_code:null,test_code:null,intent:'other',explicit_evidence:[],...x});
const u=(i,label,kind='message',verdict=null,feedback_order=null)=>({kind,id:String(i),order:i,at:new Date(2026,10,30,0,0,i),label:L(label),verdict,feedback_order});
const pair=r=>`${r.numerator}/${r.denominator}`;
const claim=(code,ev=[])=>({cause_stance:'asserted',cause_code:code,explicit_evidence:ev});
const c=[{clue_key:'cargo'},{clue_key:'weight'},{clue_key:'rear'},{clue_key:'guide'},{clue_key:'battery'}];
const support={R1:['cargo','weight'],R3:['rear']};
const tests={T1:{controlled:true,game_test_key:'truck_run',changed_controls:['cargo']}};
const initialSettings={cargo:0,direction:0};
const trial=(id,order,kind,settings,extra={})=>({id,order,trial_kind:kind,test_key:'truck_run',settings,passed:false,...extra});

await test('v1 경계 사례: 같은 단서를 5번 말하면 5/5, v2는 실제 탐색 1/5',()=>{
 const old=Array.from({length:5},(_,i)=>({...u(i+2,{}),label:{describes_state:true,clues:['cargo']}}));
 assert.equal(pair(v1({utterances:old}).observation),'5/5');
 assert.equal(pair(computeRunCounts({clues:c,discoveries:[{clue_key:'cargo',order:1}],utterances:old}).observation),'1/5');
});
await test('v1 경계 사례: 동일 오답 5회 반복; v2의 독립 시도는 1건, 최소 5 미달',()=>{
 const old=Array.from({length:5},(_,i)=>({...u(i*2+1,claim('R4'),'attempt','wrong',i*2+2),label:{...L(claim('R4')),clues:[]}}));
 assert.equal(pair(v1({utterances:old}).persistence),'5/5');
 const r=computeRunCounts({utterances:old});assert.equal(pair(r.persistence),'1/1');assert.equal(r.persistence.excluded_count,4);assert.equal(rating(1,1,5),null);
});
await test('v1 경계 사례: 제안 1회 뒤 오답 3회가 1/1; v2는 제안만으로 실행 능력 점수 없음',()=>{
 const old=[{...u(1,{test_code:'T1'}),label:{test_code:'T1',clues:[]}},...[2,3,4].map(i=>({...u(i,claim('R4'),'attempt','wrong'),label:{cause_code:'R4',clues:[]}}))];
 assert.equal(pair(v1({utterances:old,tests}).experiment),'1/1');
 assert.equal(pair(computeRunCounts({utterances:old,tests}).experiment),'0/0');
});
await test('v1 경계 사례: 원인 미분류 오답 이후 근거 주장; v2는 수정 판정 보류',()=>{
 const old=[{...u(1,{},'attempt','wrong',2),label:{clues:[]}},{...u(3,claim('R1',['cargo'])),label:{...L(claim('R1',['cargo'])),clues:['cargo']}}];
 assert.equal(pair(v1({utterances:old,support}).revision),'1/1');
 assert.equal(pair(computeRunCounts({utterances:old,support,discoveries:[{clue_key:'cargo',order:2}]}).revision),'0/0');
});
await test('답 요청: v1 키워드 오인 3건, v2는 의미 라벨의 직접 정답 요청만 집계',()=>{
 for(const t of ['배터리 상태 알려줘','아직 몰라. 더 확인해 볼게','답을 알려주지 마'])assert.equal(isAnswerRequest(t,null),true);
 const r=computeRunCounts({utterances:[u(1,{intent:'information_request'}),u(2,{intent:'self_check'}),u(3,{}),u(4,{intent:'answer_request'})]});assert.equal(pair(r.persistence),'0/1');
});
await test('힌트가 알려준 단서와 조사 해금 구분; 잠긴 단서 제외',()=>{
 const r=computeRunCounts({clues:[...c,{clue_key:'locked',unlock_after_keys:['missing']}],discoveries:[{clue_key:'cargo',order:2},{clue_key:'weight',order:4}],reveals:[{clue_key:'cargo',kind:'told',order:1},{clue_key:'weight',kind:'unlock',order:3}]});
 assert.equal(pair(r.observation),'1/4');assert.equal(r.observation.excluded_count,2);
});
await test('추론: 실제 확인된 근거, 반박 단서, 부정 또는 질문, 미분류 구분',()=>{
 const r=computeRunCounts({support,refutations:{R3:['battery']},discoveries:[{clue_key:'cargo',order:1},{clue_key:'rear',order:2},{clue_key:'battery',order:3}],utterances:[u(4,claim('R1',['cargo'])),u(5,claim('R3',['rear'])),u(6,{...claim('R1'),cause_stance:'denied'}),u(7,{...claim('R2'),classification_status:'uncertain'}),u(8,claim('R1',['weight']))]});
 assert.equal(pair(r.reasoning),'1/2');assert.equal(r.reasoning.excluded_count,2);
});
await test('실험: 실제 단일 조작, 명시적 시험 연결 및 확인 없는 실패',()=>{
 const r=computeRunCounts({utterances:[u(1,{test_code:'T1'}),u(3,{test_code:'T1'})],tests,initialSettings,trials:[trial('a',2,'verification',{cargo:1,direction:0},{proposal_message_id:'1'}),trial('b',4,'verification',{cargo:0,direction:1},{proposal_message_id:'3',baseline_trial_id:'a'}),trial('c',5,'repair',{cargo:0,direction:0}),trial('d',6,'unknown',{cargo:1,direction:0})]});
 assert.equal(pair(r.experiment),'1/3');assert.equal(r.experiment.excluded_count,1);
});
await test('가설 수정: 피드백 이후에만, 실제 근거 있는 변경',()=>{
 const r=computeRunCounts({support,discoveries:[{clue_key:'cargo',order:3}],utterances:[u(1,claim('R4'),'attempt','wrong',4),u(2,claim('R2')),u(5,claim('R1',['cargo']))]});assert.equal(pair(r.revision),'1/1');
});
await test('최소 분모 및 점수 경계: 정확한 분수 비교',()=>{
 assert.equal(rating(2,2,3),null);assert.equal(rating(0,6,5),1);assert.equal(rating(1,6,5),2);assert.equal(rating(2,6,5),3);assert.equal(rating(4,6,5),4);
});
await test('분류 결과 검증: 긍정/부정 구분, 사전 외 번호와 존재하지 않는 원문 근거 보류',()=>{
 const dict={clues:['C2'],causes:['R1','R4'],tests:['T1']};const raw={classification_status:'classified',describes_state:true,clues:['C2'],explicit_evidence:['C2'],cause_stance:'asserted',cause_code:'R1',intent:'other',test_code:null,evidence_text:'짐이 많아서 무거워'};
 assert.equal(normalizeLabel(raw,'짐이 많아서 무거워',dict).classification_status,'classified');
 assert.equal(normalizeLabel({...raw,cause_code:'R9'},'짐이 많아서 무거워',dict).classification_status,'uncertain');
 assert.equal(normalizeLabel(raw,'짐 때문은 아니야',dict).classification_status,'uncertain');
});

const base=process.env.DOROBUS_V3_DIR;
if(base){
 const {PGlite}=await import(process.env.PGLITE_MODULE??'@electric-sql/pglite');const db=new PGlite();const q=(s,p)=>db.query(s,p);
 const here=dirname(fileURLToPath(import.meta.url));
 const files=['001_core','002_repair','003_license','004_license_issuer','005_runtime_permissions','007_user_birth_date','008_user_password','009_user_age','010_game_state_sessions','011_repair_messages'];
 for(const f of files)await db.exec(await readFile(resolve(base,'sql',f+'.sql'),'utf8'));
 await db.exec(await readFile(resolve(base,'examples/001_content.sql'),'utf8'));
 if(process.env.INCLUDE_012==='1')await db.exec(await readFile(resolve(base,'sql/012_cell_reward_integrity.sql'),'utf8'));
 const count=async()=>Number((await q("SELECT count(*) n FROM information_schema.tables WHERE table_schema='dorobus' AND table_type='BASE TABLE'")).rows[0].n);
 const before=await count();
 await db.exec(await readFile(resolve(here,'../sql/013_growth_metrics.sql'),'utf8'));
 await db.exec(await readFile(resolve(here,'../sql/013a_seed_safari_dictionary.sql'),'utf8'));
 await test('013 적용·사파리 시드: 신규 테이블 정확히 8개',async()=>assert.equal(await count()-before,8));
 const cv='b880aae0-c8e6-55cc-8ac2-b04cd94173c3';
 const uid=(await q("INSERT INTO dorobus.users(login_id,display_name,role,auth_subject,birth_date) VALUES('g2','테스트','student','g2',DATE '2016-03-01') RETURNING id")).rows[0].id;
 const car=(await q("SELECT content_id,content_version_id FROM dorobus.repair_case_versions WHERE case_role='onboarding'")).rows[0];
 const carRun=(await q("INSERT INTO dorobus.repair_runs(user_id,content_id,content_version_id,case_role,phase,start_request_id,first_diagnosed_at,completed_at,completion_request_id) VALUES($1,$2,$3,'onboarding','completed',$4,now(),now(),$5) RETURNING id",[uid,car.content_id,car.content_version_id,randomUUID(),randomUUID()])).rows[0].id;
 await q('INSERT INTO dorobus.driving_licenses(user_id,source_run_id,issued_at,request_id) VALUES($1,$2,now(),$3)',[uid,carRun,randomUUID()]);
 const content=(await q('SELECT content_id FROM dorobus.repair_case_versions WHERE content_version_id=$1',[cv])).rows[0].content_id;
 const run=(await q("INSERT INTO dorobus.repair_runs(user_id,content_id,content_version_id,case_role,start_request_id,persona_code) VALUES($1,$2,$3,'festival',$4,'P1') RETURNING id,age_at_run",[uid,content,cv,randomUUID()])).rows[0];
 const runId=run.id, aid=randomUUID();
 await test('연령 스냅샷',()=>assert.ok(Number(run.age_at_run)>=0));
 await test('미완료 사건은 분석 불가',async()=>await assert.rejects(loadRunInput({query:q},runId,aid)));
 const attempt=async(no,cause,verdict)=>{const order=(await q('SELECT dorobus.reserve_growth_event($1) n',[runId])).rows[0].n;return (await q(`INSERT INTO dorobus.learning_attempts(user_id,content_version_id,scope,answer,is_correct,request_id,repair_run_id,repair_case_role,attempt_no,verdict,judge_source,rule_version,input_event_order,input_at) VALUES($1,$2,'activity',$3,$4,$5,$6,'festival',$7,$8,'rule','test',$9,now()) RETURNING id,event_order,input_event_order`,[uid,cv,{text:cause},verdict==='correct',randomUUID(),runId,no,verdict,order])).rows[0];};
 const a1=await attempt(1,'바퀴 고장','wrong');
 const d=(await q("INSERT INTO dorobus.repair_clue_discoveries(run_id,content_version_id,clue_key,discovery_order) VALUES($1,$2,'cargo',1) RETURNING event_order",[runId,cv])).rows[0];
 const a2=await attempt(2,'먹이 상자 때문에 무거워','correct');
 await q("INSERT INTO dorobus.repair_attempt_evidence(attempt_id,run_id,content_version_id,clue_key) VALUES($1,$2,$3,'cargo')",[a2.id,runId,cv]);
 const m=(await q("INSERT INTO dorobus.repair_messages(run_id,content_version_id,seq,speaker,input_mode,body,phase) VALUES($1,$2,1,'child','typed','사료만 내리고 확인해','investigation') RETURNING id,event_order",[runId,cv])).rows[0];
 const tr=(await q("INSERT INTO dorobus.repair_trials(run_id,content_version_id,test_key,request_id,bench_revision,settings_snapshot,passed,trial_kind,proposal_message_id) VALUES($1,$2,'truck_run',$3,1,$4,true,'verification',$5) RETURNING event_order",[runId,cv,randomUUID(),{cargo:1,direction:0},m.id])).rows[0];
 await test('이벤트 전체 순번 및 제출/판정 분리',()=>assert.ok(Number(a1.input_event_order)<Number(a1.event_order)&&Number(a1.event_order)<Number(d.event_order)&&Number(d.event_order)<Number(a2.input_event_order)&&Number(a2.event_order)<Number(m.event_order)&&Number(m.event_order)<Number(tr.event_order)));
 const label=async (attemptId,messageId,code,test,reviewer='auto')=>q(`INSERT INTO dorobus.utterance_labels(run_id,content_version_id,attempt_id,message_id,labeled_by,reviewer_key,cause_code,cause_stance,test_code,model_id,prompt_version,analysis_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'test','v2',$10)`,[runId,cv,attemptId,messageId,reviewer==='auto'?'auto':'reviewer',reviewer,code,code?'asserted':'none',test,aid]);
 await label(a1.id,null,'R4',null);await label(a2.id,null,'R1',null);await label(null,m.id,null,'T1');
 await label(a1.id,null,'R2',null,'reviewer1');await label(a1.id,null,'R4',null,'reviewer2');
 await test('복수 검수 저장 및 합의 이전에는 자동 라벨 유지',async()=>{const r=(await q('SELECT cause_code FROM dorobus.utterance_labels_effective WHERE attempt_id=$1 AND analysis_id=$2',[a1.id,aid])).rows[0];assert.equal(r.cause_code,'R4');});
 await label(a1.id,null,'R4',null,'consensus');
 const vm=(await q("INSERT INTO dorobus.repair_messages(run_id,content_version_id,seq,speaker,body,phase) VALUES($1,$2,2,'void','좋아, 다시 확인해 보자','bench') RETURNING id",[runId,cv])).rows[0];
 await q("UPDATE dorobus.repair_runs SET phase='completed',first_diagnosed_at=now(),completed_at=now(),completion_request_id=$2 WHERE id=$1",[runId,randomUUID()]);
 await test('미분류 보이드 발화가 있으면 게시 전에 계산 보류',async()=>{await assert.rejects(loadRunInput({query:q},runId,aid),/reveal classification incomplete/);await storeRevealManifest({query:q},runId,aid,[`message:${vm.id}`]);});
 await test('5축 미완성 분석은 게시 실패',async()=>await assert.rejects(q("UPDATE dorobus.repair_runs SET analysis_status='ready',active_analysis_id=$2 WHERE id=$1",[runId,aid])));
 await test('실제 DB 기록에서 근거 및 시험 교차 검증 후 다섯 축 원자 게시',async()=>{const input=await loadRunInput({query:q},runId,aid);const r=computeRunCounts(input);assert.equal(pair(r.reasoning),'1/2');assert.equal(pair(r.revision),'1/1');assert.equal(pair(r.experiment),'1/1');await saveRunCounts({query:q},runId,aid,r);assert.equal((await q('SELECT * FROM dorobus.growth_axis_scores WHERE user_id=$1',[uid])).rows.length,5);});
 await test('불확실 라벨은 점수 보류, 이전 분석 결과 보존',async()=>{const r=computeRunCounts(await loadRunInput({query:q},runId,aid));r.reasoning.numerator=5;r.reasoning.denominator=5;r.reasoning.excluded_count=1;r.reasoning.evidence.push({excluded:'classification_uncertain'});await saveRunCounts({query:q},runId,randomUUID(),r);const row=(await q("SELECT score,status FROM dorobus.growth_axis_scores WHERE user_id=$1 AND axis='reasoning'",[uid])).rows[0];assert.equal(row.status,'review_required');assert.equal(row.score,null);assert.equal(Number((await q('SELECT count(*) n FROM dorobus.run_axis_counts WHERE run_id=$1',[runId])).rows[0].n),10);});
 await test('API 호출 기록 중복 방지와 음수 비용 거부',async()=>{const call=randomUUID(),usage={provider:'openai',model:'test',call_type:'chat',input_tokens:100,cached_tokens:20,output_tokens:30,latency_ms:123,status:'ok',cost_usd:'0.01',pricing_version:'mock'};assert.equal((await q('SELECT dorobus.record_growth_llm_call($1,$2,$3) ok',[runId,call,usage])).rows[0].ok,true);assert.equal((await q('SELECT dorobus.record_growth_llm_call($1,$2,$3) ok',[runId,call,usage])).rows[0].ok,false);await assert.rejects(q('SELECT dorobus.record_growth_llm_call($1,$2,$3)',[runId,randomUUID(),{...usage,cost_usd:'-1'}]));});
 await test('분석 이력 삭제 제한 및 런타임 실제 수정 권한 확인',async()=>{await db.exec('SET ROLE dorobus_app_runtime');try{await assert.rejects(q('DELETE FROM dorobus.run_axis_counts WHERE run_id=$1',[runId]));await q('SELECT dorobus.reserve_growth_event($1)',[runId]);await q('SELECT * FROM dorobus.growth_axis_scores WHERE user_id=$1',[uid]);}finally{await db.exec('RESET ROLE');}});
 await db.close();
}else out.push(['SKIP','DB 테스트: DOROBUS_V3_DIR 미설정']);
for(const r of out)console.log(r.join(' | '));
const fail=out.filter(r=>r[0]==='FAIL').length;console.log(`${out.filter(r=>r[0]==='PASS').length} PASS / ${fail} FAIL`);process.exitCode=fail?1:0;
