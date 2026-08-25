interface GeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>
    }
  }>
}

interface GenerateGeminiJsonOptions {
  apiKey: string
  model: string
  systemInstruction: string
  prompt: string
  schema: Record<string, unknown>
}

function extractText(response: GeminiResponse): string {
  const text = response.candidates?.[0]?.content?.parts
    ?.map((part) => part.text ?? '')
    .join('')

  if (!text) throw new Error('Gemini 未回傳文字結果')
  return text
}

export async function generateGeminiJson<T>(
  options: GenerateGeminiJsonOptions,
): Promise<T> {
  const model = options.model.replace(/^models\//, '')
  const response = await $fetch<GeminiResponse>(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': options.apiKey,
      },
      body: {
        systemInstruction: {
          parts: [{ text: options.systemInstruction }],
        },
        contents: [{
          role: 'user',
          parts: [{ text: options.prompt }],
        }],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: options.schema,
        },
      },
    },
  )

  return JSON.parse(extractText(response)) as T
}
