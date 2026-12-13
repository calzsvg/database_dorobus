// 성장 리포트: 로그인한 아이의 가장 최근 분석된 수리 사건 1건으로 축별 결과, 성향 문장, 근거 발화를 만든다.
// 점수 계산은 하지 않는다. run_axis_counts(사건별 분자/분모, 근거)와 growth_axis_scores(분기 합산 연속 점수)를 읽어 말로 옮길 뿐이다.
import { RULE_VERSION } from '../database/v3/growth/reference/growth-score.mjs'

const AXES = [
  { axis: 'observation', label: '관찰력', what: '혼자 찾은 단서 / 사건의 단서' },
  { axis: 'reasoning', label: '추론력', what: '원인의 근거로 든 단서 / 정답 원인을 지지하는 단서' },
  { axis: 'experiment', label: '실험 설계', what: '한 가지만 바꿔 확인 / 작업대 시험' },
  { axis: 'revision', label: '생각 수정', what: '근거로 걸러 낸 오답 원인 / 오답 원인' },
  { axis: 'persistence', label: '끈기(자기 주도)', what: '도움 없이 넘긴 단계 / 조사, 가설, 수리' },
]

// 성향 문장 조각. and/but은 앞에 올 때, adn은 "~ 성향"을 꾸밀 때
const STRENGTH = {
  observation: { and: '단서를 빠짐없이 스스로 찾아보고', but: '단서를 빠짐없이 스스로 찾아보지만', adn: '단서를 빠짐없이 스스로 찾아보는', tip: '결론을 내리기 전에 단서를 꼼꼼히 모아요.' },
  reasoning: { and: '여러 단서를 근거로 원인을 설명하고', but: '여러 단서를 근거로 원인을 설명하지만', adn: '여러 단서를 근거로 원인을 설명하는', tip: '원인을 말할 때 그렇게 생각한 단서를 여러 개 함께 말해요.' },
  experiment: { and: '고칠 때 한 가지씩 바꿔 확인하고', but: '고칠 때 한 가지씩 바꿔 확인하지만', adn: '고칠 때 한 가지씩 바꿔 확인하는', tip: '고치기 전에 무엇을 바꿔 볼지 먼저 말하고, 한 가지씩 바꿔요.' },
  revision: { and: '다른 가능성도 직접 확인해 걸러 내고', but: '다른 가능성도 직접 확인해 걸러 내지만', adn: '다른 가능성도 직접 확인해 걸러 내는', tip: '다른 원인일 가능성도 직접 확인해서 걸러 내요.' },
  persistence: { and: '도움 없이 끝까지 스스로 해내고', but: '도움 없이 끝까지 스스로 해내지만', adn: '도움 없이 끝까지 스스로 해내는', tip: '조사부터 수리까지 정답이나 도움을 묻지 않고 스스로 해내요.' },
  asking: { and: '궁금한 것을 먼저 묻고 직접 확인하고', but: '궁금한 것을 먼저 묻고 직접 확인하지만', adn: '궁금한 것을 먼저 묻고 직접 확인하는', tip: '궁금한 것을 보이드에게 먼저 묻고, 들은 곳을 직접 확인해요.' },
}
const GROWTH = {
  observation: { adn: '단서를 충분히 모으기 전에 결론을 내리는', tip: '원인을 말하기 전에 단서를 몇 개 더 확인해 보면 좋아요.' },
  reasoning: { adn: '원인을 말할 때 근거를 한두 개만 드는', tip: '원인을 말할 때 그렇게 생각한 단서를 더 찾아 함께 말해 보면 좋아요.' },
  experiment: { adn: '고칠 때 여러 가지를 한꺼번에 바꾸는', tip: '한 번에 한 가지만 바꿔 시험하면 무엇 때문에 고쳐졌는지 알 수 있어요.' },
  experimentSilent: { adn: '무엇을 확인할지 말하지 않고 바로 고쳐 보는', tip: '고치기 전에 "이것만 바꿔 볼게"처럼 확인할 것을 먼저 말해 보면 좋아요.' },
  revision: { adn: '한 가지 원인만 생각하고 다른 가능성은 확인하지 않는', tip: '다른 원인일 수도 있는지 한 번 더 확인해 보면 좋아요.' },
  persistence: { adn: '막히면 도움이나 답을 먼저 찾는', tip: '정답이나 도움을 묻기 전에 한 번 더 스스로 시도해 보면 좋아요.' },
}

