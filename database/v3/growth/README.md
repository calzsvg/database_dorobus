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
