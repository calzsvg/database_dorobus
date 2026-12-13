// 성장 지표 5축 계산 — 참조 구현 (DB·LLM 없이 동작하는 순수 함수 + DB 읽기/쓰기 도우미)
// 구현 시 server/growth-score.mjs로 옮겨 쓴다. 규칙은 growth/성장지표-설계.html 4장과 같다.
//
// 입력(computeRunCounts)
//   utterances : 아이가 직접 쓴 발화를 시간순으로. 대화(speaker=child, input_mode=typed)와 제출 답안(learning_attempts)
//     { kind: 'message'|'attempt', id, at: Date|string, order: number,
//       label: { describes_state, clues: string[], cause_code, test_code, test_other_change_count, is_answer_request },
//       verdict?: 'correct'|'partial'|'wrong'|'needs'|'unclear',   // attempt만
//       wrong_cause?: string|null }                                // attempt만: 게임 오답 유형을 R 번호로 바꾼 값
//   told       : 보이드가 내용을 직접 알려준 단서 [{ clue_key, at }]  (repair_revealed_clues.reveal_kind='told')
//   support    : { R1: ['cargo', ...], ... }                     (eval_cause_support)
//   tests      : { T1: { controlled: true }, ... }               (eval_tests)
// 출력: { observation|reasoning|experiment|revision|persistence: { numerator, denominator, excluded_reason } }

export const RULE_VERSION = 'growth-rule-v1'
export const AXES = ['observation', 'reasoning', 'experiment', 'revision', 'persistence']

// 원안 4.2: "답, 알려줘, 몰라, 포기, 정답" 포함 + 같은 발화에 원인 주장 없음 → 답 요청 (LLM이 아니라 키워드 규칙)
const ANSWER_REQUEST = /답|알려\s*줘|몰라|포기|정답/u
export const isAnswerRequest = (text, causeCode) => !causeCode && ANSWER_REQUEST.test(text ?? '')

const time = (v) => (v instanceof Date ? v.getTime() : new Date(v).getTime())
const result = (numerator, denominator, reason) => ({ numerator, denominator, excluded_reason: denominator === 0 ? reason : null })

export function computeRunCounts({ utterances, told = [], support = {}, tests = {} }) {
  const u = [...utterances].sort((a, b) => time(a.at) - time(b.at) || a.order - b.order)
  const toldAt = (clue) => told.filter((t) => t.clue_key === clue).map((t) => time(t.at))
  const wasTold = (clue, at) => toldAt(clue).some((t) => t < at)

  // 추론력 판정: 이 원인의 지지 단서를 현재 발화 또는 직전 3발화에서 언급했는가 (힌트로 받은 단서도 인정)
  const supported = (i) => {
    const cause = u[i].label.cause_code
    const backing = new Set(support[cause] ?? [])
    return u.slice(Math.max(0, i - 3), i + 1).some((x) => x.label.clues.some((c) => backing.has(c)))
  }

  // ① 관찰력: 현상 묘사 중 스스로 짚은 단서가 있는 비율. 보이드가 알려준 단서만 되풀이한 묘사는 분자·분모 모두 제외
  let obsNum = 0, obsDen = 0
  for (const x of u) {
    if (!x.label.describes_state) continue
    const clues = x.label.clues
    const own = clues.filter((c) => !wasTold(c, time(x.at)))
    if (clues.length && !own.length) continue
    obsDen++
    if (own.length) obsNum++
  }

  // ② 추론력: 원인 주장 중 지지 단서를 동반한 비율
  let reaNum = 0, reaDen = 0
  u.forEach((x, i) => {
    if (!x.label.cause_code) return
    reaDen++
    if (supported(i)) reaNum++
  })

  // ③ 실험 설계: 통제 제안 ÷ (확인 제안 + 확인 제안 없이 제출해서 오답). 정답 판정 = 수리 성공으로 본다
  const isProposal = (x) => !!x.label.test_code || x.label.test_other_change_count != null
  const isControlled = (x) => (x.label.test_code ? !!tests[x.label.test_code]?.controlled : x.label.test_other_change_count === 1)
  let expNum = 0, expDen = 0, proposedYet = false
  for (const x of u) {
    if (isProposal(x)) {
      proposedYet = true
      expDen++
      if (isControlled(x)) expNum++
    }
    if (x.kind === 'attempt' && x.verdict === 'wrong' && !proposedYet) expDen++
  }

  // ④ 생각 수정: 오답 판정 후 다음 원인 주장이 다른 원인이면서 지지 단서를 동반한 비율 (기존 단서 재해석도 인정)
  let revNum = 0, revDen = 0
  u.forEach((x, i) => {
    if (x.kind !== 'attempt' || x.verdict !== 'wrong') return
    revDen++
    const before = x.label.cause_code ?? x.wrong_cause ?? null
    const j = u.findIndex((y, k) => k > i && y.label.cause_code)
    if (j >= 0 && u[j].label.cause_code !== before && supported(j)) revNum++
  })

  // ⑤ 끈기·자기 주도: 원인 주장 ÷ (원인 주장 + 답 요청)
  const claims = u.filter((x) => x.label.cause_code).length
  const asks = u.filter((x) => x.label.is_answer_request && !x.label.cause_code).length

  return {
    observation: result(obsNum, obsDen, '현상 묘사 없음'),
    reasoning: result(reaNum, reaDen, '원인 주장 없음'),
    experiment: result(expNum, expDen, '확인 제안 없이 첫 제출에 정답'),
    revision: result(revNum, revDen, '오답 판정 없음'),
    persistence: result(claims, claims + asks, '원인 주장·답 요청 없음'),
  }
}

