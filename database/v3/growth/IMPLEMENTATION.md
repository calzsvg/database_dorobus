# Growth v2 설계 및 구현 가이드

## 1. 평가 원칙: 게임 정답과 역량 점수 분리

게임 판정은 기존 `learning_attempts.verdict`를 유지한다. 실제 수리 완료는 `repair_runs.phase='completed'`로 확인한다. 역량 평가는 학생이 실제로 실행한 행동 및 발화에서 입증된 근거를 측정한다. 정답이어도 근거가 없으면 추론 점수가 낮을 수 있으며, 타당한 근거가 있는 잠정적 오답은 추론으로 인정할 수 있다. 아이의 의도를 추측하거나 답안 길이·맞춤법을 평가하지 않는다.

## 2. 다섯 축의 수치 정의 (파일럿 초기안)

| 축 | 분자 | 분모 | 교차 검증 및 제외 |
|---|---|---|---|
| 관찰력(독립 탐색) | 독립적으로 최초 확인한 고유 단서 | 실제 접근 가능했던 사전 단서 | repair_clue_discoveries + 해금 조건 + 공개 순서. 이미 알려준 단서와 접근 불가 단서는 제외. 언급 반복은 가산 없음. 클릭은 탐색 증거이지 이해 증거가 아님 |
| 추론력(근거 제시) | 알려지거나 직접 본 지지 단서를 실제 근거로 연결한 원인 주장 | 신규 원인 또는 새로운 근거가 있는 원인 주장 | 직접 선택한 근거 또는 발화의 명시적 근거와 실제 발견/공개 DB 기록, eval_cause_support 비교. 이미 확인된 반박 단서가 있는 주장에는 근거 점수를 부여하지 않는 초기 정책. 같은 원인·기존 근거 반복 제외 |
| 실험 설계(실행 포함) | 제안과 실행이 일치하며 지정 변수만 변경한 확인 시험 | 검증 가능한 확인 시험 및 확인 없이 실패한 실제 수리 시도 | 실제 trial_kind, 이전 시험 또는 최초 설정, settings_snapshot, game_test_key, 제안 ID. 확인 제안만 발화한 경우 실행 점수 없음. 시험 결과가 실패해도 통제 설계 자체는 인정 |
| 생각 수정 | wrong 피드백 이후 첫 명시적 원인 주장이 달라졌고 실제 지지 근거 동반 | 이전 원인과 이후 원인이 확인되는 wrong 피드백 기회 | input_event_order와 피드백 event_order 구분. 원인 미분류, 응답 없거나 의도 불명확하면 제외/검수. partial, needs, unclear는 기존 합의대로 wrong에 포함하지 않음 |
| 끈기·자기 주도(독립 시도) | 새로운 원인 또는 새로운 근거를 반영한 독립 시도 | 독립 시도 + 직접 정답 요청 | 동일 주장의 반복 제외. 정보 질문, 힌트 요청, 자기 점검은 정답 요청이 아님. 이 비율은 끈기의 직접 심리측정이 아닌 독립 시도 행동의 지표 |

`run_axis_counts.evidence`에 각 판단의 출처/단서 키, 분자 포함 여부, 제외 사유를 저장한다. `excluded_count`와 불확실 사유에서 나온 `unresolved_count`를 제공한다. 불확실 라벨이나 시험 분류 누락이 하나라도 관련 축에 남아 있으면 `review_required`, 최소 분모보다 적으면 `insufficient`, 둘 다 점수 NULL이다. 첫 시도 성공으로 수정/확인 기회가 없으면 감점하지 않는다.

기존 평가 파일 v1과는 의미가 달라진 축이 있으므로 v1/v2 점수를 같은 시계열이나 보고서에서 혼합하지 않는다. 특히 관찰력은 현상 묘사 비율에서 독립 탐색 범위로, 실험 설계는 제안 비율에서 실행과 연결된 통제 시험으로 재정의했다. 선택적으로 설명 수준과 계획 능력을 부가 지표로 보고할 수 있으나 v2 5축 점수와 합산하지 않는다.

### 사파리 예시

| 발화/행동 | 판단 |
|---|---|
| "짐이 많아서 무거워" / "먹이가 과하게 실려 있잖아" + 먼저 cargo 확인 | 동일 R1/C2와 지지 관계. 언어 표현 차이는 감점하지 않음 |
| "짐 때문은 아니야" | R1 부정, R1 주장으로 집계하지 않음 |
| "배터리 상태 알려줘" | 정보 요청, 정답 요청 아님 |
| "사료만 내려 봐" + truck_run 실제 시험, cargo만 변경 | T1 통제 실행 인정 |
| 같은 제안 + cargo와 direction 동시 변경 | 실행의 통제 조건 미충족 |
| 배터리 문제를 주장한 뒤 wrong 피드백, 새로 확인한 사료를 근거로 R1 주장 | 근거 있는 수정 |