const ratio = (a) => (a && a.denominator > 0 ? a.numerator / a.denominator : null)
const fmtDate = (d) => new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'long', day: 'numeric' }).format(d)

// 사건 1건의 축별 결과로 잘하는 점, 키울 점을 고른다(축 순서대로, 기회가 있었던 축만)
export function describe(byAxis, labels) {
  const strengths = [], growth = []
  const r = (k) => ratio(byAxis[k])
  if (r('observation') !== null) {
    if (r('observation') >= 0.75) strengths.push('observation')
    else if (r('observation') < 0.45) growth.push('observation')
  }
  if (r('reasoning') !== null) { if (r('reasoning') >= 0.6) strengths.push('reasoning'); else if (r('reasoning') < 0.4) growth.push('reasoning') }
  if (r('experiment') !== null) {
    if (r('experiment') >= 0.5) strengths.push('experiment')
    else growth.push((byAxis.experiment.evidence ?? []).some((e) => /^changed_([2-9]|\d{2,})_controls$/.test(e.reason ?? '')) ? 'experiment' : 'experimentSilent')
  }
  // 생각 수정: 오답 원인을 모두 걸러 냈으면 강점, 절반도 못 걸렀으면 키울 점
  if (r('revision') !== null) { if (r('revision') === 1) strengths.push('revision'); else if (r('revision') < 0.5) growth.push('revision') }
  // 끈기: 세 단계 모두 도움 없이 넘겼으면 강점, 두 단계 이상에서 도움을 찾았으면 키울 점
  if (r('persistence') !== null) {
    const asked = (byAxis.persistence.evidence ?? []).filter((e) => e.reason === 'asked_for_help').length
    if (r('persistence') === 1) strengths.push('persistence'); else if (asked >= 2) growth.push('persistence')
  }
  if (labels.filter((l) => l.intent === 'information_request').length >= 3) strengths.push('asking')
  // 드물게 보이는 강점(실험 설계, 묻고 확인하기, 생각 수정)을 성향 문장 앞에 둔다
  const RANK = ['experiment', 'asking', 'revision', 'observation', 'reasoning', 'persistence']
  strengths.sort((a, b) => RANK.indexOf(a) - RANK.indexOf(b))

  const S = strengths.map((k) => STRENGTH[k]), G = growth.map((k) => GROWTH[k])
  let headline = null
  if (S.length && G.length) headline = `${S[0].but}, ${G[0].adn} 성향이 보여요.`
  else if (S.length >= 2) headline = `${S[0].and}, ${S[1].adn} 성향이 보여요.`
  else if (S.length) headline = `${S[0].adn} 성향이 보여요.`
  else if (G.length) headline = `${G[0].adn} 편이에요.`
  return { headline, strengths: S.slice(0, 3).map((s) => s.tip), growth: G.slice(0, 3).map((g) => g.tip), strengthKeys: strengths, growthKeys: growth }
}

