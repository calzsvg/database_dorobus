import { useEffect, useState } from 'react'

// 확대 연출을 그리는 SVG 층. RepairScene의 그림을 감싸서, 초점(focus)을 중심으로 확대·흔들림을 주고 반짝이를 그린다.
// zoom이 없으면 그림을 그대로 돌려준다. 상태는 game/zoomFx.js, 연결 방법은 docs/zoom-effect.md
const gold = '#d6a14f' // RepairScene의 gold와 같은 색
const mint = '#486957' // RepairScene의 mint와 같은 색
const clamp = (value) => Math.min(1, Math.max(0, value))
const SPARK_MS = 750
const FOCUS_MS = 520

// 확대 중심(장면 좌표 420×158). 장치가 움직이는 사건은 RepairScene의 위치 식을 그대로 따라 지금 자리를 잡는다.
// RepairScene의 Car, Parade 위치 식이 바뀌면 여기도 같이 바꾼다
function along(points, progress) {
  const index = Math.min(points.length - 2, Math.floor(progress * (points.length - 1)))
  const fraction = progress * (points.length - 1) - index
  return points[index].map((value, axis) => value + (points[index + 1][axis] - value) * fraction)
}
export function zoomFocus(itemId, settings, trial, inspected, progress) {
  if (itemId === 'car') {
    const low = settings.tire !== 2
    const reverse = trial?.kind === 'floor'
    const longRun = trial?.kind === 'test' && trial.index === 1
    const leaking = longRun && !low && settings.cap !== 1 ? Math.max(0, progress - .45) / .55 : 0
    const drift = (low ? 1 : 0) * progress + leaking * .8
    const x = reverse ? 360 - 300 * progress : 60 + 300 * progress
    const y = 104 + (reverse ? -1 : 1) * drift * 26
    return { x, y: y - 6 }
  }
  if (itemId === 'parade') {
    const routeTest = trial?.index === 1 || inspected === 'route'
    const [x, y] = along(
      settings.route ? [[44, 101], [153, 111], [235, 111], [324, 90]] : [[44, 101], [128, 101], [216, 75], [324, 75]],
      progress * (routeTest ? settings.route ? 1 : .65 : settings.load && settings.balance ? 1 : .52),
    )
    return { x, y: y - 10 }
  }
  return { x: 210, y: 79 }
}

const star = (r) => { const k = r * .28; return `M0 ${-r}L${k} ${-k}L${r} 0L${k} ${k}L0 ${r}L${-k} ${k}L${-r} 0L${-k} ${-k}Z` }

// 반짝이: focus는 줌인 때 초록 초점 고리, big·small은 정답 때 금색 반짝이(big은 충격파 고리 포함)
function Bursts({ bursts, x, y }) {
  const [now, setNow] = useState(() => performance.now())
  useEffect(() => {
    if (!bursts.length) return
    let id
    const step = (time) => { setNow(time); id = requestAnimationFrame(step) }
    id = requestAnimationFrame(step)
    return () => cancelAnimationFrame(id)
  }, [bursts.length])
  return <g pointerEvents="none">{bursts.map(item => {
    if (item.kind === 'focus') {
      const t = clamp((now - item.at) / FOCUS_MS)
      if (t >= 1) return null
      const shut = 1 - (1 - Math.min(1, t / .55)) ** 3 // 앞 55% 동안 조여들고 나머지는 사라진다
      const r = 34 - 24 * shut
      return <g key={item.id} opacity={t < .55 ? 1 : 1 - (t - .55) / .45}>
        <circle cx={x} cy={y} r={r} fill="none" stroke={mint} strokeWidth={1.4 + 1.2 * shut} />
        {[0, 1, 2, 3].map(i => {
          const a = Math.PI / 4 + i * Math.PI / 2
          return <path key={i} d={`M${x + Math.cos(a) * (r + 3)} ${y + Math.sin(a) * (r + 3)}L${x + Math.cos(a) * (r + 9)} ${y + Math.sin(a) * (r + 9)}`} stroke={mint} strokeWidth={2} strokeLinecap="round" />
        })}
      </g>
    }
    const t = clamp((now - item.at) / SPARK_MS)
    if (t >= 1) return null
    const big = item.kind === 'big'
    const count = big ? 16 : 9
    const reach = big ? 46 : 26
    const size = big ? 4.5 : 3
    const out = 1 - (1 - t) ** 3
    return <g key={item.id}>
      {big && <circle cx={x} cy={y} r={6 + 50 * out} fill="none" stroke={gold} strokeWidth={2.2 * (1 - t)} opacity={1 - t} />}
      {Array.from({ length: count }, (_, i) => {
        const angle = Math.PI * 2 * i / count + (big ? 0 : .3)
        const distance = reach * (.6 + .4 * ((i * 7) % 5) / 4) * out
        return <path key={i} d={star(size * (.5 + out))} fill={gold} opacity={1 - t}
          transform={`translate(${x + Math.cos(angle) * distance} ${y + Math.sin(angle) * distance}) rotate(${200 * t})`} />
      })}
    </g>
  })}</g>
}

export default function ZoomLayer({ zoom, focus, children }) {
  if (!zoom) return children
  return <>
    <g transform={`translate(${focus.x + zoom.shake} ${focus.y}) scale(${zoom.scale}) translate(${-focus.x} ${-focus.y})`}>{children}</g>
    <Bursts bursts={zoom.bursts} x={focus.x} y={focus.y} />
  </>
}
