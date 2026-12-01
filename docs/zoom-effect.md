# 확대 연출(줌인, 줌아웃, 정답 연출) 적용 안내

가설 판정 결과에 따라 장면 카메라가 고장 부위로 당겨지거나 물러나는 연출이다. 지금은 **자동차 수리(car)**와 **개막 퍼레이드(parade)**에만 켠다.

## 언제 어떤 연출이 나오나

정답이 무엇인지는 연출 쪽에서 정하지 않는다. 대화창은 Gemini 표시, 가설 창은 기존 판정(`voidJudge.judgeWithModel`: Gemini 의미 판정 + 게임 규칙)을 그대로 쓴다.

**리코 대화창** (아이가 직접 입력한 말, 현장 조사 중에만). 반짝이는 나오지 않는다

| Gemini 표시(`lead`) | 연출 |
| --- | --- |
| `cause`: 진짜 원인 쪽을 짚거나 그쪽을 확인하려 함 | 줌인 |
| `wrong`: 다른 원인을 의심함 | 줌아웃 |
| `none`: 인사, 증상 되묻기 등 | 반응 없음 |

- 리코 답이 도착할 때 같이 반응한다
- Gemini 키가 없는 로컬에서는 `lead`가 없어서 반응하지 않는다
- 미리 만든 버튼 질문과 "막혔어" 버튼에는 반응하지 않는다

**가설 창 제출**

| 판정 결과 | 연출 |
| --- | --- |
| 정답(`correct`) | 정답 연출(반짝이는 여기서만): 클로즈업 → 금색 반짝이 → 튕기며 원래 크기로(1.3초), 끝나면 작업대로 |
| 오답(`wrong`) | 줌아웃 |
| 부분 정답(`partial`), 자동차 등 | 줌인 |
| 부분 정답(`partial`), 퍼레이드 | 이번 제출로 문제를 실제로 새로 풀었을 때만 줌인. 원인은 맞혔지만 단서를 확인 안 했으면 반응 없음 |
| 확인 필요(`needs`), 판단 불가(`unclear`) | 반응 없음(단서 확인 없이 찍어도 줌인되면 조사를 건너뛰게 됨) |

- 줌인: 살짝 움츠렸다 1.17배로 튀어 들어가 출렁이고, 초록 초점 고리가 조여든 뒤 원래 크기로(1초)
- 줌아웃: 0.9배로 물러나며 좌우로 흔들리고 흐려졌다가 원래 크기로(1.2초)
- 반응 하나가 끝나면 항상 1배로 돌아오므로 연달아 제출해도 배율이 쌓이지 않는다
- 기기에서 "움직임 줄이기"를 켠 사용자에게는 연출이 나오지 않는다
- 가설 창은 장면이 보이도록 오른쪽(대화창 자리)에 뜬다. 좁은 화면에서는 아래쪽

## 파일

| 파일 | 역할 |
| --- | --- |
| `src/game/zoomFx.js` | 연출 상태 훅 `useZoomFx()` → `{ fx, pulse(good), celebrate(onDone) }`. 세기와 길이 숫자(`PULSE`, `CELEBRATE`) |
| `src/game/zoomTriggers.js` | 켜는 사건 목록 `ZOOM_CASES`, 대화창 규칙 `effectForChat`, 가설 판정 규칙 `effectForVerdict` |
| `server/void-demo.mjs` (수정) | `/api/void-chat` Gemini 응답에 `lead`(cause/wrong/none) 추가. 미니PC에는 main에 push해야 반영 |
| `src/pages/ZoomLayer.jsx` | SVG 그림을 감싸 확대·흔들림을 주고 반짝이를 그림. 확대 중심 `zoomFocus` |
| `src/pages/zoomFx.css` | 흐려짐 효과, 오른쪽 가설 창 |

## 적용

### 방법 1: 패치 한 번에

```bash
git apply zoom-effect-apply.patch
```

### 방법 2: 손으로 붙이기

새 파일 4개를 넣은 뒤 아래 세 파일을 고친다.

**`src/pages/RepairScene.jsx`**

```jsx
import ZoomLayer, { zoomFocus } from './ZoomLayer.jsx'

// props에 zoom 추가
export default function RepairScene({ ..., stage = false, zoom = null }) {

// const art = <> ... </> 를 ZoomLayer로 바꿈
const art = <ZoomLayer zoom={zoom} focus={zoomFocus(item.id, settings, trial, inspected, progress)}>
  {item.id !== 'coaster' && item.id !== 'sign' && <RepairSet id={item.id} />}
  <Scene ... />
</ZoomLayer>

// 무대 svg에 data-dim 추가
<svg className="repair-stage-main" data-dim={zoom?.dim || undefined} ...>
```

