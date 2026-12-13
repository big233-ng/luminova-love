export interface CompanionResponse {
  text: string;
  model: string;
  provider: string;
  createdAt: number;
}

export class CompanionProviderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CompanionProviderError';
  }
}

export async function askCompanion(
  prompt: string,
  context: string[] = [],
): Promise<CompanionResponse> {
  const apiKey = process.env.AI_API_KEY;
  if (!apiKey) {
    throw new CompanionProviderError(
      'AI companion is not configured. Set AI_API_KEY and optionally AI_API_URL and AI_MODEL.',
    );
  }

  const apiUrl = process.env.AI_API_URL ?? 'https://api.openai.com/v1/chat/completions';
  const model = process.env.AI_MODEL ?? 'gpt-4o-mini';
  const response = await fetch(apiUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      messages: [
        {
          role: 'system',
          content:
            'You are a warm, concise companion for a private long-distance couple. '
            + 'Never infer emotions or diagnose relationships. Use only the explicit '
            + 'facts in the conversation and encourage healthy, direct communication.',
        },
        ...context.slice(-12).map((content) => ({ role: 'user', content })),
        { role: 'user', content: prompt },
      ],
      temperature: 0.7,
      max_tokens: 300,
    }),
  });

  if (!response.ok) {
    throw new CompanionProviderError(`AI provider returned ${response.status}.`);
  }

  const payload = await response.json() as {
    choices?: Array<{ message?: { content?: string } }>;
    output_text?: string;
  };
  const text = payload.choices?.[0]?.message?.content?.trim()
    ?? payload.output_text?.trim()
    ?? '';
  if (!text) {
    throw new CompanionProviderError('AI provider returned no text.');
  }

  return {
    text,
    model,
    provider: new URL(apiUrl).hostname,
    createdAt: Date.now(),
  };
}