export function createGrowthReport(query) {
  async function growthReport(_input, _ctx, me) {
    const run = (await query(`SELECT r.id, r.content_version_id, r.active_analysis_id, r.completed_at, r.age_at_run, v.title
      FROM dorobus.repair_runs r JOIN dorobus.content_versions v ON v.id = r.content_version_id
      WHERE r.user_id = $1 AND r.phase = 'completed' AND r.analysis_status = 'ready' AND r.active_analysis_id IS NOT NULL
      ORDER BY r.completed_at DESC LIMIT 1`, [me.uid])).rows[0]
    const pending = Number((await query(`SELECT count(*) n FROM dorobus.repair_runs r WHERE r.user_id = $1 AND r.phase = 'completed' AND r.analysis_status IN ('pending', 'processing')
      AND EXISTS (SELECT 1 FROM dorobus.eval_clues e WHERE e.content_version_id = r.content_version_id)`, [me.uid])).rows[0].n)
    if (!run) return { status: 200, body: { name: me.display_name, run: null, pending } }

    const counts = (await query(`SELECT axis, numerator, denominator, evidence FROM dorobus.run_axis_counts WHERE run_id = $1 AND analysis_id = $2`,
      [run.id, run.active_analysis_id])).rows
    const byAxis = Object.fromEntries(counts.map((c) => [c.axis, c]))
    const labels = (await query(`SELECT l.intent, l.cause_code, l.message_id, l.attempt_id, m.body AS mtext, a.answer->>'text' AS atext
      FROM dorobus.utterance_labels_effective l
      LEFT JOIN dorobus.repair_messages m ON m.id = l.message_id LEFT JOIN dorobus.learning_attempts a ON a.id = l.attempt_id
      WHERE l.run_id = $1 AND l.analysis_id = $2`, [run.id, run.active_analysis_id])).rows
    const textOf = new Map(labels.map((l) => [l.message_id ? `message:${l.message_id}` : `attempt:${l.attempt_id}`, (l.mtext ?? l.atext ?? '').trim()]))
    const clueTitle = new Map((await query('SELECT clue_key, title FROM dorobus.repair_clues WHERE content_version_id = $1', [run.content_version_id])).rows
      .map((c) => [c.clue_key, c.title]))

    const summary = describe(byAxis, labels)

    // 근거 발화: 잘한 점 하나, 키울 점 하나를 먼저, 그다음 대화 방식(정보 요청)
    const picks = []
    const add = (source, tag, tone) => {
      const text = textOf.get(source)
      if (text && !picks.some((p) => p.text === text)) picks.push({ text, tag, tone })
    }
    const ev = (axis) => byAxis[axis]?.evidence ?? []
    for (const e of ev('reasoning')) if (e.hit && e.source) { add(e.source, '단서를 근거로 든 원인 주장', 'good'); break }
    for (const e of ev('experiment')) if (e.hit && e.proposal_id) { add(e.proposal_id, '한 가지만 바꾸자는 확인 제안', 'good'); break }
    for (const e of ev('revision')) if (e.hit && e.after_source) { add(e.after_source, '새 단서로 생각을 고친 말', 'good'); break }
    const intentOf = new Map(labels.map((l) => [l.message_id ? `message:${l.message_id}` : `attempt:${l.attempt_id}`, l.intent]))
    for (const e of ev('persistence')) for (const src of e.sources ?? []) { add(src, intentOf.get(src) === 'answer_request' ? '정답 요청' : '도움 요청', 'grow'); break }
    for (const l of labels) if (l.intent === 'information_request') { add(`message:${l.message_id}`, '보이드에게 정보 요청', 'neutral'); break }
    const order = { good: 0, grow: 1, neutral: 2 }
    const quotes = picks.sort((a, b) => order[a.tone] - order[b.tone]).slice(0, 3)

    const axes = AXES.map(({ axis, label, what }) => {
      const c = byAxis[axis]
      const missed = axis === 'observation' ? (c?.evidence ?? []).filter((e) => !e.hit).map((e) => clueTitle.get(e.clue_key)).filter(Boolean) : []
      return { axis, label, what, n: c?.numerator ?? 0, d: c?.denominator ?? 0, missed }
    })

    // 분기 합산(이번 분기, 현재 규칙). 최소 기회 수를 넘은 축만 연속 점수가 있다
    const q = (await query(`SELECT axis, quarter, numerator_sum, denominator_sum, min_denominator, score_value, status, counted_runs
      FROM dorobus.growth_axis_scores WHERE user_id = $1 AND rule_version = $2 ORDER BY quarter DESC`, [me.uid, RULE_VERSION])).rows
    const latestQ = q[0]?.quarter ?? null
    const quarter = AXES.map(({ axis, label }) => {
      const row = q.find((x) => x.quarter === latestQ && x.axis === axis)
      return { axis, label, n: Number(row?.numerator_sum ?? 0), d: Number(row?.denominator_sum ?? 0), min: Number(row?.min_denominator ?? (['experiment', 'revision'].includes(axis) ? 3 : 5)),
        score: row?.score_value != null ? Number(row.score_value) : null, status: row?.status ?? 'insufficient', runs: Number(row?.counted_runs ?? 0) }
    })

    return { status: 200, body: {
      name: me.display_name, age: run.age_at_run, pending,
      run: { title: run.title, completedAt: fmtDate(run.completed_at) },
      axes, summary: { headline: summary.headline, strengths: summary.strengths, growth: summary.growth }, quotes,
      quarter: { label: latestQ ? latestQ.replace('-Q', '년 ') + '분기' : null, axes: quarter },
    } }
  }
  return { growthReport }
}
