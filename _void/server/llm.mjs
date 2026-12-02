// LLM 호출 한 곳: JSON 객체 하나를 받아 온다. 모델 이름이 deepseek으로 시작하면 DeepSeek(OpenAI 호환), 아니면 Gemini.
// 반환: { parsed, usage: { input, output, cached }, httpStatus, provider }. 실패하면 parsed가 null.
// 키와 문장 내용은 기록하지 않는다(호출하는 쪽에서 사용량만 남긴다).
export const providerOf = (model) => (/^deepseek/i.test(model ?? '') ? 'deepseek' : 'google')

// 서버 환경 변수에서 모델과 키를 고른다. LLM_MODEL이 deepseek-*이면 DEEPSEEK_API_KEY, 아니면 GEMINI_API_KEY
export function llmConfig(env, fallbackModel) {
  const model = env.LLM_MODEL || env.GEMINI_MODEL || fallbackModel
  const apiKey = providerOf(model) === 'deepseek' ? env.DEEPSEEK_API_KEY : env.GEMINI_API_KEY
  return { model, apiKey: apiKey || '' }
}

export async function callJson({ apiKey, model, system, payload, schema, temperature = 0.4, thinking = 'MINIMAL', timeout = 12000, maxOutputTokens = 1024, fetcher = fetch }) {
  const provider = providerOf(model)
  let httpStatus = null, usage = { input: 0, output: 0 }, text = null
  try {
    if (provider === 'deepseek') {
      // DeepSeek JSON 모드는 스키마를 강제하지 않으므로 스키마를 지시문에 붙인다.
      // JSON 모드가 가끔 빈칸만 돌려주는 경우가 있어, 그때는 JSON 모드를 끄고 한 번 더 묻는다(사용량은 합산)
      const messages = [
        { role: 'system', content: `${system}

# 출력 형식
아래 JSON 스키마에 맞는 json 객체 하나로만 답하세요. 다른 글은 쓰지 마세요.
${JSON.stringify(schema)}` },
        { role: 'user', content: JSON.stringify(payload) },
      ]
      for (const jsonMode of [true, false]) {
        const response = await fetcher('https://api.deepseek.com/chat/completions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
          signal: AbortSignal.timeout(timeout),
          body: JSON.stringify({ model, messages, temperature, max_tokens: maxOutputTokens, stream: false, ...(jsonMode ? { response_format: { type: 'json_object' } } : {}) }),
        })
        httpStatus = response.status
        const body = response.ok ? await response.json() : null
        const u = body?.usage
        if (u) usage = { input: usage.input + (u.prompt_tokens ?? 0), output: usage.output + (u.completion_tokens ?? 0), cached: (usage.cached ?? 0) + (u.prompt_cache_hit_tokens ?? 0) }
        const content = body?.choices?.[0]?.message?.content ?? ''
        if (jsonMode) text = content
        else if (content.includes('{')) text = content.slice(content.indexOf('{'), content.lastIndexOf('}') + 1) // 코드 블록, 앞뒤 글 제거
        else {
          // JSON 없이 평문으로만 답한 경우: 문자열 칸 하나짜리 응답(보이드 대화)이면 그 평문을 그 칸에 넣는다
          const only = schema?.required?.length === 1 && schema.properties?.[schema.required[0]]?.type === 'string' ? schema.required[0] : null
          text = only && content.trim() ? JSON.stringify({ [only]: content.trim() }) : ''
        }
        if (!response.ok || text.trim()) break
      }
    } else {
      const response = await fetcher(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        signal: AbortSignal.timeout(timeout),
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: 'user', parts: [{ text: JSON.stringify(payload) }] }],
          generationConfig: { temperature, thinkingConfig: { thinkingLevel: thinking }, maxOutputTokens, responseMimeType: 'application/json', responseJsonSchema: schema },
        }),
      })
      httpStatus = response.status
      const body = response.ok ? await response.json() : null
      const u = body?.usageMetadata
      if (u) usage = { input: u.promptTokenCount ?? 0, output: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0), ...(u.cachedContentTokenCount != null ? { cached: u.cachedContentTokenCount } : {}) }
      text = body?.candidates?.[0]?.content?.parts?.find((part) => !part.thought && part.text)?.text ?? null
    }
  } catch { /* 시간 초과, 네트워크 오류 → parsed null */ }
  let parsed = null
  try { parsed = text ? JSON.parse(text) : null } catch { parsed = null }
  return { parsed, usage, httpStatus, provider }
}
