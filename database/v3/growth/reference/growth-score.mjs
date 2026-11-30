// v2 pilot: deterministic, evidence-linked measures. No LLM scoring.
export const RULE_VERSION = 'growth-rule-v2';
export const RUBRIC_VERSION = 'growth-rubric-v2';
export const AXES = ['observation','reasoning','experiment','revision','persistence'];
const unique = xs => [...new Set(xs)];
const key = x => `${x.kind}:${x.id}`;
const before = (a,b) => a != null && b != null && Number(a) < Number(b);
const stable = v => v!==null&&typeof v==='object'&&!Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])) : Array.isArray(v)?v.map(stable):v;
const same = (a,b) => JSON.stringify(stable(a)) === JSON.stringify(stable(b));
const ref = (kind,id) => id == null ? null : `${kind}:${id}`;
export const rating = (n,d,min) => d<min ? null : n===0 ? 1 : n*3<d ? 2 : n*3<d*2 ? 3 : 4;

export function computeRunCounts({utterances=[], clues=[], discoveries=[], reveals=[], support={}, refutations={}, tests={}, trials=[], initialSettings={}}) {
  const result=Object.fromEntries(AXES.map(a=>[a,{numerator:0,denominator:0,excluded_count:0,excluded_reason:null,evidence:[]}]));
  const add=(axis,hit,evidence)=>{const r=result[axis];r.denominator++;r.numerator+=Number(hit);r.evidence.push({...evidence,hit});};
  const exclude=(axis,reason,evidence={})=>{const r=result[axis];r.excluded_count++;r.evidence.push({...evidence,excluded:reason});};
  const u=[...utterances].sort((a,b)=>Number(a.order)-Number(b.order));
  const byId=new Map(u.map(x=>[key(x),x]));
  const disc=new Map(discoveries.map(d=>[d.clue_key,d]));
  const told=k=>reveals.filter(r=>r.clue_key===k&&r.kind==='told');
  const known=(k,ord)=>before(disc.get(k)?.order,ord)||told(k).some(r=>before(r.order,ord));

  // 1. Observation: count unique accessible opportunities, not utterance volume.
  for(const c of clues){
    const d=disc.get(c.clue_key);
    const accessible=!c.unlock_after_keys?.length||c.unlock_after_keys.some(k=>disc.has(k))||reveals.some(r=>r.clue_key===c.clue_key&&r.kind==='unlock')||!!d;
    const ev={clue_key:c.clue_key,discovery_order:d?.order??null};
    if(!accessible){exclude('observation','not_accessible',ev);continue;}
    if(told(c.clue_key).some(r=>!d||before(r.order,d.order))){exclude('observation','told_before_discovery',ev);continue;}
    add('observation',!!d,ev);
  }

  const classified=x=>x.label?.classification_status==='classified';
  const claims=x=>classified(x)&&x.label.cause_stance==='asserted'&&!!x.label.cause_code;
  const evidence=x=>unique([...(x.label.explicit_evidence??[]),...(x.selected_evidence??[])]).filter(k=>known(k,x.order)).sort();
  const backed=x=>evidence(x).some(k=>(support[x.label.cause_code]??[]).includes(k))&&!(refutations[x.label.cause_code]??[]).some(k=>known(k,x.order));
  const seenClaims=new Map();
  // 2/5. Reasoning and independent attempts: count a new cause/evidence combination once across chat/submission.
  for(const x of u){
    if(!classified(x)){exclude('reasoning','classification_uncertain',{source:key(x)});exclude('persistence','classification_uncertain',{source:key(x)});continue;}
    if(claims(x)){
      const ev={source:key(x),cause:x.label.cause_code,clues:evidence(x)};
      const seen=seenClaims.get(x.label.cause_code);
      if(seen&&!ev.clues.some(c=>!seen.has(c))){exclude('reasoning','duplicate_claim',ev);exclude('persistence','duplicate_claim',ev);continue;}
      seenClaims.set(x.label.cause_code,new Set([...(seen??[]),...ev.clues]));add('reasoning',backed(x),ev);add('persistence',true,ev);
    }else if(x.label.cause_stance==='asserted'){
      exclude('reasoning','unmapped_cause',{source:key(x)});exclude('persistence','unmapped_cause',{source:key(x)});
    }else if(x.label.intent==='answer_request') add('persistence',false,{source:key(x),intent:'answer_request'});
  }

  // 3. Experiment: judge actual settings, matched proposal, explicitly marked trial kind.
  const prior=new Map(), validVerification=new Set(), seenTrials=new Set();
  const sortedTrials=[...trials].sort((a,b)=>Number(a.order)-Number(b.order));
  for(const t of sortedTrials){
    const ev={trial_id:t.id,kind:t.trial_kind,test_key:t.test_key};
    const verification=prior.get(t.verification_trial_id);
    const hasLinkedVerification=verification&&validVerification.has(verification.id)&&verification.test_key===t.test_key&&same(verification.settings,t.settings);
    const base=t.baseline_trial_id?prior.get(t.baseline_trial_id):null;
    const baseline=base?.settings??(!t.baseline_trial_id&&prior.size===0?initialSettings:null);
    const proposal=byId.get(ref('message',t.proposal_message_id)??ref('attempt',t.proposal_attempt_id));
    const signature=JSON.stringify(stable([t.trial_kind,t.test_key,t.settings,baseline]));
    prior.set(t.id,t);
    if(t.trial_kind==='unknown'){exclude('experiment','unclassified_trial',ev);continue;}
    if(seenTrials.has(signature)){exclude('experiment','duplicate_trial',ev);continue;}seenTrials.add(signature);
    if(t.trial_kind==='repair'){
      if(!t.passed&&!hasLinkedVerification)add('experiment',false,{...ev,reason:'failed_without_linked_verification'});
      else exclude('experiment','repair_not_verification_opportunity',ev);
      continue;
    }
    if(!baseline||base&&base.test_key!==t.test_key){exclude('experiment','baseline_missing_or_different_test',ev);continue;}
    const changed=unique([...Object.keys(baseline),...Object.keys(t.settings??{})]).filter(k=>!same(baseline[k],t.settings?.[k])).sort();
    const def=tests[proposal?.label?.test_code];
    if(proposal&&!classified(proposal)){exclude('experiment','proposal_uncertain',ev);continue;}
    const match=proposal&&before(proposal.order,t.order)&&def?.controlled&&def.game_test_key===t.test_key&&same([...def.changed_controls].sort(),changed)&&changed.length===1;
    add('experiment',!!match,{...ev,proposal_id:proposal?key(proposal):null,baseline_id:base?.id??null,changed_controls:changed});
    if(match)validVerification.add(t.id);
  }

  // 4. Revision: feedback must precede the next independent cause; unknown old cause is not a revision opportunity.
  for(const x of u.filter(x=>x.kind==='attempt'&&x.verdict==='wrong')){
    const ev={source:key(x),before_cause:x.label?.cause_code??null};
    if(!claims(x)||x.feedback_order==null){exclude('revision','old_cause_or_feedback_unknown',ev);continue;}
    const next=u.find(y=>before(x.feedback_order,y.order)&&(!classified(y)||y.label?.cause_stance==='asserted'));
    if(!next){exclude('revision','no_next_claim',ev);continue;}
    if(!claims(next)){exclude('revision','next_claim_uncertain',ev);continue;}
    add('revision',next.label.cause_code!==x.label.cause_code&&backed(next),{...ev,after_source:key(next),after_cause:next.label.cause_code,clues:evidence(next)});
  }
  for(const a of AXES)if(result[a].denominator===0)result[a].excluded_reason='no_eligible_opportunity';
  return result;
}

