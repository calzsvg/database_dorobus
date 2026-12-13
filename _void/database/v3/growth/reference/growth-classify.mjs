// Provider-independent validation of a classifier response. The model may classify, never score.
export function normalizeLabel(raw, utterance, dictionary){
  const uncertain=(why)=>({classification_status:'uncertain',cause_stance:'none',cause_code:null,test_code:null,intent:'other',clues:[],explicit_evidence:[],evidence_text:null,reason:why});
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return uncertain('invalid_json');
  if(raw.classification_status!=='classified')return uncertain('model_uncertain');
  const {cause_stance,cause_code,test_code,intent,evidence_text}=raw;
  if(!['asserted','denied','question','none'].includes(cause_stance)||!['answer_request','hint_request','information_request','self_check','other'].includes(intent))return uncertain('invalid_category');
  if((cause_code!=null&&!dictionary.causes.includes(cause_code))||(test_code!=null&&!dictionary.tests.includes(test_code)))return uncertain('unknown_code');
  if((cause_stance==='asserted'&&cause_code==null)||(cause_stance==='none'&&cause_code!=null))return uncertain('ambiguous_cause');
  if(!Array.isArray(raw.clues)||!Array.isArray(raw.explicit_evidence)||[...raw.clues,...raw.explicit_evidence].some(k=>!dictionary.clues.includes(k)))return uncertain('unknown_clue');
  if(raw.explicit_evidence.some(k=>!raw.clues.includes(k)))return uncertain('evidence_without_mention');
  if(typeof raw.describes_state!=='boolean')return uncertain('invalid_observation_flag');
  if((raw.clues.length||cause_code!=null||test_code!=null||intent!=='other')&&(typeof evidence_text!=='string'||!evidence_text.trim()||!String(utterance).includes(evidence_text)))return uncertain('missing_literal_evidence');
  return {classification_status:'classified',describes_state:raw.describes_state,cause_stance,cause_code:cause_code??null,test_code:test_code??null,intent,clues:[...new Set(raw.clues)],explicit_evidence:[...new Set(raw.explicit_evidence)],evidence_text:evidence_text??null};
}

// A reviewer first records an independent classification; only after reconciliation
// may the caller insert reviewer_key='consensus'. No automatic choice based on reviewer order.
export async function storeLabel(c,{runId,contentVersionId,analysisId,sourceKind,sourceId,reviewerKey='auto',modelId=null,promptVersion=null,label,clueMap}){
  if(!['message','attempt'].includes(sourceKind)||!sourceId)throw Error('invalid label source');
  if(reviewerKey==='auto'&&(!modelId||!promptVersion))throw Error('model and prompt version required');
  // Call within a transaction (label plus N clue rows are one operation).
  const id=(await c.query(`INSERT INTO dorobus.utterance_labels(run_id,content_version_id,analysis_id,message_id,attempt_id,labeled_by,reviewer_key,classification_status,describes_state,cause_stance,cause_code,test_code,intent,is_answer_request,model_id,prompt_version,evidence_text)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) RETURNING id`,[runId,contentVersionId,analysisId,sourceKind==='message'?sourceId:null,sourceKind==='attempt'?sourceId:null,reviewerKey==='auto'?'auto':'reviewer',reviewerKey,label.classification_status,!!label.describes_state,label.cause_stance,label.cause_code,label.test_code,label.intent,label.intent==='answer_request'&&!label.cause_code,modelId,promptVersion,label.evidence_text])).rows[0].id;
  for(const code of label.clues){const clue=clueMap[code];if(!clue)throw Error('unmapped clue');await c.query(`INSERT INTO dorobus.utterance_label_clues(label_id,content_version_id,clue_key,is_explicit_evidence) VALUES($1,$2,$3,$4)`,[id,contentVersionId,clue,label.explicit_evidence.includes(code)]);}
  return id;
}

// Only after successfully classifying EVERY hint/void/feedback source (including those
// returning zero told clues) should the analyzer persist this manifest. Same transaction
// as its reveal records, so absent records cannot be mistaken for a deliberate empty result.
export async function storeRevealManifest(c,runId,analysisId,processedSources){
  if(!Array.isArray(processedSources)||processedSources.some(s=>typeof s!=='string'||! /^(message|hint|attempt):.+$/.test(s)))throw Error('invalid reveal source list');
  await c.query(`UPDATE dorobus.repair_runs SET analysis_manifest=analysis_manifest||jsonb_build_object($2::text,jsonb_build_object('processed_reveals',$3::jsonb)) WHERE id=$1`,[runId,analysisId,JSON.stringify([...new Set(processedSources)])]);
}