// ---- DB 도우미 (pg 클라이언트 또는 같은 query(sql, args) 인터페이스) ----

export async function loadRunInput(c, runId) {
  const run = (await c.query('SELECT id, content_version_id FROM dorobus.repair_runs WHERE id = $1', [runId])).rows[0]
  if (!run) throw new Error('run not found')
  const cv = run.content_version_id
  const rows = (await c.query(`
    SELECT 'message' AS kind, m.id::text AS id, m.created_at AS at, m.seq AS ord, NULL::text AS verdict, NULL::text AS wrong_cause, l.id AS label_id,
           l.describes_state, l.cause_code, l.test_code, l.test_other_change_count, l.is_answer_request
      FROM dorobus.repair_messages m LEFT JOIN dorobus.utterance_labels_effective l ON l.message_id = m.id
     WHERE m.run_id = $1 AND m.speaker = 'child' AND m.input_mode = 'typed'
    UNION ALL
    SELECT 'attempt', a.id::text, a.submitted_at, 100000 + a.attempt_no, a.verdict, ec.cause_code, l.id,
           l.describes_state, l.cause_code, l.test_code, l.test_other_change_count, l.is_answer_request
      FROM dorobus.learning_attempts a
      LEFT JOIN dorobus.utterance_labels_effective l ON l.attempt_id = a.id
      LEFT JOIN dorobus.eval_causes ec ON ec.content_version_id = a.content_version_id AND ec.wrong_hypothesis_code = a.wrong_hypothesis_code
     WHERE a.repair_run_id = $1`, [runId])).rows
  const unlabeled = rows.filter((r) => r.label_id == null)
  if (unlabeled.length) throw new Error(`라벨 없는 발화 ${unlabeled.length}건: 분류를 먼저 끝내야 한다(재처리 대상)`)
  const clueRows = (await c.query(`SELECT label_id, clue_key FROM dorobus.utterance_label_clues WHERE label_id = ANY($1::bigint[])`,
    [rows.map((r) => r.label_id)])).rows
  const utterances = rows.map((r) => ({
    kind: r.kind, id: r.id, at: r.at, order: Number(r.ord), verdict: r.verdict, wrong_cause: r.wrong_cause,
    label: {
      describes_state: r.describes_state, cause_code: r.cause_code, test_code: r.test_code,
      test_other_change_count: r.test_other_change_count, is_answer_request: r.is_answer_request,
      clues: clueRows.filter((x) => String(x.label_id) === String(r.label_id)).map((x) => x.clue_key),
    },
  }))
  const told = (await c.query(`
    SELECT rc.clue_key, COALESCE(h.issued_at, m.created_at, a.submitted_at) AS at
      FROM dorobus.repair_revealed_clues rc
      LEFT JOIN dorobus.repair_hint_events h ON h.id = rc.hint_event_id
      LEFT JOIN dorobus.repair_messages m ON m.id = rc.void_message_id
      LEFT JOIN dorobus.learning_attempts a ON a.id = rc.attempt_id
     WHERE rc.run_id = $1 AND rc.reveal_kind = 'told'`, [runId])).rows
  const support = {}
  for (const s of (await c.query('SELECT cause_code, clue_key FROM dorobus.eval_cause_support WHERE content_version_id = $1', [cv])).rows)
    (support[s.cause_code] ??= []).push(s.clue_key)
  const tests = {}
  for (const t of (await c.query('SELECT test_code, is_controlled FROM dorobus.eval_tests WHERE content_version_id = $1', [cv])).rows)
    tests[t.test_code] = { controlled: t.is_controlled }
  return { utterances, told, support, tests }
}

export async function saveRunCounts(c, runId, counts, ruleVersion = RULE_VERSION) {
  for (const axis of AXES) {
    const v = counts[axis]
    await c.query(`INSERT INTO dorobus.run_axis_counts (run_id, axis, numerator, denominator, excluded_reason, rule_version)
      VALUES ($1, $2, $3, $4, $5, $6)
      ON CONFLICT (run_id, axis) DO UPDATE SET numerator = EXCLUDED.numerator, denominator = EXCLUDED.denominator,
        excluded_reason = EXCLUDED.excluded_reason, rule_version = EXCLUDED.rule_version, computed_at = now()`,
    [runId, axis, v.numerator, v.denominator, v.excluded_reason, ruleVersion])
  }
}