**`src/pages/Repair.jsx`**

```jsx
import './zoomFx.css'
import { useZoomFx } from '../game/zoomFx.js'
import { ZOOM_CASES, effectForChat, effectForVerdict } from '../game/zoomTriggers.js'

// CasePlay 안, running 상태 아래
const zoomOn = ZOOM_CASES.includes(item.id)
const { fx: zoomFx, pulse, celebrate } = useZoomFx()

// submitHypothesis: log.current.attempt(...) 바로 다음
const effect = zoomOn ? effectForVerdict(item, result, solvedProblems) : null
if (effect === 'in' || effect === 'out') pulse(effect === 'in')

// submitHypothesis 정답 처리: setTrial(null)부터 say(...)까지를 toBench로 묶고, 정답 연출이 끝난 뒤 실행
// (setTrial(null)을 먼저 하면 연출 도중 차가 출발점으로 튀므로 toBench 안으로 옮긴다)
const toBench = () => {
  setTrial(null)
  setPhase('bench')
  voidSays(item.lines.toBench)
  say(`${item.lines.correct} ${item.lines.toBench}`)
}
if (effect !== 'celebrate') return toBench()
setRunning(true) // 연출 중 조사 버튼 잠금
celebrate(() => { setRunning(false); toBench() })

// ask(): askGemini('/api/void-chat', ...) 결과를 받은 직후(if (result?.reply) ... 다음)
const chatEffect = zoomOn && phase === 'field' ? effectForChat(result?.lead) : null
if (chatEffect) pulse(chatEffect === 'in')

// 가설 창
<div className={`repair-overlay${zoomOn ? ' repair-overlay-side' : ''}`} ...>

// 장면
<RepairScene ... stage zoom={zoomOn ? zoomFx : null} />
```

**`server/void-demo.mjs`** `voidChat`

```js
// system 프롬프트 끝(ageRule 앞)에 한 줄 추가
- lead는 화면 연출(카메라 줌)에만 쓰는 표시입니다. 플레이어의 이번 말이 문서의 진짜 원인 쪽을 짚거나 그쪽을 확인하려 하면 cause, 문서의 오답 원인(다른 원인)을 의심하면 wrong, 인사나 증상 되묻기처럼 어느 쪽도 아니면 none. lead를 정했다고 reply에서 정답을 말하지는 마세요.

// schema에 lead 추가
schema: { type: 'object', properties: { reply: { type: 'string' }, lead: { type: 'string', enum: ['cause', 'wrong', 'none'] } }, required: ['reply', 'lead'] }

// 응답에 lead를 실어 보냄(정답 누설로 답을 막은 경우에도)
const lead = ['cause', 'wrong'].includes(result.lead) ? result.lead : 'none'
return { reply, lead }
```

## 조절

- 다른 사건에도 켜기: `zoomTriggers.js`의 `ZOOM_CASES`에 사건 id 추가. 장치가 움직이는 사건이면 `ZoomLayer.jsx`의 `zoomFocus`에 그 장치 위치 식도 추가(없으면 장면 가운데를 확대)
- 세기와 길이: `zoomFx.js` 맨 위 `PULSE.in`(줌인 배율), `PULSE.out`(줌아웃 배율), `CELEBRATE.peak`(정답 클로즈업 배율, 지금 1.35) 등
- 어떤 판정에 어떤 연출을 쓸지: `zoomTriggers.js`의 `effectForChat`, `effectForVerdict`만 고치면 된다. 예: 가설 창에서는 반짝이만 쓰고 싶으면 `effectForVerdict`에서 정답 외에는 `null`을 돌려준다

## 주의

- `zoomFocus`는 RepairScene의 Car, Parade 위치 식을 그대로 옮겨 온 것이다. 그쪽 식을 바꾸면 여기도 같이 바꿔야 확대 중심이 장치를 따라간다
- `lead`는 Gemini가 정한다. 같은 말이라도 가끔 다르게 표시할 수 있고, Gemini가 정답 원인을 아는 상태(프롬프트 문서)에서 판단한다
- 성장 보고서 쪽: 줌인을 본 뒤의 발화는 아이 스스로 찾은 게 아니라 확인받은 것이다. 연출 이벤트 기록이 필요하면 `repair_hint_events`의 종류(trigger_kind) 제약을 늘리는 DB 마이그레이션이 필요하다
