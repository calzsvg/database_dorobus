import { useCallback, useEffect, useRef, useState } from 'react'

// 확대 연출 상태(장면을 고장 부위로 당기고 미는 카메라 효과). 판정과는 분리되어 있어 어떤 신호로든 쏠 수 있다.
// - pulse(true): 잠깐 줌인. 살짝 움츠렸다 튀어 들어가 출렁이고, 초점 고리가 조여든 뒤 원래 크기로
// - pulse(false): 잠깐 줌아웃. 물러나며 좌우로 흔들리고 흐려졌다가 원래 크기로
// - celebrate(onDone): 정답 연출. 클로즈업 → 반짝이 → 튕기며 원래 크기로, 끝나면 onDone
// 반응 하나가 끝나면 항상 1배로 돌아와서, 여러 번 연달아 쏴도 배율이 쌓이지 않는다.
// 화면 움직임을 줄이는 설정(prefers-reduced-motion)이면 연출 없이 바로 onDone만 부른다.
// 그리는 쪽은 pages/ZoomLayer.jsx. 연결 방법은 docs/zoom-effect.md

// 숫자를 바꿔 세기와 길이를 조절한다
export const PULSE = {
  in: 1.12, // 줌인 머무는 배율(넘칠 때는 +0.05)
  out: 0.9, // 줌아웃 머무는 배율
  inMs: 1000,
  outMs: 1200,
}
export const CELEBRATE = {
  peak: 1.35, // 클로즈업 배율
  windup: 1.42, // 튕기기 직전 힘을 모으는 배율
  dip: 0.94, // 튕겨 나가 원래보다 작아지는 배율
  rebound: 1.05, // 다시 튀어 오르는 배율
  ms: 1300,
  burstBig: 390, // 큰 반짝이(튕겨 나가는 순간)
  burstSmall: 936, // 작은 반짝이(다시 튀어 오르는 순간)
}
const FOCUS_AT = 110 // 줌인에서 초점 고리가 조여드는 시점(튀어 들어가는 순간)
const SHAKE_MS = 400

const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
const backOut = (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2 }
const quadOut = (t) => 1 - (1 - t) * (1 - t)
const sineInOut = (t) => -(Math.cos(Math.PI * t) - 1) / 2
const REST = { scale: 1, shake: 0, dim: false, bursts: [] }

export function useZoomFx() {
  const [fx, setFx] = useState(REST)
  const scale = useRef(1)
  const frame = useRef(0)
  const timers = useRef([])
  useEffect(() => () => {
    cancelAnimationFrame(frame.current)
    timers.current.forEach(window.clearTimeout)
  }, [])
  const later = (run, ms) => { timers.current.push(window.setTimeout(run, ms)) }
  const burst = (kind) => setFx(previous => ({ ...previous, bursts: [...previous.bursts, { id: `${kind}-${performance.now()}`, at: performance.now(), kind }] }))
  const dropOldBursts = (ms) => later(() => setFx(previous => ({ ...previous, bursts: previous.bursts.filter(item => performance.now() - item.at < 800) })), ms)

  // keys: [구간 끝 시점(0~1), 배율, 그 구간의 easing]. 지금 배율에서 시작한다
  const play = useCallback((keys, duration, { shake = false, onDone } = {}) => {
    cancelAnimationFrame(frame.current)
    const start = performance.now()
    const points = [[0, scale.current], ...keys]
    const tick = (now) => {
      const elapsed = now - start
      const t = Math.min(1, elapsed / duration)
      let i = 1
      while (i < points.length - 1 && t > points[i][0]) i++
      const [t0, v0] = points[i - 1]
      const [t1, v1, ease = quadOut] = points[i]
      const local = t1 > t0 ? Math.min(1, Math.max(0, (t - t0) / (t1 - t0))) : 1
      const value = v0 + (v1 - v0) * ease(local)
      scale.current = value
      const s = Math.min(1, elapsed / SHAKE_MS) // 처음 0.4초 동안 고개를 젓듯 흔들리다 멈춘다
      const wobble = shake && s < 1 ? Math.sin(s * Math.PI * 6) * 6 * (1 - s) : 0
      setFx(previous => ({ ...previous, scale: value, shake: wobble }))
      if (t < 1) frame.current = requestAnimationFrame(tick)
      else onDone?.()
    }
    frame.current = requestAnimationFrame(tick)
  }, [])

  const pulse = useCallback((good) => {
    if (reduceMotion()) return
    if (good) {
      play([
        [0.11, 0.97, quadOut], // 살짝 움츠림
        [0.30, PULSE.in + 0.05, backOut], // 튀어 들어가며 넘침
        [0.42, PULSE.in - 0.03, sineInOut], // 출렁
        [0.52, PULSE.in, sineInOut],
        [0.72, PULSE.in, quadOut], // 잠깐 머묾
        [1, 1, sineInOut], // 원래 크기로
      ], PULSE.inMs)
      later(() => burst('focus'), FOCUS_AT)
      dropOldBursts(FOCUS_AT + 900)
      return
    }
    setFx(previous => ({ ...previous, dim: true }))
    later(() => setFx(previous => ({ ...previous, dim: false })), 450)
    play([
      [0.3, PULSE.out, quadOut], // 물러남
      [0.65, PULSE.out, quadOut], // 잠깐 머묾
      [1, 1, sineInOut], // 원래 크기로
    ], PULSE.outMs, { shake: true })
  }, [play])

  const celebrate = useCallback((onDone) => {
    if (reduceMotion()) {
      scale.current = 1
      setFx(REST)
      onDone?.()
      return
    }
    setFx(previous => ({ ...previous, dim: false }))
    play([
      [0.22, CELEBRATE.peak, quadOut], // 고장 부위로 클로즈업
      [0.30, CELEBRATE.windup, sineInOut], // 힘을 모은다
      [0.55, CELEBRATE.dip, sineInOut], // 반짝이와 함께 튕겨 나가 원래보다 작게
      [0.72, CELEBRATE.rebound, sineInOut], // 다시 튀어 오르고
      [0.86, 0.98, sineInOut],
      [1, 1, sineInOut], // 원래 크기로 안착
    ], CELEBRATE.ms, { onDone })
    later(() => burst('big'), CELEBRATE.burstBig)
    later(() => burst('small'), CELEBRATE.burstSmall)
    dropOldBursts(CELEBRATE.burstSmall + 900)
  }, [play])

  return { fx, pulse, celebrate }
}
