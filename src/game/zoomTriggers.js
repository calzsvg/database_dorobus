// 확대 연출을 언제 쏠지 정하는 규칙. 연출(zoomFx.js)과 판정(Gemini + 게임 규칙)을 잇는 얇은 층이라, 기준을 바꿀 때는 이 파일만 고친다.
// 정답이 무엇인지는 여기서 정하지 않는다. 판정 결과와 Gemini 표시만 받는다.
//   리코 대화창: 줌인 / 줌아웃 / 반응 없음
//   가설 창:     반짝이(정답) / 반응 없음

// 연출을 켜는 사건
export const ZOOM_CASES = ['car', 'parade']

// 리코 대화창(아이가 직접 입력한 말) → 줌인/줌아웃.
// lead는 /api/void-chat의 Gemini 표시: cause(진짜 원인 쪽) / wrong(다른 원인) / none. Gemini 키가 없으면 lead가 없어 반응하지 않는다
export function effectForChat(lead) {
  if (lead === 'cause') return 'in'
  if (lead === 'wrong') return 'out'
  return null
}

// 가설 판정 결과 → 정답이면 반짝이, 나머지는 반응 없음.
// result는 voidJudge.judgeWithModel의 결과(Gemini 의미 판정 + 게임 규칙). 퍼레이드는 네 문제를 다 풀었을 때 correct
export function effectForVerdict(result) {
  return result.verdict === 'correct' ? 'celebrate' : null
}
