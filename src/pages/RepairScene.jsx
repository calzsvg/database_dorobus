import { useEffect, useState } from 'react'
import RepairSet, { Sprite } from './RepairSet.jsx'
import ZoomLayer, { zoomFocus } from './ZoomLayer.jsx'

// 장면 속 물건은 무료 에셋이다.
// Kenney(CC0): 컨베이어, 톱니, 상자, 경광등, 화살표, 선물 상자, 구슬 (public/repair/kenney)
// OpenMoji(CC BY-SA 4.0): 트럭, 회전목마 말, 열차 칸, 배터리, 풍선, 솜사탕 가게, 서커스 무대, 플러그, 공사 표지 (public/repair/openmoji)
// 선과 길(레일, 도로, 전선)만 직접 그린다.
// 조사 단계(field)에서는 아이가 직접 살펴본 단서(known)만 그림에 드러난다. 정답이 될 만한 표시는 미리 보여 주지 않는다.

const gold = '#d6a14f'
const mint = '#486957'
const coral = '#a84435'
const ink = '#302c24'
const clamp = (value) => Math.min(1, Math.max(0, value))
const EMOJI = (id) => `${import.meta.env.BASE_URL}repair/openmoji/${id}.svg`

function Emoji({ id, x, y, size, flip = false, opacity }) {
  return <image href={EMOJI(id)} x={x - size / 2} y={y - size / 2} width={size} height={size} opacity={opacity}
    transform={flip ? `translate(${2 * x} 0) scale(-1 1)` : undefined} />
}

function Caption({ x, y = 143, color = ink, children }) {
  return <text x={x} y={y} fill={color} textAnchor="middle" className="repair-scene-text">{children}</text>
}

// 장면으로 보여 주는 단서(watch)의 확대 화면. 결과를 글로 쓰지 않고 그림과 움직임으로만 보여 준다
const easeOut = (t) => 1 - (1 - t) ** 3
function Panel({ children, x = 96, w = 228 }) {
  return <g>
    <rect x={x} y="5" width={w} height="148" rx="10" fill="#fffaf0" stroke="#d9cdb4" strokeWidth="1.5" />
    {children}
  </g>
}
function Label({ x, y, children, color = '#6b6457', size = 8.5 }) {
  return <text x={x} y={y} fill={color} fontSize={size} fontWeight="700" textAnchor="middle">{children}</text>
}
// 압력계: 바늘이 0에서 값까지 올라간다(0~40)
function Gauge({ cx, cy, value, p }) {
  const v = value * easeOut(p)
  const angle = (-120 + (v / 40) * 240) * Math.PI / 180
  const low = value < 20
  return <g>
    <circle cx={cx} cy={cy} r="17" fill="#fff" stroke={ink} strokeWidth="1.5" />
    {[0, 10, 20, 30, 40].map(t => {
      const a = (-120 + (t / 40) * 240) * Math.PI / 180
      return <line key={t} x1={cx + Math.sin(a) * 13} y1={cy - Math.cos(a) * 13} x2={cx + Math.sin(a) * 16} y2={cy - Math.cos(a) * 16} stroke={ink} strokeWidth="1" />
    })}
    <line x1={cx} y1={cy} x2={cx + Math.sin(angle) * 12} y2={cy - Math.cos(angle) * 12} stroke={low && p > .6 ? coral : ink} strokeWidth="2.2" strokeLinecap="round" />
    <circle cx={cx} cy={cy} r="2" fill={ink} />
    {p > .8 && <text x={cx} y={cy + 29} textAnchor="middle" fontSize="11" fontWeight="800" fill={low ? coral : ink}>{Math.round(value)}</text>}
  </g>
}

function positionOn(points, progress) {
  const index = Math.min(points.length - 2, Math.floor(progress * (points.length - 1)))
  const fraction = progress * (points.length - 1) - index
  return points[index].map((value, axis) => value + (points[index + 1][axis] - value) * fraction)
}

function route(points) {
  return points.map(([x, y]) => [x, y + 10].join(',')).join(' ')
}

// 실제 물체처럼 보이게: 레일은 침목 위 두 겹 철로, 도로는 테두리와 중앙선, 관은 테두리와 광택, 전선은 피복
const asPoints = (pts) => typeof pts === 'string' ? pts : route(pts)
function Rail({ points, d }) {
  const P = (props) => d ? <path d={d} fill="none" {...props} /> : <polyline points={asPoints(points)} fill="none" {...props} />
  return <g strokeLinejoin="round" strokeLinecap="round">
    <P stroke="#6b4a33" strokeWidth="14" strokeDasharray="3 6" strokeLinecap="butt" />
    <P stroke="#3f444c" strokeWidth="7" />
    <P stroke="#c3cbd3" strokeWidth="2.4" />
  </g>
}
function Road({ points, d, width = 11, planned = false }) {
  const P = (props) => d ? <path d={d} fill="none" {...props} /> : <polyline points={asPoints(points)} fill="none" {...props} />
  if (planned) return <g strokeLinejoin="round"><P stroke="#7b8b84" strokeWidth={width} strokeDasharray="7 5" opacity=".55" /></g>
  return <g strokeLinejoin="round" strokeLinecap="round">
    <P stroke="#7a6248" strokeWidth={width + 4} />
    <P stroke="#c7ad86" strokeWidth={width} />
    <P stroke="#f6ead2" strokeWidth="1.3" strokeDasharray="6 6" />
  </g>
}
function Pipe({ d, color = '#d8c29a', opacity = 1 }) {
  return <g fill="none" strokeLinejoin="round" strokeLinecap="round" opacity={opacity}>
    <path d={d} stroke="#5f4c3a" strokeWidth="10" />
    <path d={d} stroke={color} strokeWidth="7" />
    <path d={d} stroke="#fff" strokeWidth="1.6" opacity=".55" transform="translate(-1 -1.5)" />
  </g>
}
function Cable({ d, color, off = false }) {
  return <g fill="none" strokeLinejoin="round" strokeLinecap="round" opacity={off ? .45 : 1}>
    <path d={d} stroke="#1f2a2e" strokeWidth="6" />
    <path d={d} stroke={color} strokeWidth="3.4" strokeDasharray={off ? '4 5' : undefined} />
  </g>
}

// 선물 상자(Kenney)
function Box({ x, y, color = 'yellow', size = 18 }) {
  return <Sprite name={`present_large_${color}`} x={x - size / 2} y={y - size / 2} w={size} />
}

// 트럭(OpenMoji). 원래 왼쪽을 보고 있어서 오른쪽으로 뒤집는다.
function Truck({ point, cargo = false, tilt = 0, size = 44 }) {
  return <g transform={`translate(${point.join(' ')}) rotate(${tilt})`}>
    {cargo && <Box x={-9} y={-9} color="red" size={16} />}
    <Emoji id="1F69A" x={0} y={-4} size={size} flip />
  </g>
}

// 컨베이어 벨트(Kenney 산업 타일). arrows가 false면 방향 표시를 숨긴다.
function Belt({ x = 28, y = 102, width = 364, reverse = false, arrows = true }) {
  const h = 13
  const tile = (70 * h) / 22
  const middle = Math.max(0, Math.ceil((width - 2 * tile) / tile))
  return <g>
    {Array.from({ length: middle }, (_, i) => <Sprite key={i} name="industrial_036" x={x + tile + i * tile} y={y} w={Math.min(tile, width - tile - (tile + i * tile)) + 0.5} h={h} />)}
    <Sprite name="industrial_035" x={x} y={y} w={tile} h={h} />
    <Sprite name="industrial_037" x={x + width - tile} y={y} w={tile} h={h} />
    {arrows && [.25, .5, .75].map(ratio => <Sprite key={ratio} name={reverse ? 'industrial_098' : 'industrial_070'}
      x={x + width * ratio - 5} y={y - 11} w={10} />)}
  </g>
}

const ingredients = {
  base: ['바닥 빵', 'bun', 15],
  patty: ['패티', 'beef', 13],
  cheese: ['치즈', 'cheese', 12],
  greens: ['채소', 'lettuce', 14],
  top: ['윗빵', 'bun', 27],
}

function Ingredient({ id }) {
  const [, file, height] = ingredients[id]
  return <image href={`${import.meta.env.BASE_URL}repair/last-bite/${file}.png`}
    x="-30" y={6 - height} width="60" height={height} preserveAspectRatio="none" />
}

