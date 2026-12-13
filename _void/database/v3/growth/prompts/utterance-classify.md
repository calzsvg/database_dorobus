# growth-prompt-v2: 학생 발화의 증거 기반 분류

점수를 매기지 않는다. 발화 길이, 맞춤법, 존댓말, 어휘 수준을 평가하지 않는다. 사건 사전의 의미와 현재 발화만 비교한다. 모르는 의도는 추측하지 않고 `uncertain`으로 남긴다. 질문, 가설, 부정, 정답 요청을 구별한다. 한 발화에 복수의 상충하는 원인 또는 시험을 제시하여 단일 코드가 불가능하면 검수 대상으로 보낸다.

## 입력
- 사건명, content_version_id, 사전 C/D·R·T의 의미 기준과 긍정/부정 예시
- 현재 발화 원문 및 앞선 발화(맥락 해석만, 현재 발화에 없는 근거를 자동으로 인정하지 않는다)

## 출력 JSON (한 건)
```json
{
  "classification_status": "classified",
  "describes_state": true,
  "clues": ["C2"],
  "explicit_evidence": ["C2"],
  "cause_stance": "asserted",
  "cause_code": "R1",
  "test_code": null,
  "intent": "other",
  "evidence_text": "사료가 많아서 무거워"
}
```

- `clues`: 사실을 정확하게 주장한 경우에만 코드. 단순 단어 등장, 정보 질문, 반대 사실은 동일 단서 아님.
- `explicit_evidence`: 원인 주장에 근거로 실제 연결하여 설명한 단서. 단순히 이전에 언급한 단서는 제외. 직접 선택한 근거는 서버가 별도로 대조한다.
- `cause_stance`: `asserted`(가능성을 제시하는 가설 포함), `denied`, `question`(정보 요청), `none`. 사전 외 원인을 주장한 경우 `uncertain`으로 검수.
- `intent`: `answer_request`(정답 자체 요청), `hint_request`, `information_request`, `self_check`, `other`.
- `evidence_text`: 현재 원문에서 그대로 발췌한 문자열. 임의 요약 금지. 근거가 모호하면 `uncertain`.
- `test_code`: 사전의 확인 방법과 의미·조건이 일치하는 경우만. 실행 불가능한 제안은 별도 코드로 남기고 실제 실행 점수에 사용하지 않는다.

| 예시 | 분류 기준 |
|---|---|
| 사료가 많아서 무거워 / 짐이 많아 차가 못 올라가 | R1 asserted, 명시적으로 연결한 C2 |
| 사료가 많네 | C2, 원인 주장 없음 |
| 바퀴 때문은 아닌 것 같아 | R4 denied |
| 바퀴가 문제인 것 같아 | R4 asserted |
| 배터리 상태 알려줘 | information_request (정답 요청 아님) |
| 답을 알려주지 마 | other (정답 요청 아님) |
| 모르겠어, 더 확인할래 | self_check |
| 정답이 뭔지 말해 줘 | answer_request |
| 사료만 내리고 같은 언덕 다시 달려 보자 | T1 |
| 이것 때문이지? | 맥락으로 단일 원인이 확정되지 않으면 uncertain |

## 보이드 답과 힌트 분류
사전 단서의 사실을 직접 알려준 경우 `told` 코드 배열만 반환한다. "배터리를 살펴볼래?"는 안내이며 told가 아니다. "배터리가 정상이라고 확인했어"는 해당 사실을 공개한 것이다. 증거가 불분명하면 검수 대상으로 남긴다. 기존 `revealed_clue_key`는 버튼 해금(`unlock`), 내용 제공(`told`)과 분리한다. 보이드가 알려주기 전에 학생이 독립 발견한 단서는 유지한다. 모든 관련 발화에 대한 분류 완료 상태 확인 후 분석을 게시해야 한다.

JSON 응답을 `normalizeLabel`로 검증한다. 모델의 임의 신뢰도 숫자를 컷오프로 사용하지 않는다. 명시적 기준을 만족하지 못하면 검수/재처리하며, 실제 점수는 `growth-score.mjs`가 결정한다.
