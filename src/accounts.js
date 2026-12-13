// 체험용 계정. 프론트엔드에만 있는 데모 데이터라 실제 보안은 없다.
// 실제 서비스로 옮길 때는 서버(DB)에서 비밀번호 해시로 확인해야 한다.
// 발표 시연 단계. 시연 계정(d1, d2)은 아래 두 시연만 한다.
const FESTIVAL_DONE = { car: true, carousel: true, safari: true, food: true, viking: true, coaster: true, sign: true }
export const DEMO_STAGES = {
  // 처음부터: 자일로에게 자동차를 받기 전
  start: { demoPark: true },
  // 시연 ① 마이룸: 자동차를 받았고 아직 고치기 전 → 자동차 수리 미션 → 운전면허증
  license: { introSeen: true, demoPark: true },
  // 시연 연습: 자동차를 고쳐 운전면허증만 받은 상태 → 바로 축제 사건(사파리)부터 연습
  licensed: { introSeen: true, carCheckDone: true, licenseGot: true, licenseDate: '2026-11-20', festivalRepairs: { car: true }, demoPark: true },
  // 시연 ② 축제 무대: 면허를 받고 축제 사건 6개를 마친 상태 → 개막 퍼레이드 대작전 → 원격 수리 자격증
  parade: {
    introSeen: true, carCheckDone: true, licenseGot: true, licenseDate: '2026-11-20',
    festivalRepairs: FESTIVAL_DONE, demoPark: true,
  },
}
// 시연 계정이 바로 갈 수 있는 장면 (game/demo.js SCENES의 id)
export const DEMO_SCENES = ['license', 'parade']

// birthDate는 DB(users.birth_date 필수)에 넣기 위한 체험용 임의 값이다.
// DB에 연결되면 로그인 시 이름·역할·생년월일은 DB 값을 쓰고, level·cell·preset 같은 게임 설정만 여기 값을 쓴다.
// 성장 지표 페르소나 P1~P5 (repair_runs.persona_code). 풀이 방식이 서로 다른 가상의 아이 다섯 명.
// 나이는 초1~중3에 고르게 두되, 풀이 수준과 나이가 같이 오르지 않게 섞었다(나이가 많다고 점수가 높아야 한다는 뜻이 아니다).
// 채점 시스템이 서로 다른 풀이를 구별하는지 확인하는 실험용이다.
// 자세한 행동 대본과 미리 정한 예상 결과: database/v3/growth/personas.md
export const PERSONAS = {
  P1: { age: 11, grade: '초5', birthDate: '2015-03-15', name: '바로 말하는 아이', style: '단서 두세 개만 보고 바로 원인을 말한다. 근거를 잘 대지 않고, 틀리면 같은 말을 되풀이하거나 정답을 알려 달라고 한다.' },
  P2: { age: 7, grade: '초1', birthDate: '2019-03-15', name: '물어보는 아이', style: '직접 조사하기 전에 보이드에게 먼저 묻는다. 알려 준 단서를 확인하고 그걸 근거로 가설을 세운다.' },
  P3: { age: 15, grade: '중3', birthDate: '2011-03-15', name: '꼼꼼한 탐색가', style: '단서를 거의 다 직접 확인하고 근거를 들어 가설을 세운다. 작업대에서는 설정을 한꺼번에 여러 개 바꾼다.' },
  P4: { age: 9, grade: '초3', birthDate: '2017-03-15', name: '고쳐 가는 아이', style: '처음엔 그럴듯한 오답을 낸다. 틀렸다는 말을 들으면 새 단서를 더 찾아 다른 원인으로 고친다. 정답을 달라고 하지 않는다.' },
  P5: { age: 13, grade: '중1', birthDate: '2013-03-15', name: '실험하는 아이', style: '단서를 모아 근거 있는 가설을 세우고, 시험 전에 무엇 하나만 바꿔 확인할지 말한 뒤 한 가지씩 바꿔 시험한다.' },
}