function BurgerLine({ x, width, label, extra, early, diverted, progress }) {
  const order = extra
    ? early ? ['cheese', 'base', 'patty', 'greens', 'top'] : ['base', 'patty', 'cheese', 'greens', 'top']
    : ['base', 'patty', 'greens', 'top']
  const step = progress * (order.length + 1)
  const current = progress > 0 && progress < .98 ? ingredients[order[Math.min(order.length - 1, Math.floor(step))]] : null
  const center = x + width / 2
  return <g>
    <rect x={center - 44} y="11" width="88" height="20" rx="5" fill="#fff8df" opacity=".9" />
    <Caption x={center} y={25} color={progress >= .98 && (early || diverted) ? coral : ink}>{label}</Caption>
    {/* 재료 투입기: Kenney 산업 기계 */}
    <Sprite name="industrial_031" x={center - 13} y={30} w={26} />
    <Belt x={x + 5} y={105} width={width - 10} arrows={false} />
    {order.map((id, index) => {
      const move = clamp(step - index)
      if (move <= 0) return null
      const side = id === 'greens' && diverted
      const xPosition = center + (side ? Math.min(width / 2 - 22, 145) * move * move : 0)
      const stack = diverted && id === 'top' ? index - 1 : index
      const y = 58 + ((side ? 101 : 99 - stack * 9) - 58) * move * move
      return <g key={id} transform={`translate(${xPosition} ${y}) rotate(${side ? 16 * move : 0})`}>
        <Ingredient id={id} />
      </g>
    })}
    <Caption x={center} color={progress >= .98 && (early || diverted) ? coral : ink}>
      {current ? `${current[0]} 투입` : progress >= .98 && (early ? '치즈가 빵 아래에 깔림' : diverted ? '채소가 옆 통로로 빠짐' : '빠진 재료 없이 완성')}
    </Caption>
  </g>
}

function Food({ settings, trial, inspected, field, known, progress }) {
  const early = field ? inspected !== 'delay' : settings.timing === 0
  const diverted = !early && (field || settings.junction !== 2)
  if (field && inspected === 'run') return <>
    <path d="M210 14v116" stroke="#ad8561" strokeDasharray="3 5" />
    <BurgerLine x={12} width={188} label="기본 주문" progress={progress} />
    <BurgerLine x={220} width={188} label="치즈 추가" extra early progress={progress} />
  </>
  const extra = field || trial?.index !== 0
  const branchX = [104, 241, 301][settings.junction]
  // 갈림길이 어디로 열려 있는지는 투입 순서를 점검하거나 치즈 늦추기를 해 봐야 보인다
  const showBranch = extra && (!field || known.includes('order') || known.includes('delay'))
  return <>
    {showBranch && <Pipe d={diverted ? 'M245 76h66l61 23' : `M${branchX} 64v23h${branchX < 210 ? 63 : -55}`} color={diverted ? '#e3a48f' : '#ecd39c'} />}
    {showBranch && <Sprite name="industrial_067" x={(diverted ? 245 : branchX) - 8} y={(diverted ? 76 : 64) - 8} w={16} />}
    <BurgerLine x={22} width={376} label={field && !inspected ? '조리대' : inspected === 'delay' ? '치즈 늦게 넣기' : extra ? '치즈 추가' : '기본 주문'}
      extra={extra} early={extra && early} diverted={extra && diverted} progress={progress} />
  </>
}

// 받침대는 Kenney 나무 상자를 칸 수만큼 쌓아 보여 준다
function Pillar({ x, blocks, top }) {
  return <g>{Array.from({ length: blocks }, (_, i) => <Sprite key={i} name="industrial_029" x={x - 6} y={top - (i + 1) * 9} w={12} h={9} />)}</g>
}

function Carousel({ settings, trial, field, known, progress }) {
  const level = settings.height - 4
  const spin = trial ? progress * (trial.ok ? 2 : .88) * Math.PI : 0
  // 받침대 높이는 직접 재 보기 전에는 덤불에 가려 있다
  const measured = !field || known.includes('height')
  return <>
    <rect x="86" y="124" width="249" height="9" rx="3" fill="#8f7a62" stroke="#5f4c3a" strokeWidth="1.2" />
    <rect x="86" y="124" width="249" height="2.5" rx="1" fill="#c9b293" />
    {/* 직접 재기 전에는 받침대가 덤불에 가려 있다 */}
    {!measured && [86, 160, 236, 300].map((x) => <Sprite key={x} name="bushAlt1" x={x} y={100} w={44} />)}
    {measured && [105, 213, 320].map((x, i) => {
      const blocks = i === 1 ? settings.height : 4
      return <g key={x}>
        <Pillar x={x} blocks={blocks} top={126} />
        <Caption x={x} y={145} color={i === 1 ? gold : mint}>{`${'ABC'[i]} ${blocks}칸`}</Caption>
      </g>
    })}
    <g transform={`rotate(${-level * 3} 210 84)`}>
      <ellipse cx="210" cy="86" rx="123" ry="12" fill="#a97259" stroke="#704938" strokeWidth="2" />
      <path d="M210 33v52" stroke="#b87e42" strokeWidth="3" />
      <Sprite name="curtain_straight" x={130} y={36} w={160} h={20} />
      <path d="M128 37 210 18l82 19z" fill="#e7c27a" stroke="#79493a" strokeWidth="1.5" strokeLinejoin="round" />
      {[0, 1, 2, 3].map(i => {
        const phase = spin + i * Math.PI / 2
        const x = 210 + Math.cos(phase) * 92
        const y = 70 + Math.sin(phase) * 7
        return <g key={i} transform={`translate(${x} ${y})`}>
          <path d="M0-14v18" stroke="#b87e42" />
          <Emoji id="1F3A0" x={0} y={-2} size={28} flip={Math.sin(phase) < 0} />
        </g>
      })}
      {/* 노란 표식과 구슬 */}
      <Sprite name="ball_yellow" x={292} y={82} w={8} />
      {known.includes('level') && <>
        <Sprite name="ball_blue" x={150} y={81} w={7} />
        <Sprite name="ball_blue" x={206} y={81} w={7} />
        <Sprite name="ball_blue" x={268} y={81} w={7} />
      </>}
    </g>
  </>
}

// 사파리: 직접 그린 투어 차량, 동물 구역, 운반 벨트. 평소에도 동물과 구름이 조금씩 움직인다(CSS)
// 언덕 길: 평지에서 부드럽게 올라가 동물 구역 쪽 고원으로 이어진다. 값은 길 표면의 높이
const hillY = (x) => {
  if (x <= 116) return 99
  if (x <= 270) { const u = (x - 116) / 154; return 99 - 47 * u * u * (3 - 2 * u) }
  return 52 - 6 * (x - 270) / 124
}
const HILL_PTS = Array.from({ length: 251 }, (_, i) => [-40 + i * 2, hillY(-40 + i * 2)]) // 화면 밖까지 이어진다
const HILL_LEN = HILL_PTS.slice(1).reduce((acc, [x, y], i) => [...acc, acc[i] + Math.hypot(x - HILL_PTS[i][0], y - HILL_PTS[i][1])], [0])
const HILL_D = 'M' + HILL_PTS.map(([x, y]) => `${x} ${y.toFixed(2)}`).join(' L')
// 차가 움직이는 구간: x 60에서 출발해 x 372(동물 구역 앞)에 도착한다
const hillAt = (x) => HILL_LEN[Math.round((x + 40) / 2)] / HILL_LEN.at(-1)
const CAR_FROM = hillAt(60)
const CAR_TO = hillAt(372)
const SAFARI_VIEWS = ['rear', 'battery', 'tire', 'weight', 'log']
const easeInOut = (t) => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2
// 길이 기준으로 길 위의 위치와 기울기를 구한다
function alongHill(s) {
  const total = HILL_LEN.at(-1)
  const d = clamp(s) * total
  let i = HILL_LEN.findIndex(length => length >= d)
  i = Math.max(1, i < 0 ? HILL_LEN.length - 1 : i)
  const [x0, y0] = HILL_PTS[i - 1], [x1, y1] = HILL_PTS[i]
  const f = (d - HILL_LEN[i - 1]) / ((HILL_LEN[i] - HILL_LEN[i - 1]) || 1)
  return { x: x0 + (x1 - x0) * f, y: y0 + (y1 - y0) * f, angle: Math.atan2(y1 - y0, x1 - x0) * 180 / Math.PI, dist: d }
}
// 언덕 땅과 흙길
function SafariHill() {
  const ground = `${HILL_D} L460 124 L-40 124 Z`
  return <g>
    <defs>
      <linearGradient id="sf-ground" x1="0" y1="40" x2="0" y2="124" gradientUnits="userSpaceOnUse">
        <stop offset="0" stopColor="#3f9f5c" />
        <stop offset=".72" stopColor="#3a9d5d" stopOpacity=".85" />
        <stop offset="1" stopColor="#3a9d5d" stopOpacity="0" />
      </linearGradient>
    </defs>
    <path d={ground} fill="url(#sf-ground)" />
    {/* 비탈면의 흙과 돌, 풀 */}
    <path d="M150 104 Q190 92 236 72 Q250 70 262 66 L270 82 Q230 96 170 112 Z" fill="#7a5a3c" opacity=".22" />
    {[[176, 104, 3], [214, 96, 2.4], [246, 86, 2.8], [300, 70, 2.2], [340, 74, 3]].map(([cx, cy, r]) => <ellipse key={cx} cx={cx} cy={cy} rx={r * 1.4} ry={r} fill="#9a917f" stroke="#6b6457" strokeWidth=".5" />)}
    {[[62, 112], [128, 111], [196, 108], [282, 92], [366, 86]].map(([x, y]) => <path key={x} d={`M${x} ${y} l2 -5 l1.5 5 l2 -6 l1.5 6`} stroke="#1f7a43" strokeWidth="1.1" fill="none" strokeLinecap="round" />)}
    {/* 흙길: 아래 그림자, 길 면, 바퀴 자국 */}
    <path d={HILL_D} transform="translate(0 4.6)" stroke="#6e5034" strokeWidth="6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    <path d={HILL_D} transform="translate(0 2.6)" stroke="#d8bd8a" strokeWidth="5.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    <path d={HILL_D} transform="translate(0 1.6)" stroke="#b89a68" strokeWidth=".7" strokeDasharray="5 3" fill="none" opacity=".8" />
    <path d={HILL_D} transform="translate(0 3.8)" stroke="#b89a68" strokeWidth=".7" strokeDasharray="4 4" fill="none" opacity=".7" />
    <path d={HILL_D} stroke="#f2e4c2" strokeWidth=".9" fill="none" />
  </g>
}
// 무거우면 평지는 달리지만 오르막 중간에서 멈추고 조금 뒤로 밀린다. 멈춘 동안 바퀴는 돌지 않는다(헛돌지 않음)
function safariDrive(t, heavy) {
  if (!heavy) return { s: easeInOut(t), shake: 0, strain: t < 1 ? .35 : 0 }
  if (t < .6) return { s: .46 * (1 - (1 - t / .6) ** 2), shake: 0, strain: .3 + t }
  if (t < .84) return { s: .46, shake: Math.sin(t * 160) * .9, strain: 1 }
  return { s: .46 - .045 * easeOut((t - .84) / .16), shake: 0, strain: .4 }
}

