// 수리 미션 행동을 서버 DB에 기록한다(server/repair-log.mjs → 팀원 v3 테이블).
// - 게임은 응답을 기다리지 않는다. 기록이 실패해도 플레이는 그대로 이어진다.
// - 순서가 중요하므로(단서를 본 뒤에 그 단서를 근거로 가설) 한 사건의 요청은 차례대로 보낸다.
// - 서버에 기록 API가 없으면(DB 없는 개발 서버, 정적 사이트) 조용히 끈다.
const post = (path, body) =>
  fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(body), keepalive: true })
    .then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }))
    .catch(() => ({ status: 0, body: {} }))

const NOOP = new Proxy({}, { get: () => () => {} })

export function createRepairLog(caseId, { diagnosed = false, enabled = true } = {}) {
  if (!enabled) return NOOP
  let runId = null
  let off = false
  let chain = post('/api/repair/start', { caseId, diagnosed }).then((r) => {
    if (r.status === 200) runId = r.body.runId
    else off = true
  })
  // body는 함수여도 된다(앞선 요청의 응답을 써야 할 때 보낼 차례에 만든다)
  const send = (path, body, done) => {
    chain = chain.then(() => (off || !runId ? null : post(path, { runId, ...(typeof body === 'function' ? body() : body) }).then((r) => done?.(r))))
  }
  let pendingInput = null
  return {
    clue: (clueKey) => send('/api/repair/clue', { clueKey }),
    notes: (notes) => send('/api/repair/notes', { notes }),
    hint: (kind, text, revealedClue = null) => send('/api/repair/hint', { kind, text, revealedClue }),
    // 가설을 낸 순간(판정 전)에 서버 순번을 예약하고, 판정 뒤 attempt가 그 값을 함께 보낸다(성장 지표의 입력 순서)
    input: () => send('/api/repair/input', {}, (r) => { pendingInput = r.status === 200 ? r.body : null }),
    attempt: ({ text, evidence, verdict, model, feedback, solved }) => send('/api/repair/attempt', () => {
      const reserved = pendingInput
      pendingInput = null
      return { text, evidence, verdict, model, feedback, solved, inputOrder: reserved?.inputOrder, inputAt: reserved?.inputAt }
    }),
    rethink: () => send('/api/repair/rethink', {}),
    adjust: (settings) => send('/api/repair/adjust', { settings }),
    trial: (index, passed) => send('/api/repair/trial', { index, passed }),
    complete: () => send('/api/repair/complete', {}),
    // 대화창: 아이 질문(typed: 직접 입력, button: 빠른 버튼)과 보이드 답
    chat: (childText, mode, voidText, hint = false) =>
      send('/api/repair/message', { items: [{ speaker: 'child', mode, text: childText }, ...(voidText ? [{ speaker: 'void', text: voidText, hint }] : [])] }),
    // Gemini 대답처럼 늦게 오는 보이드 답은 도착했을 때 따로 남긴다(아이 질문은 보내기 전에 chat으로 먼저 남긴다)
    voice: (voidText) => voidText && send('/api/repair/message', { items: [{ speaker: 'void', text: voidText }] }),
  }
}