## 3. 8개 테이블 유지 및 기존 테이블 확장

- 사전: eval_clues, eval_causes, eval_cause_support, eval_tests. 사건 버전과 키를 고정하고, 의미 기준·긍정/부정 예시를 보강. C1은 어느 원인이나 설명할 수 있는 현상이므로 단독 지지 관계에서 제외한 파일럿 초안.
- 공개 단서: repair_revealed_clues. 분석 ID별 결과를 보존하고 기존 공개 출처 FK 사용.
- 발화 분류: utterance_labels, utterance_label_clues. 분석 ID·reviewer_key, 의도·원인 주장/부정/질문, 불확실 상태·실제 근거 문구·명시적 근거 연결 기록. 확정 검수 `consensus`가 존재하면 우선, 독립 검수자 1/2의 라벨은 비교용.
- 집계: run_axis_counts. PK(run_id, analysis_id, axis), 버전, 근거와 제외 이유 보존. 재분석은 새 analysis_id이며 기존 결과 삭제하지 않음. View는 완료 및 게시된 분석만 사용하며 규칙/사전 버전별로 합산.
- 기존 repair_runs: 나이 스냅샷(생년월일 및 시작일), 페르소나 ID, 통합 순번 카운터, 분석 상태, active_analysis_id, 공개 단서 분류 완료 manifest, API 호출 기록 JSONB.
- 기존 learning_attempts: 입력 순번/입력 시각과 판정 결과 순번 분리. 기존 submitted_at은 판정/적재 시각으로 해석한다.
- 기존 repair_messages, repair_hint_events, repair_clue_discoveries, repair_trials: 서버 공통 event_order 자동 부여. repair_trials에 trial_kind, 제안 ID, 기준 시험 ID, 확인 시험 ID 연결 추가.

## 4. BE 연동 계약 (운영 저장소에 적용 전 확인 필요)

이 패키지는 DB 마이그레이션, 순수 계산, DB 입출력 함수 및 분류 응답 검증을 구현한다. 실제 게임의 요청 경로와 LLM 호출 및 UI 변경은 아래 계약대로 연결해야 한다. v2 SQL을 적용했다고 구형 클라이언트의 기록이 충분해지는 것은 아니다.

1. `src/game/repairLog.js` 및 `src/pages/Repair.jsx`: 아이 질문은 API 호출 **전**에 서버에 저장; 보이드 대답은 도착 시 별도 행으로 저장한다. 원인 입력은 판정 전에 서버가 소유권을 확인하고 `reserve_growth_event(run_id)`를 호출하여 `input_event_order` 및 서버 입력 시각을 확보한다. 판정 완료 후 같은 요청과 연결하고 새 learning_attempts 행에 두 값을 저장한다. 재시도/취소 요청은 중복 판정 또는 누락이 없도록 처리한다(입력 대기 기록의 영속화와 멀티탭 동작 별도 검증).
2. `server/repair-log.mjs`: `message`·`trial` 응답에서 생성된 ID를 반환하고, 수리 시험 요청 시 실제 게임 동작(확인/수리)과 이전 기준 시험 ID, 발화 제안 ID를 서버로 전달. 실제 설정은 서버에서 관리하는 값을 사용한다. 사용자에게 시험 목적 선택지를 제공하거나 실행 UI에서 목적이 명확한 경우만 부여한다. 불명확하면 `unknown`으로 남김. T1은 cargo 1개 변경 및 truck_run 실행이며 T3은 현 게임에서 실행 불가. 제안 연결 없는 통제 실행은 자동 인정하지 않는다.
3. `server/growth-analysis.mjs`: 완료된 도전 1건을 고정한 뒤 새 analysis_id 생성. 모델에는 사건 사전/현재 발화만 전달하고 JSON 결과를 `normalizeLabel`로 검증. `storeLabel`은 라벨과 단서 행을 같은 트랜잭션에 적재한다. 각 보이드 메시지, 힌트 및 판정 피드백을 분석해 공개 단서를 저장하고, 아무 단서도 공개하지 않은 경우까지 분류 완료로 기록한다. `storeRevealManifest` 사용(`message:<id>`, `hint:<id>`, `attempt:<id>` 배열). 입력 순번/원문 분류/공개 단서 분석이 누락되면 재처리하고 0점으로 처리하지 않는다. 외부 LLM 호출 중 긴 DB 트랜잭션을 유지하지 않는다. 삽입·게시 시 상태/대상 스냅샷을 다시 확인한다.
4. `loadRunInput(c, runId, analysisId)` → `computeRunCounts(input)` → `saveRunCounts(c, runId, analysisId, counts)`. `saveRunCounts`는 다섯 축 저장 및 분석 게시를 하나의 트랜잭션으로 수행하므로 별도 트랜잭션 외부에서 단일 클라이언트로 호출한다. 실패 시 rollback, 분석 상태를 failed로 관리한다. 필요하면 검수 전 결과와 검수 후 결과를 각각 분석 ID로 저장. 사전 변경 시 새 버전 SQL을 보관한다. model_id/prompt_version 및 평가 규칙 ID 기록 필수.
5. 사용자 본인/권한이 허용된 조회만 허용. 점수 View에서 `user_id`, `quarter`, `rule_version`, `rubric_version` 조건을 지정. 미확정·자료 부족 축은 0점으로 그리지 않는다. 관찰 기회/사건 수 및 분자·분모·제외 건수까지 표시한다.