export const ACCOUNTS = [
  { id: 'a1', password: '1234', birthDate: '2015-03-14', role: 'student', name: 'A1 학생', level: 1, cell: 1000 },
  { id: 'a2', password: '1234', birthDate: '2014-07-02', role: 'student', name: 'A2 학생', level: 2, cell: 1500 },
  { id: 'a3', password: '1234', birthDate: '2013-11-20', role: 'student', name: 'A3 학생', level: 3, cell: 2000 },
  { id: 'a4', password: '1234', birthDate: '2016-01-09', role: 'student', name: 'A4 학생', level: 1, cell: 800 },
  { id: 'a5', password: '1234', birthDate: '2014-09-30', role: 'student', name: 'A5 학생', level: 2, cell: 1200 },
  { id: 't1', password: '1234', birthDate: '1990-05-17', role: 'teacher', name: 'T1 강사', level: 5, cell: 5000 },
  // 발표 시연 연습용: d1~d5 모두 운전면허만 받은 상태로 시작(DB 운전면허도 있어야 사파리 기록과 성장 리포트가 남는다).
  // 프로필 메뉴와 🎬 버튼으로 시연 ① 운전면허, 시연 ② 퍼레이드 장면으로도 옮길 수 있다
  { id: 'd1', password: '1234', birthDate: '2015-04-01', role: 'student', name: '시연 학생 1', level: 1, cell: 3000, preset: DEMO_STAGES.licensed },
  { id: 'd2', password: '1234', birthDate: '2014-10-10', role: 'student', name: '시연 학생 2', level: 2, cell: 3000, preset: DEMO_STAGES.licensed },
  { id: 'd3', password: '1234', birthDate: '2016-06-12', role: 'student', name: '시연 학생 3', level: 1, cell: 3000, preset: DEMO_STAGES.licensed },
  { id: 'd4', password: '1234', birthDate: '2013-08-25', role: 'student', name: '시연 학생 4', level: 1, cell: 3000, preset: DEMO_STAGES.licensed },
  { id: 'd5', password: '1234', birthDate: '2017-02-03', role: 'student', name: '시연 학생 5', level: 1, cell: 3000, preset: DEMO_STAGES.licensed },
  // 성장 지표 페르소나 실험용(database/v3/growth/personas.md): 팀원이 정해진 아이 역할로 자동차 → 사파리를 플레이한다.
  // 이 계정으로 시작한 수리 도전에는 서버가 repair_runs.persona_code를 붙인다. 자동차를 고치기 전 상태로 시작.
  ...Object.entries(PERSONAS).map(([code, x]) => ({ id: code.toLowerCase(), password: '1234', birthDate: x.birthDate, role: 'student', name: `${code} ${x.name} (${x.grade})`, level: 1, cell: 1000, preset: DEMO_STAGES.license, persona: code })),
]

// 회원가입 규칙. DB의 dorobus.register_user / dorobus.age_on과 같은 기준을 쓴다.
// 체험판에서는 가입 계정도 이 브라우저(localStorage)에만 저장되며 비밀번호 보안이 없다.
// 서버(DB) 연결 후에는 서버가 비밀번호를 해시로 확인하고 register_user로 users 행을 만든다.
export const MIN_BIRTH_DATE = '1900-01-01'

// 한국 시간 기준 오늘 날짜 'YYYY-MM-DD'
export const todayInSeoul = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())

// 만 나이: 생일이 지나야 한 살 늘어난다. 2월 29일생은 평년에 3월 1일부터 늘어난다(DB age_on과 같음).
export function ageOn(birthDate, onDate = todayInSeoul()) {
  const [by, bm, bd] = birthDate.split('-').map(Number)
  const [ty, tm, td] = onDate.split('-').map(Number)
  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0)
}

const isRealDate = (s) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const d = new Date(`${s}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
}

// 입력값을 검사하고 저장할 형태로 정리한다. 문제가 있으면 { error }를 돌려준다.
export function validateSignup({ id, name, password, passwordConfirm, birthDate }, takenIds) {
  const loginId = id.trim().toLowerCase()
  const displayName = name.trim()
  if (!/^[a-z0-9_-]{3,20}$/.test(loginId)) return { error: '아이디는 영문 소문자, 숫자, -, _로 3~20자 입력해 주세요.' }
  if (takenIds.includes(loginId)) return { error: '이미 쓰고 있는 아이디예요.' }
  if (!displayName || displayName.length > 50) return { error: '이름을 입력해 주세요. (50자 이내)' }
  if (password.length < 4) return { error: '비밀번호는 4자 이상 입력해 주세요.' }
  if (password !== passwordConfirm) return { error: '비밀번호 확인이 맞지 않아요.' }
  if (!birthDate) return { error: '생년월일을 입력해 주세요.' }
  if (!isRealDate(birthDate) || birthDate < MIN_BIRTH_DATE) return { error: '생년월일을 다시 확인해 주세요.' }
  if (birthDate > todayInSeoul()) return { error: '생년월일은 오늘 이후일 수 없어요.' }
  return { account: { id: loginId, password, role: 'student', name: displayName, birthDate, level: 1, cell: 0 } }
}