export async function loadRunInput(c,runId,analysisId){
  const run=(await c.query(`SELECT r.*,v.public_body FROM dorobus.repair_runs r JOIN dorobus.content_versions v ON v.id=r.content_version_id WHERE r.id=$1`,[runId])).rows[0];
  if(!run||run.phase!=='completed')throw Error('completed run required');
  const cv=run.content_version_id;
  // Zero told clues is different from an unprocessed response; require a completion manifest.
  const revealSources=(await c.query(`SELECT 'message:'||id::text AS source,event_order FROM dorobus.repair_messages WHERE run_id=$1 AND speaker='void'
    UNION ALL SELECT 'hint:'||id::text,event_order FROM dorobus.repair_hint_events WHERE run_id=$1
    UNION ALL SELECT 'attempt:'||id::text,event_order FROM dorobus.learning_attempts WHERE repair_run_id=$1 AND COALESCE(btrim(feedback_text),'')<>''`,[runId])).rows;
  const manifest=run.analysis_manifest?.[analysisId]?.processed_reveals??[];
  if(revealSources.some(r=>r.event_order==null||!manifest.includes(r.source)))throw Error('reveal classification incomplete');
  const rows=(await c.query(`
    SELECT 'message' kind,m.id::text id,m.event_order ord,NULL::bigint feedback_order,NULL::text verdict,l.id label_id,l.cause_code,l.cause_stance,l.test_code,l.classification_status,l.intent
    FROM dorobus.repair_messages m LEFT JOIN dorobus.utterance_labels_effective l ON l.message_id=m.id AND l.analysis_id=$2 WHERE m.run_id=$1 AND m.speaker='child' AND m.input_mode='typed'
    UNION ALL SELECT 'attempt',a.id::text,a.input_event_order,a.event_order,a.verdict,l.id,l.cause_code,l.cause_stance,l.test_code,l.classification_status,l.intent
    FROM dorobus.learning_attempts a LEFT JOIN dorobus.utterance_labels_effective l ON l.attempt_id=a.id AND l.analysis_id=$2 WHERE a.repair_run_id=$1`,[runId,analysisId])).rows;
  if(rows.some(r=>r.label_id==null||r.ord==null))throw Error('missing label or input event order; reprocess or collect new pilot data');
  const link=(await c.query(`SELECT label_id,clue_key FROM dorobus.utterance_label_clues WHERE label_id=ANY($1::bigint[]) AND is_explicit_evidence`,[rows.map(r=>r.label_id)])).rows;
  const selected=(await c.query(`SELECT attempt_id,clue_key FROM dorobus.repair_attempt_evidence WHERE run_id=$1`,[runId])).rows;
  const utterances=rows.map(r=>({kind:r.kind,id:r.id,order:r.ord,feedback_order:r.feedback_order,verdict:r.verdict,selected_evidence:selected.filter(x=>x.attempt_id===r.id).map(x=>x.clue_key),label:{classification_status:r.classification_status,cause_code:r.cause_code,cause_stance:r.cause_stance,test_code:r.test_code,intent:r.intent,explicit_evidence:link.filter(x=>String(x.label_id)===String(r.label_id)).map(x=>x.clue_key)}}));
  const clues=(await c.query(`SELECT e.clue_key,c.unlock_after_keys FROM dorobus.eval_clues e JOIN dorobus.repair_clues c USING(content_version_id,clue_key) WHERE e.content_version_id=$1`,[cv])).rows;
  if(!clues.length)throw Error('evaluation dictionary missing');
  const discoveries=(await c.query(`SELECT clue_key,event_order AS "order" FROM dorobus.repair_clue_discoveries WHERE run_id=$1`,[runId])).rows;
  const reveals=(await c.query(`SELECT rc.clue_key,rc.reveal_kind kind,COALESCE(h.event_order,m.event_order,a.event_order) AS "order" FROM dorobus.repair_revealed_clues rc LEFT JOIN dorobus.repair_hint_events h ON h.id=rc.hint_event_id LEFT JOIN dorobus.repair_messages m ON m.id=rc.void_message_id LEFT JOIN dorobus.learning_attempts a ON a.id=rc.attempt_id WHERE rc.run_id=$1 AND rc.analysis_id=$2
   UNION SELECT revealed_clue_key,'unlock',event_order FROM dorobus.repair_hint_events WHERE run_id=$1 AND revealed_clue_key IS NOT NULL`,[runId,analysisId])).rows;
  const trials=(await c.query(`SELECT id,event_order AS "order",trial_kind,test_key,settings_snapshot settings,passed,proposal_message_id,proposal_attempt_id,baseline_trial_id,verification_trial_id FROM dorobus.repair_trials WHERE run_id=$1`,[runId])).rows;
  if([...discoveries,...reveals,...trials].some(x=>x.order==null))throw Error('missing event order in game records');
  const support={},refutations={},tests={};
  for(const s of (await c.query(`SELECT cause_code,clue_key FROM dorobus.eval_cause_support WHERE content_version_id=$1`,[cv])).rows)(support[s.cause_code]??=[]).push(s.clue_key);
  for(const s of (await c.query(`SELECT cause_code,refuting_clues FROM dorobus.eval_causes WHERE content_version_id=$1`,[cv])).rows)refutations[s.cause_code]=s.refuting_clues;
  for(const t of (await c.query(`SELECT test_code,is_controlled,game_test_key,changed_controls FROM dorobus.eval_tests WHERE content_version_id=$1`,[cv])).rows)tests[t.test_code]={controlled:t.is_controlled,game_test_key:t.game_test_key,changed_controls:t.changed_controls};
  const initialSettings=Object.fromEntries(Object.entries(run.public_body?.controls??{}).map(([k,v])=>[k,v.initial]));
  return {utterances,clues,discoveries,reveals,support,refutations,tests,trials,initialSettings};
}

// Must use a single DB client and transaction: publish all five axes together.
export async function saveRunCounts(c,runId,analysisId,counts){
  await c.query('BEGIN');
  try{
    const r=(await c.query(`SELECT phase FROM dorobus.repair_runs WHERE id=$1 FOR UPDATE`,[runId])).rows[0];
    if(!r||r.phase!=='completed')throw Error('completed run required');
    for(const axis of AXES){const v=counts[axis];await c.query(`INSERT INTO dorobus.run_axis_counts(run_id,analysis_id,axis,numerator,denominator,excluded_reason,excluded_count,evidence,rule_version,rubric_version) VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10)`,[runId,analysisId,axis,v.numerator,v.denominator,v.excluded_reason,v.excluded_count,JSON.stringify(v.evidence),RULE_VERSION,RUBRIC_VERSION]);}
    await c.query(`UPDATE dorobus.repair_runs SET analysis_status='ready',active_analysis_id=$2 WHERE id=$1`,[runId,analysisId]);
    await c.query('COMMIT');
  }catch(e){await c.query('ROLLBACK');throw e;}
}