## 5. API 사용량 측정 (9번째 테이블을 만들지 않는 파일럿 방식)

기존 repair_runs.llm_usage JSONB 객체에 호출 ID를 키로 저장한다. API가 실제 반환한 사용량을 기록하고 오류·재시도도 별도 호출 ID로 남긴다. 호출 ID 중복 저장 방지는 DB 함수에서 처리한다. 메시지 내용·API 키는 이 객체에 저장하지 않는다.

```sql
SELECT dorobus.record_growth_llm_call($1, $2, $3::jsonb);
```

메타데이터 예: provider, model, call_type(chat/judge/classification), status(ok/error), input_tokens, cached_tokens, output_tokens, latency_ms, cost_usd, pricing_version, created_at, prompt_age. 비용은 공급자 실제 과금 명세의 토큰 단위와 단가를 적용한 추정치이며 단가를 검증하지 못하면 NULL. 캐시 토큰을 입력에 중복 청구하지 않도록 공급자별 usage 정의 확인 필요. 사건 외 호출은 이번 파일럿 범위 밖. 사용량이 크게 늘면 독립 LLM 사용량 테이블로 정규화하는 후속 구조 권장.

```sql
SELECT r.persona_code, r.id AS run_id,
       sum((u.value->>'input_tokens')::numeric) AS input_tokens,
       sum((u.value->>'output_tokens')::numeric) AS output_tokens,
       sum((u.value->>'cost_usd')::numeric) AS estimated_cost_usd,
       count(*) FILTER (WHERE u.value->>'cost_usd' IS NULL) AS unknown_cost_calls
FROM dorobus.repair_runs r
CROSS JOIN LATERAL jsonb_each(r.llm_usage) u
GROUP BY r.persona_code,r.id;
```

## 6. Threshold 설정 및 검증 계획

분류 Threshold와 표시 점수 Threshold를 분리한다.

- 분류: 정확한 단어가 아니라 사전 의미 및 방향(주장/부정/질문), 원문에서 직접 확인되는 근거, 실제 게임 기록의 시간적 선행성, 원인·단서 지지/반박 관계, 실제 통제 변수를 모두 대조. 분류 모델이 스스로 제시하는 confidence 수치는 검증하지 않고 컷오프로 사용하지 않는다. 불확실하면 검수.
- 1~4점: 파일럿에서는 v1의 비율 구간 유지(0=1, 0<r<1/3=2, 1/3≤r<2/3=3, r≥2/3=4). 최소 분모 관찰·추론·끈기 5, 실험·수정 3. 이것은 검증된 발달 규준이 아니다.
- 같은 의미의 짧은 문장, 어린이식 표현, 오타, 부정, 정보 요청, 여러 원인이 섞인 발화, 모호한 지시어 등 경계 사례를 사전에 작성한다. 서로 다른 표현이 같은 의미이면 같은 라벨과 점수여야 한다.
- 두 명이 모델 결과를 보지 않고 독립 라벨링. 불일치 항목을 합의 라벨로 확정. LLM과 사람 간 비교 시 단서/원인/의도/시험별 정확도, macro-F1, 분류 보류율, 사람 간 일치도(Cohen's kappa 등)를 함께 확인한다.
- 점수 구간은 교사의 독립적인 1~4수준 행동 평가 기준(수준별 행동 앵커)을 먼저 고정하고, 그 레이블과 양상에 맞는 순서 있는 후보 구간을 개발 데이터로 비교한다. 학생 단위로 분리한 검증 데이터에서 순서 오차와 macro-F1 및 연령별 불일치를 확인 후 경계를 확정한다. 소규모 성인 페르소나 실험으로 아이의 능력 기준이나 이상적인 수치를 확정하지 않는다.
- 실험 전 평가 규칙·예상 점수·사전 버전·동일 사건/순서/나이와 기회 제공 방식을 고정한다. 성인 역할극은 시스템의 변별력 및 오류 검증용이다. 실제 학생 대상 척도 타당화와 보호자 동의·교육적 검토는 후속 과제다.
