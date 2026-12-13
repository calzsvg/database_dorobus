// 성장 지표 분석을 손으로 다시 돌린다(실패한 분석 재처리, 사전을 고친 뒤 재분석).
//   node server/growth-run.mjs <run_id ...>     지정한 도전
//   node server/growth-run.mjs --pending        끝났지만 분석이 없거나 실패한 도전(사전이 있는 사건만)
// 환경 변수: DOROBUS_DATABASE_URL, GEMINI_API_KEY, GEMINI_MODEL(선택). 새 analysis_id로 쌓이고 이전 결과는 지우지 않는다.
import { createGrowthAnalysis } from './growth-analysis.mjs'
import { DEFAULT_MODEL } from './void-demo.mjs'

const url = process.env.DOROBUS_DATABASE_URL
const { apiKey, model } = llmConfig(process.env, DEFAULT_MODEL)
if (!url || !apiKey) { console.error('DOROBUS_DATABASE_URL과 LLM 키(GEMINI_API_KEY 또는 DEEPSEEK_API_KEY)가 필요해요'); process.exit(1) }
const { default: pg } = await import('pg')
const pool = new pg.Pool({ connectionString: url, max: 2 })
const withClient = async (fn) => { const c = await pool.connect(); try { return await fn(c) } finally { c.release() } }
const tx = (fn) => withClient(async (c) => {
  await c.query('BEGIN')
  try { const out = await fn(c); await c.query('COMMIT'); return out } catch (e) { await c.query('ROLLBACK'); throw e }
})
const growth = createGrowthAnalysis({ tx, withClient, apiKey, model })
let ids = process.argv.slice(2).filter((a) => !a.startsWith('--'))
if (process.argv.includes('--pending')) {
  ids = (await pool.query(`SELECT r.id FROM dorobus.repair_runs r WHERE r.phase = 'completed' AND r.analysis_status IN ('pending', 'failed')
    AND EXISTS (SELECT 1 FROM dorobus.eval_clues e WHERE e.content_version_id = r.content_version_id) ORDER BY r.completed_at`)).rows.map((r) => r.id)
}
for (const id of ids) {
  try { const r = await growth.analyze(id); console.log(id, r.skip ?? JSON.stringify(r.counts)) } catch (e) { console.log(id, '실패:', e.message) }
}
await pool.end()
