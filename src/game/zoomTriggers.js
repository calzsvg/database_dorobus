// 확대 연출을 언제 쏠지 정하는 규칙. 연출(zoomFx.js)과 판정(Gemini + 게임 규칙)을 잇는 얇은 층이라, 기준을 바꿀 때는 이 파일만 고친다.
// 정답이 무엇인지는 여기서 정하지 않는다. 판정 결과와 Gemini 표시만 받는다.

// 연출을 켜는 사건
export const ZOOM_CASES = ['car', 'parade']

// 리코 대화창(아이가 직접 입력한 말) → 줌인/줌아웃. 반짝이는 쓰지 않는다.
// lead는 /api/void-chat의 Gemini 표시: cause(진짜 원인 쪽) / wrong(다른 원인) / none. Gemini 키가 없으면 lead가 없어 반응하지 않는다
export function effectForChat(lead) {
  if (lead === 'cause') return 'in'
  if (lead === 'wrong') return 'out'
  return null
}

// 가설 판정 결과 → 연출. result는 voidJudge.judgeWithModel의 결과(Gemini 의미 판정 + 게임 규칙, 키가 없으면 규칙만)
// 'celebrate' 정답 연출(반짝이는 여기서만) / 'in' 줌인 / 'out' 줌아웃 / null 반응 없음
export function effectForVerdict(item, result, solvedBefore = []) {
  if (result.verdict === 'correct') return 'celebrate'
  if (result.verdict === 'wrong') return 'out'
  if (item.problems) {
    // 퍼레이드: 이번 제출로 문제를 실제로 새로 풀었을 때만 줌인(원인은 맞혔지만 단서를 확인 안 한 부분 정답은 반응 없음)
    const gained = (result.solved ?? []).filter(id => !solvedBefore.includes(id))
    return gained.length ? 'in' : null
  }
  if (result.verdict === 'partial') return 'in' // 방향은 맞음
  // needs(맞는 추측이지만 단서를 직접 확인 안 함), unclear(판단 불가): 반응하지 않는다. 확인 없이 찍어도 줌인되면 단서 조사를 건너뛰게 된다
  return null
}
