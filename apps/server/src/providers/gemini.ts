import { safeProviderError } from "../errors.js";
import { buildInterviewPrompt } from "../prompt.js";
import { iterateSseData } from "../sse.js";
import type { AnswerProvider, AnswerRequest } from "../types.js";
import { parseJson, requireApiKey } from "./base.js";

interface GeminiChunk {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
  }>;
  error?: { message?: string };
}

export class GeminiProvider implements AnswerProvider {
  readonly id = "gemini" as const;

  constructor(
    private readonly apiKey: string | undefined,
    public readonly defaultModel: string,
    private readonly baseUrl: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  capabilities() {
    return { vision: true, streaming: true };
  }

  isConfigured(): boolean {
    return Boolean(this.apiKey);
  }

  async *stream(request: AnswerRequest): AsyncIterable<string> {
    const apiKey = requireApiKey("Gemini", this.apiKey);
    const model = encodeURIComponent(request.model || this.defaultModel);
    const url = `${this.baseUrl}/models/${model}:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}`;
    const parts: Array<Record<string, unknown>> = [
      { text: request.question },
      ...request.images.map((image) => ({
        inline_data: { mime_type: image.mimeType, data: image.base64 },
      })),
    ];
    const response = await this.fetchImpl(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        system_instruction: {
          parts: [{ text: buildInterviewPrompt(request.language) }],
        },
        contents: [{ role: "user", parts }],
        generation_config: { max_output_tokens: 1800, temperature: 0.3 },
      }),
      signal: request.signal ?? null,
    });
    if (!response.ok) {
      throw safeProviderError("Gemini", response.status, await response.text());
    }
    if (!response.body) throw safeProviderError("Gemini", 502, "");

    for await (const data of iterateSseData(response.body)) {
      const chunk = parseJson<GeminiChunk>(data);
      if (!chunk) continue;
      if (chunk.error) {
        throw safeProviderError(
          "Gemini",
          502,
          JSON.stringify({ error: { message: chunk.error.message } }),
        );
      }
      for (const part of chunk.candidates?.[0]?.content?.parts || []) {
        if (part.text) yield part.text;
      }
    }
  }
}
