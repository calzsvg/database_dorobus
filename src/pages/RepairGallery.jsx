import { useState } from 'react'
import RepairScene from './RepairScene.jsx'
import { FestivalField } from './Repair.jsx'
import { PARADE, REPAIR_CASES, WORKSHOP } from '../game/repairCases.js'
import './repair.css'

// 개발 서버 전용: 고장 수사대 2D 장면을 한 화면에 모아 본다 (#/dev/repair). 그림 손볼 때 확인용.
const initial = (item) => Object.fromEntries(Object.entries(item.controls).map(([id, spec]) => [id, spec.initial]))
const solved = (item) => Object.fromEntries(Object.entries(item.controls).map(([id, spec]) => [id, Array.isArray(spec.target) ? spec.target[0] : spec.target]))

// 사파리 애니메이션 확인용: 단서와 시험을 눌러 장면을 돌려 본다
function SafariLab() {
  const item = REPAIR_CASES.find(candidate => candidate.id === 'safari')
  const [settings, setSettings] = useState({ cargo: 0, direction: 0 })
  const [trial, setTrial] = useState(null)
  const [inspected, setInspected] = useState(null)
  const [live, setLive] = useState(false)
  if (live) return <FestivalField item={item} onClose={() => setLive(false)} />
  const play = (kind, index = null, ms = 3600) => { setInspected(kind); setTrial({ start: performance.now(), duration: ms, ok: true, kind, index }) }
  return <section id="safari-lab">
    <b>사파리 실험실</b>
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '6px 0' }}>
      {['run', 'rear', 'battery', 'tire', 'weight', 'log'].map(id => <button key={id} onClick={() => play(id, null, id === 'run' ? 3600 : 2800)}>{id}</button>)}
      <button onClick={() => setSettings(s => ({ ...s, cargo: s.cargo ? 0 : 1 }))}>상자 {settings.cargo ? '벨트' : '차'}</button>
      <button onClick={() => setSettings(s => ({ ...s, direction: s.direction ? 0 : 1 }))}>방향 {settings.direction ? '동물' : '출발'}</button>
      <button onClick={() => { setInspected(null); play('test', 0) }}>언덕 시험</button>
      <button onClick={() => { setInspected(null); play('test', 1) }}>배달 시험</button>
      <button onClick={() => setLive(true)}>실제 수리 화면</button>
    </div>
    <div style={{ maxWidth: 900 }}><RepairScene item={item} settings={settings} trial={trial} inspected={inspected} field known={item.clueList.map(c => c.id)} /></div>
  </section>
}

export default function RepairGallery() {
  return (
    <main className="repair-page" style={{ padding: 16, display: 'grid', gridTemplateColumns: '1fr', gap: 12 }}>
      <SafariLab />
      {[...REPAIR_CASES, PARADE, WORKSHOP].map((item) => (
        <section key={item.id}>
          <b>{item.id}, {item.title} (조사 전 / 단서 다 본 뒤 / 고친 뒤)</b>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
          <RepairScene item={item} settings={initial(item)} trial={null} field />
          <RepairScene item={item} settings={initial(item)} trial={null} field known={item.clueList.map((clue) => clue.id)} />
          <RepairScene item={item} settings={solved(item)} trial={{ start: 0, duration: 1, ok: true, kind: 'test', index: 0 }} finished />
          </div>
        </section>
      ))}
    </main>
  )
}
