# CELL 보상 정합성 강화 (012)

## 변경 범위

- `sql/012_cell_reward_integrity.sql`: 보상 지급 함수, 양방향 지연 FK, operation_id UNIQUE, 런타임 직접 쓰기 권한 제한.
- `server/repair-service.mjs`(database/v3 내부 참조 구현): 완료 트랜잭션에서 개별 INSERT/UPDATE 대신 `dorobus.grant_cell_reward()` 사용.
- 양수 보상은 한 호출로 `reward_claims` 수령, `cell_transactions` 원장, `wallets` 잔액을 처리한다. 0 CELL 보상은 수령만 기록한다.
- 보상 키는 서버가 정한 안정적인 업무 식별자다. 동일 키 재처리는 원래 operation_id를 반환하며 새 잔액 지급이 없다. 동일 operation_id를 다른 보상에 재사용하거나 같은 보상의 금액을 바꾸는 요청은 거부한다.
- 두 표는 사용자와 operation_id 및 금액까지 연결된다. FK는 트랜잭션 종료 시 검사한다. 원장과 잔액의 일관성은 지급 함수와 런타임 권한 제한으로 유지한다.

## 중요: 배포 게임과 구분

현재 실제 배포 백엔드 `server/auth.mjs`, `server/repair-log.mjs`와 화면 `src/store.jsx`는 CELL을 `user_game_states.state.cell`에 저장한다. 이 브랜치는 그 게임 잔액의 원장을 전환하지 않는다. 기존 시작 잔액·소비·친구 보상·시연 초기화·일별 보상을 모두 회계 원장으로 옮기려면 별도의 이관 정책과 서버 보상/구매 API가 필요하다. 현재 값을 이중 지급하지 않기 위해 기존 게임 흐름에 새 지급 함수를 붙이지 않았다.

이 변경으로 참조 서비스의 지급과 DB 제약을 검증할 수 있으나, 현재 배포 사이트에서 구매 또는 보상을 받는 것만으로는 세 정규화 테이블의 쓰기를 검증할 수 없다.

## 검증 1: 로컬 PGlite (미니PC 불필요)

검증 브랜치의 프로젝트 루트에서 실행한다.

```bash
cd database/v3
npm ci
npm test
```

정상 결과: 검증 112 PASS / 0 FAIL, 스키마 비교 10 PASS / 0 FAIL. `validation/reward-integrity.mjs`의 신규 9개 검증은 `012:`로 표시된다. 원본 `validation/results.json` 등 결과 파일은 로컬 테스트 시 갱신된다.

## 검증 2: 실제 PostgreSQL 16 (별도 임시 클러스터)

Mac에서 PostgreSQL 16이 준비되어 있다면 프로젝트 루트에서 실행한다. 실제 운영 DB에서 실행하지 않는다.

```bash
brew install postgresql@16
bash database/v3/dev/verify-pg.sh
```

스크립트가 운영 DB와 별개의 임시 DB를 만들고 삭제한다. `dev/results/validation/results.json`에서 실패 개수와 `engine`을 확인한다. 이 환경에서는 요청 동시성 검증이 실제 다중 연결로 실행된다. 스키마 비교는 앞의 `npm test`로 현재 메타데이터를 먼저 갱신한 후 수행한다.

## 검증 3: 팀장과 운영 적용 검토

1. `examples/003_reward_reconciliation.sql`을 기존 DB에서 조회 전용으로 실행한다. 네 결과가 모두 0행이어야 한다. 단, 테이블 3개가 비어 있는 경우에도 0행이므로 실제 게임 잔액 이관을 의미하지 않는다.
2. 별도 개발 DB에서 012 및 참조 서비스 테스트를 완료한다. 운영에는 팀장 승인, 백업 및 이관 계획 없이 적용하지 않는다.
3. 012는 불일치가 발견되면 마이그레이션 전체를 롤백한다. 기존 행을 자동 삭제하거나 조정하지 않는다.
4. 이후 모든 CELL 소비/기타 거래도 동일한 트랜잭션 원칙에 맞춘 서버 함수를 구현해야 한다. 현재 런타임은 지갑·원장·보상 수령의 직접 쓰기 권한이 없다.
