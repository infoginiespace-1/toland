export async function callGeminiVisionJson(params: {
  apiKey: string;
  prompt: string;
  mimeType: string;
  base64Data: string;
  maxOutputTokens?: number;
}): Promise<{ rawText: string; modelUsed: string }> {
  const { apiKey, prompt, mimeType, base64Data, maxOutputTokens = 4096 } = params;
  const attempts = [
    { model: 'gemini-3.5-flash-lite', delayMs: 0 },
    { model: 'gemini-3.8-flash', delayMs: 800 },
    { model: 'gemini-3.5-flash-lite', delayMs: 1800 },
    { model: 'gemini-3.8-flash', delayMs: 2500 },
  ];

  let lastStatus = 0;
  let lastErr = '';

  for (const att of attempts) {
    if (att.delayMs > 0) {
      await new Promise((r) => setTimeout(r, att.delayMs));
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${att.model}:generateContent?key=${apiKey}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: prompt },
              { inline_data: { mime_type: mimeType, data: base64Data } },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.1,
          maxOutputTokens,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!res.ok) {
      lastStatus = res.status;
      lastErr = await res.text();
      continue;
    }

    const data = await res.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    if (rawText) {
      return { rawText, modelUsed: att.model };
    }
  }

  if (lastStatus === 503 || lastStatus === 429) {
    throw new Error('AI server is temporarily busy (high demand). Please wait 5 seconds and try again.');
  }
  throw new Error(`AI extraction failed: ${lastErr || 'No response from Gemini'}`);
}
