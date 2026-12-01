# DOROBUS Growth Metrics v2 · 파일럿 수정본

팀원 growth 013 초안을 기존 v3 구조 위에서 검토하고 개선한 독립 적용 패키지다. 신규 테이블은 원안과 동일한 **8개**이며, 운영 DB와 기존 Git 브랜치에는 적용하지 않았다. 013이 아직 적용되지 않은 개발 DB의 001~011(+선택적 012)에 적용한다. 013 v1이 이미 적용되어 있다면 이 SQL을 다시 실행하지 말고 별도 데이터 보존 마이그레이션을 설계한다.

| 파일 | 역할 |
|---|---|
| `sql/013_growth_metrics.sql` | v2 스키마, 기존 테이블 확장, View 및 권한 |
| `sql/013a_seed_safari_dictionary.sql` | 실제 게임 사파리 시드 기반 의미 사전 초안 |
| `reference/growth-score.mjs` | 실제 기록 대조·5축 계산·DB 읽기 및 원자적 게시 |
| `reference/growth-classify.mjs` | 분류 JSON 검증, 복수 검수 저장, 공개 단서 분류 완료 확인 |
| `reference/growth-score-v1.mjs` | 기존 비교 기준(운영에 사용하지 않음) |
| `prompts/utterance-classify.md` | v2 의미 분류 프롬프트 명세 |
| `validation/verify-growth.mjs` | 경계 사례 및 SQL 통합 검증 |
| `IMPLEMENTATION.md` | 채점 기준, BE 연동 계약, Threshold 검증 방법 |

## 적용 순서

1. 개발 DB에서 기존 001~011 및 content 시드 준비 (`012` 선택).
2. 013 v2 → 013a 적용. 013 v1 미적용 상태에서만 실행.
3. 백엔드/화면 연동은 `IMPLEMENTATION.md`의 계약대로 구현 후 실제 플레이 로그 검증.
4. 검증용 사파리 데이터와 팀원 페르소나 실험으로 축별 점수와 누락 상태 확인.

```sh
DOROBUS_V3_DIR=/path/to/database/v3 PGLITE_MODULE=/path/to/@electric-sql/pglite/dist/index.js node validation/verify-growth.mjs
# Cell 012까지 포함한 검증
DOROBUS_V3_DIR=/path/to/database/v3 PGLITE_MODULE=/path/to/@electric-sql/pglite/dist/index.js INCLUDE_012=1 node validation/verify-growth.mjs
```

PGlite 기반 격리 DB 검증이다. 실제 GPT/Gemini API 호출, 운영 PostgreSQL, UI·분석 작업자 전체 연동 테스트는 아직 수행하지 않았다. 기존 원본 자료 및 운영 기록은 변경하지 않는다.

검증 결과: v3 001~011 기반, 012 포함/미포함 각각 22 PASS / 0 FAIL. PGlite 0.5.14, Node v24.6.0. 분류 결과는 합성 라벨을 사용했으며 실제 LLM 의미 분류 정확도나 아동의 교육적 점수 타당성을 검증한 것은 아니다.

## v2.1 보완 (2026-12-01, 게임 연결과 페르소나 실험 뒤)

| 항목 | v2 | v2.1 |
|---|---|---|
| 관찰력 분모 | 보이드가 먼저 알려 준 단서, 열리지 않은 단서를 분모에서 뺌 (아이마다 분모가 달라짐) | 사전의 단서 전체로 고정. 먼저 알려 준 단서, 힌트로 열린 단서, 못 찾은 단서는 분자에서만 뺌 |
| 실험 설계 분모 | 실패한 시도 수에 따라 달라짐, 한꺼번에 바꿔 성공하면 기회 없음 | 사건의 작업대 시험 수로 고정. 시험마다 처음 통과한 시도가 "직전과 한 가지만 바꿈 + 그 한 가지를 바꾸는 확인 방법을 먼저 말함"인지 본다 |
| 사파리 사전 | 확인 방법 T1~T3 | T4(벨트 방향만 바꿔 먹이 배달) 추가 (`sql/016_growth_safari_t4.sql`) |
| 게임 판정 문구 | 오답 피드백이 아이가 확인하지 않은 단서의 결과를 말하기도 함(예: 배터리는 정상) | 확인하지 않은 단서는 직접 확인하라는 게임 문구로 대신함 |
| 분류 | 단서 코드를 원인 칸에 넣는 실수, "null" 문자열 | 칸마다 코드 종류를 프롬프트에 명시, "null"/"none"은 없음으로 처리 |
| 실패한 분석 | 손으로 재실행 | 호출 한도(429)면 더 기다려 재시도, 서버가 1시간마다 실패/밀린 분석을 다시 돌림 |

추론력, 생각 수정, 끈기·자기 주도는 아이가 한 주장, 받은 오답, 시도 수가 기회이므로 분모가 아이마다 다른 v2 정의를 유지한다. `rule_version`은 `growth-rule-v2.1`이며 v2 결과와 섞지 않는다. `validation/verify-growth.mjs`의 관찰력, 실험 설계 기대값은 v2 기준이라 v2.1에 맞게 고쳐야 한다.
