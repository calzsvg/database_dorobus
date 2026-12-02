import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Header from '../components/Header.jsx'
import './growth.css'

// 성장 리포트: 마지막으로 분석된 수리 사건 1건의 축별 결과와 성향 문장, 근거 발화. 서버(server/growth-report.mjs)가 다 만들어 준다.
async function loadReport() {
  try {
    const res = await fetch('/api/growth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: '{}' })
    if (!res.ok) return { error: res.status }
    return { data: await res.json() }
  } catch {
    return { error: 0 }
  }
}

function Bar({ n, d }) {
  const pct = d > 0 ? Math.round((n / d) * 100) : 0
  return <span className="gr-track" aria-hidden="true"><span className="gr-fill" style={{ width: `${pct}%` }} /></span>
}

function AxisRow({ a }) {
  return (
    <li className="gr-axis">
      <div className="gr-axis-name">
        <strong>{a.label}</strong>
        <small>{a.what}</small>
      </div>
      {a.d > 0 ? (
        <div className="gr-axis-val">
          <span className="gr-nd">{a.n}<small>/{a.d}</small></span>
          <Bar n={a.n} d={a.d} />
          {a.missed.length > 0 && (
            <div className="gr-missed">
              <span>확인하지 않은 단서</span>
              {a.missed.map((m) => <em key={m}>{m}</em>)}
            </div>
          )}
        </div>
      ) : (
        <div className="gr-axis-val"><span className="gr-none">이번 사건에서는 기회가 없었어요</span></div>
      )}
    </li>
  )
}

export default function Growth() {
  const navigate = useNavigate()
  const [state, setState] = useState({ loading: true })
  useEffect(() => { loadReport().then((r) => setState({ loading: false, ...r })) }, [])
  const { loading, data, error } = state

  return (
    <div className="page">
      <Header />
      <main className="container gr">
        <button className="link gr-back" onClick={() => navigate('/')}>← 홈으로</button>
        {loading && <p className="gr-msg">리포트를 불러오는 중이에요…</p>}
        {!loading && error !== undefined && (
          <p className="gr-msg">{error === 401 ? '다시 로그인해 주세요.' : '서버에 연결하지 못했어요. 성장 리포트는 서버에 저장된 기록으로 만들어요.'}</p>
        )}
        {data && !data.run && (
          <section className="card gr-empty">
            <span className="eyebrow-s">성장 리포트</span>
            <h1>아직 분석된 수리 기록이 없어요</h1>
            <p>{data.pending > 0
              ? `마친 수리 ${data.pending}건을 분석하고 있어요. 몇 분 뒤에 다시 열어 주세요.`
              : '도로랜드에서 고장 난 차를 끝까지 고치면, 보이드와 나눈 말과 시험 기록으로 리포트가 만들어져요.'}</p>
          </section>
        )}
        {data?.run && <Report data={data} />}
      </main>
    </div>
  )
}

function Report({ data }) {
  const { run, axes, summary, quotes, quarter } = data
  return (
    <>
      <section className="card gr-top">
        <span className="eyebrow-s">성장 리포트 (보호자, 선생님용)</span>
        <h1>{data.name}</h1>
        <p className="gr-meta">
          {data.age != null && <span>만 {data.age}세</span>}
          <span>사건 「{run.title}」</span>
          <span>{run.completedAt} 완료</span>
        </p>
        <p className="gr-headline">{summary.headline ?? '기록이 더 쌓이면 성향을 알려 드릴게요.'}</p>
        <div className="gr-two">
          <div className="gr-list good">
            <h3>잘하는 점</h3>
            {summary.strengths.length ? <ul>{summary.strengths.map((s) => <li key={s}>{s}</li>)}</ul> : <p className="gr-none">이번 사건에서는 아직 두드러진 점이 없어요</p>}
          </div>
          <div className="gr-list grow">
            <h3>키우면 좋을 점</h3>
            {summary.growth.length ? <ul>{summary.growth.map((s) => <li key={s}>{s}</li>)}</ul> : <p className="gr-none">지금처럼 하면 돼요</p>}
          </div>
        </div>
      </section>

      <section className="card gr-axes">
        <h2>이번 사건에서 보인 모습</h2>
        <p className="gr-sub">칸마다 분자/분모예요. 분모는 그 행동을 보여 줄 기회의 수라서, 기회가 없던 항목은 감점하지 않아요.</p>
        <ul>{axes.map((a) => <AxisRow key={a.axis} a={a} />)}</ul>
      </section>

      {quotes.length > 0 && (
        <section className="card gr-quotes">
          <h2>이렇게 말했어요</h2>
          <p className="gr-sub">위 결과의 근거가 된 아이의 말이에요.</p>
          <ul>
            {quotes.map((q) => (
              <li key={q.text} className={`gr-q ${q.tone}`}>
                <q>{q.text}</q>
                <span className="gr-tag">{q.tag}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {quarter.label && (
        <section className="card gr-quarter">
          <h2>{quarter.label} 누적 점수</h2>
          <p className="gr-sub">여러 사건의 기록을 합쳐 1.00~4.00 연속 점수로 봐요. 기회가 충분히 쌓인 항목만 점수가 나와요.</p>
          <ul>
            {quarter.axes.map((a) => (
              <li key={a.axis}>
                <span className="gr-qlabel">{a.label}</span>
                {a.score != null
                  ? <span className="gr-score">{a.score.toFixed(2)}<small> / 4.00</small></span>
                  : <span className="gr-none">기회 {a.d}/{a.min}회, {a.status === 'review_required' ? '선생님 검토 중' : '더 쌓이면 점수가 나와요'}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="gr-foot">수리 중 아이가 직접 쓴 말과 시험 기록을 사건별 평가 사전에 맞춰 분류하고, 정해진 규칙으로 셌어요. 점수 구간은 시범 운영 중인 임시 기준이에요.</p>
    </>
  )
}