// 사파리 투어 지프(직접 그림). 바퀴 바닥이 (0, 0), 오른쪽을 본다. sag만큼 차체 뒤쪽이 내려앉는다
function TourCar({ x, y, angle = 0, wheel = 0, sag = 0, shake = 0, cargo = false, num = 3, scale = 1, puff = 0, phase = 0 }) {
  const Wheel = ({ cx }) => <g transform={`translate(${cx} -6)`}>
    <circle r="6" fill="#23262d" />
    <circle r="3.3" fill="#c9c3b3" stroke="#6b6457" strokeWidth=".5" />
    <g transform={`rotate(${wheel})`}>
      {[0, 72, 144, 216, 288].map(a => <circle key={a} cx={2.1 * Math.cos(a * Math.PI / 180)} cy={2.1 * Math.sin(a * Math.PI / 180)} r=".55" fill="#6b6457" />)}
    </g>
    <circle r="1" fill="#6b6457" />
  </g>
  return <g transform={`translate(${x} ${y}) rotate(${angle}) scale(${scale})`}>
    <g transform={`translate(${shake} ${-Math.abs(shake) * .4})`}>
      <ellipse cx="0" cy=".4" rx="25" ry="1.8" fill="#000" opacity=".18" />
      {puff > 0 && [0, 1, 2].map(i => {
        const k = (phase * 5 + i / 3) % 1
        return <circle key={i} cx={-29 - k * 13} cy={-9 - k * 9} r={1.4 + k * 4.2} fill="#d9d4ca" opacity={(1 - k) * .75 * puff} />
      })}
      <g transform={`rotate(${-sag} 15 -6)`}>
        {/* 뒤 스페어타이어 */}
        <circle cx="-27" cy="-15" r="4.6" fill="#23262d" />
        <circle cx="-27" cy="-15" r="2.3" fill="#c9c3b3" />
        {cargo && <g>
          <Crate x={-25} y={-27.5} />
          <Crate x={-17.5} y={-27.5} />
          <Crate x={-21.5} y={-35.5} />
        </g>}
        {/* 차양 기둥과 앞유리 */}
        <path d="M-14 -19.5 V-31 M-1 -19.5 V-31" stroke="#3d4a2c" strokeWidth="1.5" strokeLinecap="round" />
        <path d="M9.5 -19.5 L12.6 -31.4 L14.6 -31.4 L11.6 -19.5 Z" fill="#cfe9f2" stroke="#3d4a2c" strokeWidth="1" strokeLinejoin="round" />
        {/* 운전사 */}
        <rect x="-.5" y="-26" width="2.6" height="7" rx="1" fill="#6e5a3e" />
        <circle cx="5" cy="-23.6" r="2.6" fill="#a8744a" />
        <path d="M1.8 -25.4 Q5 -28.6 8.2 -25.4 Z" fill="#e9dcb6" stroke="#8a7a52" strokeWidth=".4" />
        <path d="M5.5 -21 L9 -19.5" stroke="#2b5a7a" strokeWidth="2" strokeLinecap="round" />
        {/* 줄무늬 차양 */}
        <rect x="-16.5" y="-34" width="32" height="3.2" rx="1.4" fill="#4f6b3a" />
        {Array.from({ length: 9 }, (_, i) => <path key={i} d={`M${-16 + i * 3.6} -30.8 a1.8 1.8 0 0 0 3.6 0 Z`} fill={i % 2 ? '#4f6b3a' : '#efe3bd'} />)}
        {/* 차체: 휠하우스가 파인 옆모습 */}
        <path d="M-26 -8 V-17 Q-26 -19.5 -23.5 -19.5 H23 Q26.5 -19.5 26.5 -16 V-8 H22.5 A7.5 7.5 0 0 0 7.5 -8 H-7.5 A7.5 7.5 0 0 0 -22.5 -8 Z"
          fill="#d8b25c" stroke={ink} strokeWidth="1" strokeLinejoin="round" />
        <path d="M-25.6 -17.2 H26" stroke="#f0d892" strokeWidth="1" opacity=".9" />
        <path d="M-26 -11.2 H-22.8 M-7.2 -11.2 H7.2 M22.8 -11.2 H26.5" stroke="#6b7f3a" strokeWidth="2.2" />
        <path d="M-6 -19.5 V-9 M8.5 -19.5 V-9" stroke="#9a7a3a" strokeWidth=".7" />
        <circle cx="1.2" cy="-14.6" r="3.8" fill="#fffaf0" stroke={ink} strokeWidth=".7" />
        <text x="1.2" y="-12.7" textAnchor="middle" fontSize="5.4" fontWeight="900" fill={ink}>{num}</text>
        {/* 보닛, 전조등, 범퍼 */}
        <path d="M12 -19.5 H25" stroke="#b8923f" strokeWidth=".8" />
        <rect x="24.4" y="-18.2" width="2.4" height="6" rx=".8" fill="#4a4a3a" />
        <circle cx="25.4" cy="-16.2" r="1.5" fill="#ffe9a8" stroke={ink} strokeWidth=".4" />
        <rect x="23.5" y="-9.8" width="5.6" height="2.6" rx="1.2" fill="#555b63" />
        <rect x="-28.6" y="-9.8" width="4.6" height="2.6" rx="1.2" fill="#555b63" />
      </g>
      <Wheel cx={-15} /><Wheel cx={15} />
    </g>
  </g>
}
// 먹이 상자: 나무 상자 위에 당근 잎
function Crate({ x, y, size = 8 }) {
  return <g transform={`translate(${x} ${y}) scale(${size / 8})`}>
    <rect width="8" height="8" rx="1" fill="#b27a45" stroke="#5f3f22" strokeWidth=".7" />
    <path d="M0 2.7H8M0 5.3H8" stroke="#5f3f22" strokeWidth=".45" opacity=".7" />
    <path d="M3 0 Q2.4 -2.6 1.4 -3 M4 0 Q4.2 -3 5 -3.4 M5 0 Q6 -2 7 -2.2" stroke="#4f8a3a" strokeWidth=".9" fill="none" strokeLinecap="round" />
  </g>
}
// 동물 구역의 기린과 코끼리. happy(0~1)면 깡충 뛰고 하트가 오른다
function Animals({ happy = 0, eating = false }) {
  const hop = happy > 0 ? Math.abs(Math.sin(happy * Math.PI * 4)) * 4 * (1 - happy * .3) : 0
  return <g>
    <g transform={`translate(0 ${-hop})`}>
      {/* 기린 */}
      <g className="sf-sway" style={{ transformOrigin: '338px 36px' }}>
        <path d="M336 37 L341 14 L346 15 L342 38 Z" fill="#e8b84a" stroke={ink} strokeWidth=".8" strokeLinejoin="round" />
        <circle cx="340" cy="23" r="1.2" fill="#a8692c" /><circle cx="343" cy="30" r="1.3" fill="#a8692c" />
        <g transform={eating ? 'rotate(18 344 14)' : undefined}>
          <ellipse cx="346" cy="12.5" rx="5.2" ry="3" fill="#e8b84a" stroke={ink} strokeWidth=".8" />
          <path d="M342.5 9.5 V7 M345 9 V6.6" stroke={ink} strokeWidth=".9" strokeLinecap="round" />
          <circle cx="347" cy="11.6" r=".8" fill={ink} />
        </g>
      </g>
      <ellipse cx="333" cy="41" rx="9.5" ry="5.5" fill="#e8b84a" stroke={ink} strokeWidth=".8" />
      <circle cx="330" cy="40" r="1.5" fill="#a8692c" /><circle cx="336" cy="42" r="1.4" fill="#a8692c" />
      <path d="M326 45 V54 M329 46 V54 M337 46 V54 M340 45 V54" stroke="#c9963a" strokeWidth="1.6" strokeLinecap="round" />
    </g>
    <g transform={`translate(0 ${-hop * .6})`}>
      {/* 코끼리 */}
      <ellipse cx="387" cy="40" rx="12" ry="8.5" fill="#9aa3ad" stroke={ink} strokeWidth=".8" />
      <path d="M379 46 V54 M384 47 V54 M391 47 V54 M395 46 V54" stroke="#7d8690" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="373" cy="37" r="6.5" fill="#9aa3ad" stroke={ink} strokeWidth=".8" />
      <g className="sf-ear" style={{ transformOrigin: '377px 36px' }}>
        <ellipse cx="379" cy="36.5" rx="4" ry="5.5" fill="#b4bcc5" stroke={ink} strokeWidth=".7" />
      </g>
      <g className={eating ? undefined : 'sf-trunk'} style={{ transformOrigin: '368px 39px' }}>
        <path d={eating ? 'M368 39 Q362 40 362 34' : 'M368 39 Q364 44 366 50'} stroke="#9aa3ad" strokeWidth="3" fill="none" strokeLinecap="round" />
      </g>
      <circle cx="371" cy="35" r=".9" fill={ink} />
    </g>
    {happy > 0 && [0, 1, 2, 3].map(i => {
      const k = clamp(happy * 1.4 - i * .18)
      return k > 0 && k < 1 && <text key={i} x={330 + i * 16} y={30 - k * 24} fontSize="8" opacity={1 - k} textAnchor="middle">❤️</text>
    })}
  </g>
}
// 먹이 운반 벨트(직접 그림): 다리와 프레임, 양 끝 롤러. offset만큼 벨트 면과 롤러가 돈다
function SafariBelt({ x, y, width, offset = 0, toZone = true, arrows = true }) {
  const legs = Array.from({ length: Math.floor(width / 52) + 1 }, (_, i) => x + 10 + i * ((width - 20) / Math.floor(width / 52)))
  const roll = -offset * 18
  return <g>
    {legs.map(lx => <g key={lx}>
      <path d={`M${lx} ${y + 9} L${lx - 3} ${y + 19} M${lx} ${y + 9} L${lx + 3} ${y + 19}`} stroke="#4b5159" strokeWidth="1.6" strokeLinecap="round" />
    </g>)}
    <ellipse cx={x + width / 2} cy={y + 20} rx={width / 2 + 6} ry="2" fill="#000" opacity=".12" />
    {/* 벨트 몸체: 위 벨트 면, 옆 프레임 */}
    <rect x={x} y={y} width={width} height="10" rx="5" fill="#2b2f36" />
    <line x1={x + 4} y1={y + 1.6} x2={x + width - 4} y2={y + 1.6} stroke="#5d646e" strokeWidth="2.2" strokeDasharray="1.6 4.4" strokeDashoffset={offset} />
    <rect x={x + 3} y={y + 3.4} width={width - 6} height="5.2" rx="2.6" fill="#8b949e" stroke="#4b5159" strokeWidth=".7" />
    <line x1={x + 6} y1={y + 4.4} x2={x + width - 6} y2={y + 4.4} stroke="#c9d0d7" strokeWidth=".7" />
    {arrows && Array.from({ length: 6 }, (_, i) => {
      const cx = x + 30 + i * ((width - 60) / 5)
      return <path key={i} d={toZone ? `M${cx - 2} ${y + 4.4} l3 1.6 l-3 1.6` : `M${cx + 2} ${y + 4.4} l-3 1.6 l3 1.6`} stroke="#ffd166" strokeWidth="1.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    })}
    {/* 양 끝 롤러 */}
    {[x + 5, x + width - 5].map(cx => <g key={cx} transform={`translate(${cx} ${y + 5})`}>
      <circle r="5.4" fill="#b9c1c9" stroke="#3a3f46" strokeWidth="1" />
      <g transform={`rotate(${roll})`}><path d="M-3.4 0 H3.4 M0 -3.4 V3.4" stroke="#5d646e" strokeWidth="1.1" /></g>
      <circle r="1.2" fill="#3a3f46" />
    </g>)}
  </g>
}

function Safari({ settings, trial, inspected, field, known, progress }) {
  const heavy = settings.cargo === 0
  const kind = trial?.kind
  const hillTest = kind === 'run' || (kind === 'test' && trial.index === 0)
  const beltTest = kind === 'test' && trial.index === 1
  const t = hillTest ? progress : 0
  const drive = safariDrive(t, heavy)
  const pos = alongHill(CAR_FROM + drive.s * (CAR_TO - CAR_FROM))
  const wheel = pos.dist / 6 * 180 / Math.PI
  const arrived = hillTest && !heavy && progress >= .98
  // 짐칸은 열어 봐야 보이고, 차체가 내려앉은 것은 옆에서 봐야 보인다
  const showCargo = heavy && (!field || known.includes('cargo') || known.includes('weight'))
  const showSag = heavy && (!field || known.includes('rear'))
  // 배달 시험: 동물 구역 쪽이면 상자가 먹이통까지 가고, 출발 쪽이면 반대로 가서 떨어진다
  const toZone = settings.direction === 1
  const bt = beltTest ? progress : 0
  const boxX = toZone ? 72 + 296 * clamp(bt / .8) : 72 - 26 * clamp(bt / .35)
  const fall = !toZone && bt > .35 ? easeOut(clamp((bt - .35) / .4)) : 0
  const fed = beltTest && toZone && bt >= .8
  const beltOffset = beltTest ? (toZone ? -1 : 1) * progress * 260 : 0
  const happy = arrived ? clamp((progress - .9) * 10) * .99 : fed ? clamp((bt - .8) / .2) : 0
  const view = field && SAFARI_VIEWS.includes(inspected) ? inspected : null
  const p = kind === view ? progress : 1
  return <>
    <g className="sf-cloud"><Sprite name="cloud1" x={190} y={2} w={30} opacity={.85} /></g>
    <g className="sf-bird"><path d="M0 0 Q3 -3 6 0 Q9 -3 12 0" stroke={ink} strokeWidth="1" fill="none" transform="translate(60 22)" /></g>
    <Caption x={82} y={27}>투어 차량 노선</Caption>
    <Caption x={292} y={14} color={mint}>동물 구역</Caption>
    <Animals happy={happy} eating={fed} />
    {[300, 330, 360, 390].map(x => <Sprite key={x} name="fence" x={x} y={38} w={30} />)}
    <SafariHill />
    {/* 먹이통: 벨트 끝 */}
    <path d="M370 121 H406 L402 136 H374 Z" fill="#8a5a3a" stroke="#4a3020" strokeWidth="1" />
    <path d="M370 126 H406 M372 131 H404" stroke="#6b4428" strokeWidth=".8" />
    <path d="M373 121 Q388 113 403 121" fill="#e3c66e" opacity={fed || !field ? 1 : .55} />
    <SafariBelt x={52} y={124} width={314} offset={beltOffset} toZone={toZone} arrows={!field || known.includes('cargo')} />
    {!heavy && !(fed && bt > .86) && <g transform={`translate(${boxX} ${118 + fall * 40}) rotate(${-fall * 80})`} opacity={1 - fall}>
      <Crate x={-6} y={-6} size={12} />
    </g>}
    <TourCar x={pos.x} y={pos.y} angle={pos.angle} wheel={wheel} shake={drive.shake} cargo={showCargo}
      sag={showSag ? 5 : 0} puff={hillTest && progress < 1 ? drive.strain : 0} phase={progress} />
    {hillTest && heavy && progress > .62 && progress < .9 && <text x={pos.x + 4} y={pos.y - 40} textAnchor="middle" fontSize="10" fontWeight="900" fill={coral}
      opacity={.5 + .5 * Math.abs(Math.sin(progress * 40))}>끼익…</text>}
    {arrived && <text x={pos.x} y={pos.y - 42} textAnchor="middle" fontSize="10" fontWeight="900" fill={mint}>도착!</text>}
    <Caption x={210} y={150}>먹이 전용 운반 벨트</Caption>
    {view && <SafariView view={view} p={p} />}
  </>
}

// 단서 확대 화면. 결과를 글로 쓰지 않고 그림과 움직임으로 보여 준다
function SafariView({ view, p }) {
  const e = easeOut(p)
  const cars = [[1, 145], [2, 210], [3, 275]]
  if (view === 'rear') return <Panel>
    <Label x={210} y={22}>옆에서 본 세 차</Label>
    <line x1="108" y1={100} x2={108 + 204 * Math.min(1, p * 1.5)} y2={100} stroke="#8a8170" strokeWidth="1.2" strokeDasharray="5 4" />
    <line x1="110" y1="121" x2="310" y2="121" stroke="#8a8170" strokeWidth="2" />
    {cars.map(([num, x]) => <TourCar key={num} x={x} y={121} num={num} scale={1.08} sag={num === 3 ? 6 * e : 0} />)}
    {cars.map(([num, x]) => <Label key={num} x={x} y={140}>{num}호차</Label>)}
  </Panel>
  if (view === 'battery') return <Panel>
    <Label x={210} y={22}>배터리 눈금</Label>
    {cars.map(([num, x]) => <g key={num}>
      <rect x={x - 26} y="52" width="48" height="34" rx="5" fill="#fff" stroke={ink} strokeWidth="1.6" />
      <rect x={x + 22} y="62" width="5" height="14" rx="1.5" fill={ink} />
      {[0, 1, 2, 3, 4].map(i => <rect key={i} x={x - 22 + i * 8.6} y="57" width="7" height="24" rx="1.5" fill={mint}
        opacity={e * 5 > i + .5 && i < 4 ? 1 : .12} />)}
      <Label x={x} y={106}>{num}호차</Label>
    </g>)}
  </Panel>
  if (view === 'tire') return <Panel>
    <Label x={210} y={22}>바퀴 공기압</Label>
    {cars.map(([num, x]) => <g key={num}>
      <Gauge cx={x} cy={72} value={30} p={p} />
      <Label x={x} y={124}>{num}호차</Label>
    </g>)}
  </Panel>
  if (view === 'weight') {
    const values = [80, 75, 210]
    const base = 122
    const limitY = base - 120 * .4
    return <Panel>
      <Label x={210} y={22}>짐칸 무게</Label>
      <line x1="118" y1={base} x2="304" y2={base} stroke={ink} strokeWidth="1.5" />
      <line x1="118" y1={limitY} x2="304" y2={limitY} stroke={coral} strokeWidth="1.2" strokeDasharray="5 4" opacity={e} />
      <Label x={128} y={limitY - 4} color={coral} size={8}>기준</Label>
      {cars.map(([num, x], i) => {
        const k = easeOut(clamp((p - i * .22) / .5))
        const h = values[i] * .4 * k
        const over = values[i] > 120
        return <g key={num}>
          <rect x={x - 15} y={base - h} width="30" height={h} rx="3" fill={over && k > .6 ? coral : '#c9a86a'} />
          {k > .9 && <text x={x} y={base - h - 5} textAnchor="middle" fontSize="10" fontWeight="800" fill={over ? coral : ink}>{values[i]}kg</text>}
          <Label x={x} y={140}>{num}호차</Label>
        </g>
      })}
    </Panel>
  }
  if (view === 'log') {
    const riders = [6, 6, 2]
    return <Panel>
      <g transform={`translate(0 ${(1 - e) * 14})`} opacity={e}>
        <rect x="130" y="14" width="160" height="130" rx="6" fill="#fff" stroke={ink} strokeWidth="1.5" />
        <rect x="130" y="14" width="160" height="20" rx="6" fill="#f0e3c4" />
        <text x="210" y="28" textAnchor="middle" fontSize="10" fontWeight="800" fill={ink}>차량별 승객 기록</text>
        {riders.map((count, row) => <g key={row} transform={`translate(0 ${54 + row * 30})`}>
          <text x="142" y="4" fontSize="10" fontWeight="800" fill={ink}>{row + 1}호차</text>
          {Array.from({ length: count }, (_, i) => <g key={i} opacity={p * 8 > row * 2 + i * .4 ? 1 : 0} transform={`translate(${184 + i * 15} 0)`}>
            <circle cx="0" cy="-3" r="3" fill="#7d6a52" />
            <path d="M-4.5 7 Q0 -1 4.5 7 Z" fill="#7d6a52" />
          </g>)}
        </g>)}
      </g>
    </Panel>
  }
  return null
}

function Viking({ settings, trial, field, known, progress }) {
  const spins = trial && trial.kind !== 'kids' && trial.index !== 0
  const imbalance = settings.side === 1 ? 2 - settings.mass : 2 + settings.mass
  const swing = trial ? Math.sin(progress * Math.PI * (trial.ok ? 2 : 1.3)) * 26 : 0
  const shake = spins && imbalance !== 0 && progress > .6 && progress < .94 ? Math.sin(progress * 125) * 7 : 0
  const rotation = spins ? progress * (trial.ok ? 360 : 130) + shake : 0
  // 좌석 밑 상자(교체 부품)는 직접 살펴봐야 보인다
  const showPart = !field || known.includes('npc')
  return <>
    <path d="M117 136 174 29h72l57 107" fill="none" stroke="#75a797" strokeWidth="9" strokeLinejoin="round" />
    <g transform={`rotate(${swing} 210 32)`}>
      <path d="M210 32v64" stroke={gold} strokeWidth="8" strokeLinecap="round" />
      <g transform={`translate(210 105) rotate(${rotation})`}>
        <Sprite name="industrial_067" x={-34} y={-34} w={68} />
        {Array.from({ length: 8 }, (_, i) => {
          const a = i * Math.PI / 4 - 1.18
          return <g key={i} transform={`translate(${Math.cos(a) * 26} ${Math.sin(a) * 26})`}>
            <Sprite name="ball_red" x={-4} y={-5} w={8} />
            <text y="2.6" textAnchor="middle" fontSize="6" fontWeight="700" fill="#fff">{i + 1}</text>
          </g>
        })}
        {showPart && <Emoji id="1F50B" x={12} y={-9} size={18} />}
        {settings.mass > 0 && <Sprite name="industrial_057" x={(settings.side ? -15 : 15) - (4 + settings.mass * 2) / 2} y={8 - (4 + settings.mass * 2) / 2} w={4 + settings.mass * 2} />}
      </g>
    </g>
    <circle cx="210" cy="32" r="9" fill="#f3d28c" stroke={ink} strokeWidth="3" />
    {field && known.includes('weight') && <Caption x={64} y={104} color={coral}>1~4번 쪽 120kg</Caption>}
    {field && known.includes('weight') && <Caption x={356} y={104} color={mint}>5~8번 쪽 80kg</Caption>}
    {!field && <Caption x={353} y={104} color={gold}>{settings.mass ? `균형추 ${settings.mass}칸` : '균형추 없음'}</Caption>}
    {trial && <Caption x={210} y={150}>{trial.kind === 'kids' || trial.index === 0 ? '어린이 모드, 팔만 움직임' : '스릴 모드, 팔과 원판'}</Caption>}
  </>
}

function Coaster({ settings, trial, field, known, progress }) {
  const compare = field && trial?.kind === 'run'
  const evening = compare ? progress >= .5 : trial?.index === 1 || field
  const moving = compare ? (progress < .5 ? progress * 2 : (progress - .5) * 2) : progress
  const dusty = field ? evening : !settings.clean || (evening && settings.screen !== 1)
  const track = [[25, 89], [74, 55], [107, 61], [154, 111], [211, 116], [268, 91], [316, 44], [348, 45], [392, 90]]
  const [x, y] = positionOn(track, moving * (dusty ? .65 : 1))
  // 하얀 가루와 바람 방향은 레일을 직접 점검해야 보인다
  const seenDust = !field || known.includes('rail')
  return <>
    <RepairSet id="coaster" dusk={evening} />
    <Caption x={60} y={22}>{evening ? '저녁 운행' : '아침 운행'}</Caption>
    {/* 솜사탕 가게 */}
    <Sprite name="curtain_straight" x={124} y={50} w={40} h={12} />
    <Emoji id="1F36D" x={144} y={72} size={20} />
    {track.filter((_, i) => i % 2).map(([x, y]) => <g key={x}>
      <rect x={x - 3.5} y={y + 12} width="7" height={124 - y} rx="2" fill="#4f7a6f" stroke="#2f4a43" strokeWidth="1" />
      <rect x={x - 3.5} y={y + 12} width="2.2" height={124 - y} fill="#8fb5aa" opacity=".6" />
    </g>)}
    <Rail points={track} />
    {dusty && seenDust && [0, 1, 2, 3, 4, 5, 6].map((i) => <circle key={i} cx={215 + i * 8} cy={117 - i * 4} r={i % 2 ? 2 : 3} fill="#fff" stroke="#c9b9a0" strokeWidth=".6" />)}
    {settings.screen !== 0 && <Sprite name="fence" x={settings.screen === 1 ? 240 : 341} y={34} w={24} />}
    {seenDust && evening && <path d="M161 66h74l-9-6m9 6-9 6" fill="none" stroke={coral} strokeDasharray="4 3" />}
    <g transform={`translate(${x} ${y})`}>
      <Emoji id="1F683" x={0} y={-2} size={30} />
    </g>
    <Caption x={275} y={151} color={dusty && seenDust ? coral : mint}>{dusty && seenDust ? '하얀 가루가 묻은 구간' : '마지막 언덕'}</Caption>
  </>
}

function Sign({ settings, trial, inspected, field, known, progress }) {
  const night = trial ? (field ? progress >= .45 : trial.index === 1) : inspected === 'wire'
  const lit = night && settings.wire !== 2
  const overload = lit && settings.wire === 0
  const flicker = overload && (progress === 1 || Math.floor(progress * 8) % 2 === 0)
  // 전선이 어디로 이어지는지는 3번 줄 전선을 따라가 봐야 보인다
  const traced = !field || known.includes('wire')
  return <>
    <RepairSet id="sign" dusk={night} />
    <rect x="32" y="17" width="214" height="116" rx="12" fill={night ? '#10292e' : '#31584d'} stroke="#719d8e" />
    {['도로랜드 축제', '퍼레이드 안내', flicker ? '■ ░ ■' : '오후 6시 개막'].map((line, i) => <g key={i}>
      <rect x="47" y={30 + i * 31} width="184" height="25" rx="5" fill={i === 2 && overload ? '#753e3c' : '#21493f'} />
      <Caption x={139} y={47 + i * 31} color={i === 2 && overload ? '#ffc5a2' : '#f9dda2'}>{line}</Caption>
    </g>)}
    {traced && <Cable d={settings.wire === 0 ? 'M246 107h53V67h75' : 'M274 128h34V67h66'} color={overload ? '#e0644f' : '#5fb487'} off={settings.wire === 2} />}
    {traced && <Emoji id="1F50C" x={settings.wire === 0 ? 262 : 290} y={settings.wire === 0 ? 107 : 128} size={16} />}
    {[311, 338, 365].map(x => <Sprite key={x} name={lit ? 'industrial_040' : 'industrial_039'} x={x - 9} y={58} w={18} opacity={lit ? 1 : .45} />)}
    <Caption x={337} y={43}>{night ? '밤, 장식 조명' : '낮, 안내 표시'}</Caption>
    {traced && <Caption x={336} y={109} color={overload ? coral : mint}>{field ? '갈라진 전선 → 장식 조명' : ['3번 줄과 전선 함께 씀', '장식 전원 따로', '장식 전원 꺼짐'][settings.wire]}</Caption>}
  </>
}

function Parade({ settings, trial, inspected, field, known, progress }) {
  const routeTest = trial?.index === 1 || inspected === 'route'
  const [x, y] = positionOn(
    settings.route ? [[44, 101], [153, 111], [235, 111], [324, 90]] : [[44, 101], [128, 101], [216, 75], [324, 75]],
    progress * (routeTest ? settings.route ? 1 : .65 : settings.load && settings.balance ? 1 : .52),
  )
  const seen = (id) => !field || known.includes(id)
  const view = field && PARADE_VIEWS.includes(inspected) ? inspected : null
  const vp = trial?.kind === view ? progress : 1
  return <>
    <Road d="M125 114h127l82-18" width={9} planned={!settings.route} />
    <Road d="M35 112h89l93-26h122" width={11} />
    <Emoji id="1F3AA" x={352} y={52} size={62} />
    {[329, 351, 376].map((lamp, index) => {
      const on = settings.power || Math.floor(progress * 16 + index) % 3 === 0
      return <Sprite key={lamp} name={on ? 'industrial_040' : 'industrial_039'} x={lamp - 7} y={14} w={14} opacity={on ? 1 : .45} />
    })}
    <Caption x={351} y={92} color={ink}>축제 무대</Caption>
    {!settings.route && seen('route') && <Emoji id="1F6A7" x={248} y={72} size={22} />}
    <Truck point={[x, y]} cargo={!settings.load && seen('load')} tilt={!settings.balance ? -8 : 0} />
    {[0, 1, 2].map(i => {
      const dx = settings.balance ? (i - 1) * 15 : -19 - i * 10
      return <g key={i}><path d={`M${x - 6} ${y - 14}l${dx + 6} -21`} stroke={mint} />
        <Emoji id="1F388" x={x + dx} y={y - 40 - i % 2 * 5} size={20} /></g>
    })}
    {!field && <Caption x={105} y={142} color={settings.load && settings.balance ? mint : coral}>{settings.load ? '짐 따로 운반' : '짐과 장식을 차에 실음'}</Caption>}
    {!field && <Caption x={317} y={142} color={settings.route ? mint : coral}>{settings.route ? '우회로 연결' : '길 한가운데 무대 기둥'}</Caption>}
    {view && <ParadeView view={view} p={vp} settings={settings} />}
  </>
}

function Delivery({ settings, trial, field, known, progress }) {
  const emptyTest = trial?.index === 0
  const stop = settings.direction ? settings.clear ? 1 : .83 : .46
  const rollers = !field || known.includes('roller')
  const blocked = !settings.clear && (!field || known.includes('obstacle'))
  return <>
    <Caption x={103} y={43}>첫 번째 롤러</Caption>
    <Caption x={243} y={43} color={rollers && !settings.direction ? coral : ink}>두 번째 롤러</Caption>
    <Belt x={27} y={88} width={144} arrows={rollers} />
    <Belt x={173} y={88} width={153} reverse={!settings.direction} arrows={rollers} />
    <Sprite name="industrial_057" x={334} y={70} w={58} h={40} />
    {blocked && <Sprite name="present_small_orange" x={305} y={74} w={12} />}
    {!emptyTest && <Box x={51 + 311 * progress * stop} y={78} />}
    {emptyTest && <Sprite name="ball_blue" x={46 + 267 * progress * (settings.direction ? 1 : .52)} y={78} w={10} />}
    <Caption x={361} y={133}>{blocked ? '입구에 포장 조각' : '도착 상자'}</Caption>
  </>
}

// 첫 자동차: 오른쪽 뒷바퀴 바람이 빠지면 차가 기울고, 달리는 동안 차의 오른쪽으로 휜다
function Car({ settings, trial, inspected, field, known, progress }) {
  const low = settings.tire !== 2
  const leaky = settings.cap !== 1
  const reverse = trial?.kind === 'floor' // 반대 방향으로 달려 보기
  const longRun = trial?.kind === 'test' && trial.index === 1
  // 오래 달리기 시험에서 뚜껑이 없으면 중간부터 다시 바람이 빠진다
  const leaking = longRun && !low && leaky ? Math.max(0, progress - .45) / .55 : 0
  const drift = (low ? 1 : 0) * progress + leaking * .8
  const x = reverse ? 360 - 300 * progress : 60 + 300 * progress
  // 차의 오른쪽: 오른쪽으로 갈 때는 화면 아래, 왼쪽으로 갈 때는 화면 위
  const y = 104 + (reverse ? -1 : 1) * drift * 26
  const tilt = (low || leaking > .3) ? (reverse ? -4 : 4) : 0
  const showPressure = !field || known.includes('pressure')
  const rear = low ? settings.tire === 0 ? 12 : settings.tire === 1 ? 20 : 40 : leaking > .3 ? 18 : 30
  const view = field && CAR_VIEWS.includes(inspected) ? inspected : null
  const p = trial?.kind === view ? progress : 1
  return <>
    {/* 차고 바닥의 주행 시험 선 */}
    <rect x="20" y="86" width="380" height="44" rx="6" fill="#5f5a52" opacity=".55" />
    <path d="M30 108h360" stroke="#f2e3b5" strokeWidth="2" strokeDasharray="10 8" />
    <g transform={`translate(${x} ${y}) rotate(${tilt})`}>
      <Emoji id="1F699" x={0} y={-6} size={58} flip={!reverse} />
    </g>
    {showPressure && <g>
      <Caption x={330} y={30} color={ink}>바퀴 공기압</Caption>
      {[['앞 왼', 30], ['앞 오', 30], ['뒤 왼', 30], ['뒤 오', rear]].map(([label, value], i) => (
        <g key={label} transform={`translate(${282 + (i % 2) * 52} ${40 + Math.floor(i / 2) * 18})`}>
          <rect width="48" height="15" rx="4" fill={value === 30 ? '#dbe8d6' : '#f6d2c8'} />
          <text x="24" y="11" textAnchor="middle" fontSize="9" fontWeight="700" fill={value === 30 ? mint : coral}>{label} {value}</text>
        </g>
      ))}
    </g>}
    {!field && <Caption x={92} y={30} color={leaky ? coral : mint}>{leaky ? '밸브 뚜껑 없음' : '새 밸브 뚜껑'}</Caption>}
    {trial && !view && <Caption x={210} y={150}>{reverse ? '반대 방향 주행' : longRun ? '오래 달리기' : '직진 주행'}</Caption>}
    {view && <CarView view={view} p={p} rear={rear} leaky={leaky} />}
  </>
}

const PARADE_VIEWS = ['balloon', 'lights', 'load', 'power']
function ParadeView({ view, p, settings }) {
  const e = easeOut(p)
  if (view === 'balloon') {
    // 풍선 장식을 가까이서: 풍선이 한쪽에 몰려 있고 차가 그쪽으로 기운다
    const tilt = settings.balance ? 0 : -12 * e
    const sway = Math.sin(p * Math.PI * 4) * 2
    return <Panel>
      <line x1="112" y1="136" x2="308" y2="136" stroke="#8a8170" strokeWidth="2" />
      <line x1="112" y1="96" x2={112 + 196 * Math.min(1, p * 1.6)} y2="96" stroke="#8a8170" strokeWidth="1.2" strokeDasharray="5 4" />
      <g transform={`rotate(${tilt} 210 130)`}>
        <Emoji id="1F69A" x={214} y={104} size={92} />
        {[0, 1, 2, 3].map(i => {
          const bx = settings.balance ? 168 + i * 28 : 150 + i * 9
          const by = 40 - (i % 2) * 10 + sway
          return <g key={i}>
            <path d={`M${bx} ${by + 9} Q${bx + 4} ${by + 30} ${settings.balance ? bx : 192} 92`} fill="none" stroke={mint} strokeWidth="1.2" />
            <Emoji id="1F388" x={bx} y={by} size={24} />
          </g>
        })}
      </g>
      <Label x={135} y={148}>왼쪽</Label><Label x={285} y={148}>오른쪽</Label>
    </Panel>
  }
  if (view === 'lights') {
    // 무대 조명: 새 장비가 켜질 때마다 기존 조명이 어두워진다
    const pulse = Math.floor(p * 14) % 2 === 0
    return <Panel>
      <Emoji id="1F3AA" x={170} y={92} size={74} />
      {[132, 170, 208].map((x, i) => {
        const on = settings.power || !pulse || i === 1
        return <g key={x}>
          <Sprite name={on ? 'industrial_040' : 'industrial_039'} x={x - 9} y={18} w={18} opacity={on ? 1 : .35} />
          {on && <circle cx={x} cy={36} r="9" fill="#ffe08a" opacity=".35" />}
        </g>
      })}
      <g opacity={.35 + .65 * e}>
        <Emoji id="1F4A1" x={270} y={70} size={34} />
        {!settings.power && pulse && <circle cx="270" cy="70" r="24" fill="#ffe08a" opacity=".45" />}
        <Label x={270} y={102} color={ink}>새 장비</Label>
      </g>
    </Panel>
  }
  if (view === 'load') {
    // 차량 저울: 무게 막대가 기준선을 넘는지, 왼쪽과 오른쪽 무게를 비교
    const total = settings.load ? 1 : 1.5
    const left = settings.balance ? 50 : 70
    const bar = Math.min(1.6, total * e)
    return <Panel>
      <rect x="112" y="18" width="18" height="120" rx="4" fill="#efe7d6" stroke={ink} />
      <rect x="114" y={136 - 74 * bar} width="14" height={74 * bar} rx="3" fill={total > 1 ? coral : mint} />
      <line x1="106" y1="62" x2="136" y2="62" stroke={ink} strokeWidth="1.5" strokeDasharray="3 2" />
      <Label x={150} y={65} color={ink}>기준</Label>
      <Emoji id="1F69A" x={222} y={66} size={60} />
      <rect x="160" y="94" width="124" height="8" rx="3" fill="#8a8170" />
      <rect x="170" y="112" width="104" height="14" rx="4" fill="#efe7d6" stroke={ink} />
      <rect x="171" y="113" width={102 * (left / 100) * e} height="12" rx="3" fill={left > 55 ? coral : mint} />
      <line x1="222" y1="108" x2="222" y2="130" stroke={ink} strokeWidth="1.5" />
      <Label x={180} y={142}>왼쪽</Label><Label x={264} y={142}>오른쪽</Label>
      {p > .85 && <><Label x={196} y={124} color="#fff" size={9}>{left}%</Label><Label x={250} y={124} color={ink} size={9}>{100 - left}%</Label></>}
    </Panel>
  }
  if (view === 'power') {
    // 전선 따라가기: 전기 빛이 흐르는 길. 한 전선이 갈라져 무대 조명과 새 장비로 같이 간다
    const shared = !settings.power
    const main = [[118, 128], [190, 128]]
    const toLamp = [[190, 128], [190, 50], [262, 50]]
    const toNew = [[190, 128], [262, 128]]
    const t = (p * 2) % 1
    const dot = t < .4 ? positionOn(main, t / .4) : positionOn(t < .7 || !shared ? toLamp : toNew, (t < .7 ? (t - .4) / .3 : (t - .7) / .3))
    return <Panel>
      <Emoji id="1F50C" x={112} y={128} size={22} />
      <path d="M118 128H190V50H262" fill="none" stroke="#3b3a36" strokeWidth="3" />
      {shared && <path d="M190 128H262" fill="none" stroke="#3b3a36" strokeWidth="3" opacity={.3 + .7 * e} />}
      <Sprite name={shared && t >= .7 ? 'industrial_039' : 'industrial_040'} x={262} y={40} w={20} opacity={shared && t >= .7 ? .4 : 1} />
      <Label x={272} y={76}>무대 조명</Label>
      {shared && <g opacity={.3 + .7 * e}><Emoji id="1F4A1" x={276} y={128} size={26} /><Label x={276} y={148}>새 장비</Label></g>}
      <circle cx={dot[0]} cy={dot[1]} r="5" fill="#ffd34d" stroke="#e0a800" />
    </Panel>
  }
  return null
}

const CAR_VIEWS = ['look', 'steer', 'battery', 'pressure', 'valve', 'log']
function CarView({ view, p, rear, leaky }) {
  const e = easeOut(p)
  if (view === 'look') return <Panel>
    {/* 차 뒤에서 본 모습: 점선(수평)과 차 지붕을 비교한다 */}
    <line x1="120" y1="61" x2={120 + 180 * Math.min(1, p * 1.6)} y2="61" stroke="#8a8170" strokeWidth="1.5" strokeDasharray="5 4" />
    <line x1="130" y1="137" x2="290" y2="137" stroke="#8a8170" strokeWidth="2" />
    <g transform={`rotate(${5 * e} 210 100)`}>
      <rect x="150" y="62" width="120" height="46" rx="10" fill="#7FB4EA" stroke={ink} strokeWidth="1.5" />
      <rect x="165" y="70" width="90" height="16" rx="4" fill="#dbeefa" />
      <rect x="155" y="92" width="13" height="7" rx="2" fill={coral} />
      <rect x="252" y="92" width="13" height="7" rx="2" fill={coral} />
      <rect x="150" y="103" width="120" height="7" rx="3" fill="#5a6b80" />
    </g>
    <ellipse cx="166" cy="123" rx="13" ry="13" fill="#2b2f3a" />
    <ellipse cx="254" cy={124 + 2.5 * e} rx={13 + 3 * e} ry={13 - 3.5 * e} fill="#2b2f3a" />
    <Label x={166} y={150}>왼쪽</Label><Label x={254} y={150}>오른쪽</Label>
  </Panel>
  if (view === 'steer') {
    const turn = Math.sin(p * Math.PI * 2) * 35
    return <Panel>
      <g transform={`rotate(${turn} 160 82)`}>
        <circle cx="160" cy="82" r="27" fill="none" stroke={ink} strokeWidth="6" />
        <line x1="133" y1="82" x2="187" y2="82" stroke={ink} strokeWidth="4" />
        <line x1="160" y1="82" x2="160" y2="109" stroke={ink} strokeWidth="4" />
        <circle cx="160" cy="82" r="6" fill={ink} />
      </g>
      <rect x="236" y="28" width="66" height="108" rx="14" fill="#7FB4EA" opacity=".35" stroke={ink} />
      <Label x={269} y={20}>앞</Label>
      {[[232, 52], [306, 52]].map(([cx, cy]) => <rect key={cx} x={cx - 4} y={cy - 10} width="8" height="20" rx="2" fill="#2b2f3a" transform={`rotate(${turn * .7} ${cx} ${cy})`} />)}
      {[[232, 112], [306, 112]].map(([cx, cy]) => <rect key={cx} x={cx - 4} y={cy - 10} width="8" height="20" rx="2" fill="#2b2f3a" />)}
    </Panel>
  }
  if (view === 'battery') return <Panel>
    <rect x="160" y="50" width="90" height="54" rx="7" fill="#fff" stroke={ink} strokeWidth="2" />
    <rect x="250" y="66" width="8" height="22" rx="2" fill={ink} />
    {[0, 1, 2, 3, 4].map(i => <rect key={i} x={166 + i * 16.5} y="56" width="13" height="42" rx="2" fill={mint} opacity={e * 5 > i + .5 ? 1 : .12} />)}
  </Panel>
  if (view === 'pressure') return <Panel>
    <rect x="186" y="30" width="48" height="104" rx="12" fill="#7FB4EA" opacity=".35" stroke={ink} />
    <Label x={210} y={22}>앞</Label>
    <Gauge cx={146} cy={50} value={30} p={p} /><Gauge cx={274} cy={50} value={30} p={p} />
    <Gauge cx={146} cy={108} value={30} p={p} /><Gauge cx={274} cy={108} value={rear} p={p} />
  </Panel>
  if (view === 'valve') return <Panel>
    {/* 바퀴를 가까이서: 공기 넣는 곳(밸브) */}
    <circle cx="178" cy="84" r="52" fill="#2b2f3a" />
    <circle cx="178" cy="84" r="31" fill="#9aa3ad" />
    <circle cx="178" cy="84" r="10" fill="#5a6370" />
    <line x1="197" y1="62" x2="212" y2="47" stroke="#c9ced4" strokeWidth="6" strokeLinecap="round" />
    {!leaky && <rect x="208" y="38" width="10" height="10" rx="2" fill={mint} transform="rotate(45 213 43)" />}
    {leaky && [0, 1, 2, 3].map(i => {
      const t = (p * 2.5 + i / 4) % 1
      return <circle key={i} cx={214 + t * 56} cy={45 - t * 24} r={2.5 + t * 7} fill="#cfe8f7" opacity={(1 - t) * .9} />
    })}
    {leaky && <text x="262" y="34" fontSize="12" fontWeight="800" fill={ink} opacity={.45 + .55 * Math.abs(Math.sin(p * 18))}>쉬익…</text>}
    {/* 비교: 다른 바퀴의 밸브 (뚜껑이 끼워져 있다) */}
    <g opacity={e}>
      <circle cx="282" cy="112" r="24" fill="#2b2f3a" />
      <circle cx="282" cy="112" r="14" fill="#9aa3ad" />
      <line x1="291" y1="102" x2="298" y2="95" stroke="#c9ced4" strokeWidth="3.5" strokeLinecap="round" />
      <rect x="295" y="88" width="7" height="7" rx="1.5" fill="#d6a14f" transform="rotate(45 298.5 91.5)" />
      <Label x={282} y={148}>다른 바퀴</Label>
    </g>
  </Panel>
  if (view === 'log') {
    const today = new Date()
    const last = new Date(today.getFullYear() - 1, today.getMonth(), today.getDate())
    const day = (d) => `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}`
    return <Panel>
      <g transform={`translate(0 ${(1 - e) * 18})`} opacity={e}>
        <rect x="140" y="14" width="140" height="130" rx="6" fill="#fff" stroke={ink} strokeWidth="1.5" />
        <rect x="140" y="14" width="140" height="20" rx="6" fill="#f0e3c4" />
        <text x="210" y="28" textAnchor="middle" fontSize="10" fontWeight="800" fill={ink}>자동차 정비 수첩</text>
        <text x="152" y="56" fontSize="9" fill="#6b6457">바퀴 공기 넣은 날</text>
        <text x="152" y="72" fontSize="12" fontWeight="800" fill={ink}>{day(last)}</text>
        <line x1="150" y1="84" x2="270" y2="84" stroke="#e5dccb" />
        <text x="152" y="102" fontSize="9" fill="#6b6457">오늘</text>
        <text x="152" y="118" fontSize="12" fontWeight="800" fill={ink}>{day(today)}</text>
      </g>
    </Panel>
  }
  return null
}

const scenes = { food: Food, carousel: Carousel, safari: Safari, viking: Viking, coaster: Coaster, sign: Sign, parade: Parade, delivery: Delivery, car: Car }
const locations = {
  food: '푸드코트 안쪽 조리대',
  carousel: '회전목마 승강장',
  safari: '사파리 투어 출발점',
  viking: '이클립스 탑승장',
  coaster: '롤러코스터 마지막 언덕',
  sign: '광장 입구 전광판',
  parade: '퍼레이드 리허설 구간',
  delivery: '작업실 포장대',
  car: '마이룸 차고',
}

// zoom: 확대 연출 상태(game/zoomFx.js의 fx). 없으면 그림을 그대로 그린다
export default function RepairScene({ item, settings, trial, inspected, field, known = [], finished = false, stage = false, zoom = null }) {
  const [frame, setFrame] = useState(null)
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const animate = Boolean(trial && !reduceMotion && !finished)

  useEffect(() => {
    if (!animate) return
    let animation
    const step = (now) => {
      const progress = clamp((now - trial.start) / trial.duration)
      setFrame({ trial, progress })
      if (progress < 1) animation = requestAnimationFrame(step)
    }
    animation = requestAnimationFrame(step)
    return () => cancelAnimationFrame(animation)
  }, [animate, trial])

  const Scene = scenes[item.id]
  if (!Scene) return null
  const showBurger = item.id === 'food' && (!field || inspected === 'run' || inspected === 'delay')
  const progress = animate ? frame?.trial === trial ? frame.progress : 0 : trial || showBurger ? 1 : 0
  const testing = trial?.kind === 'test'
  const status = testing ? progress < 1 ? '시험 중' : trial.ok ? '통과' : '재점검'
    : trial && progress < 1 ? '작동 중' : null

  const art = <ZoomLayer zoom={zoom} focus={zoomFocus(item.id, settings, trial, inspected, progress)}>
    {item.id !== 'coaster' && item.id !== 'sign' && <RepairSet id={item.id} />}
    <Scene settings={settings} trial={trial} inspected={inspected} field={field} known={known} progress={progress} />
  </ZoomLayer>
  const caption = <figcaption><span>{locations[item.id]}</span>{status && <b data-failed={testing && progress >= 1 && !trial.ok}>{status}</b>}</figcaption>
  if (stage) return (
    <figure className={`repair-scene repair-scene-stage repair-scene-${item.id}`}>
      <svg className="repair-stage-main" data-dim={zoom?.dim || undefined} viewBox="0 0 420 158" preserveAspectRatio="xMidYMid meet" role="img" aria-label={`${item.district} 장치 작동 그림`}>{art}</svg>
      {caption}
    </figure>
  )
  return (
    <figure className={`repair-scene repair-scene-${item.id}`}>
      <svg viewBox="0 0 420 158" role="img" aria-label={`${item.district} 장치 작동 그림`}>{art}</svg>
      {caption}
    </figure>
  )
}
