import { safeProviderError } from "../errors.js";
import { buildInterviewPrompt } from "../prompt.js";
import { iterateSseData } from "../sse.js";
import type { AnswerProvider, AnswerRequest } from "../types.js";
import { assertVisionSupport, parseJson, requireApiKey } from "./base.js";

interface DeepSeekChunk {
  choices?: Array<{ delta?: { content?: string } }>;
  error?: { message?: string };
}

export class DeepSeekProvider implements AnswerProvider {
  readonly id = "deepseek" as const;

  constructor(
    private readonly apiKey: string | undefined,
    public readonly defaultModel: string,
    private readonly baseUrl: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  capabilities() {
    return { vision: false, streaming: true };
  }

  isConfigured(): boolean {
    return Boolean(this.apiKey);
  }

  async *stream(request: AnswerRequest): AsyncIterable<string> {
    assertVisionSupport("DeepSeek", request, false);
    const apiKey = requireApiKey("DeepSeek", this.apiKey);
    const response = await this.fetchImpl(`${this.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: request.model || this.defaultModel,
        messages: [
          { role: "system", content: buildInterviewPrompt(request.language) },
          { role: "user", content: request.question },
        ],
        stream: true,
        temperature: 0.3,
        max_tokens: 1800,
      }),
      signal: request.signal ?? null,
    });
    if (!response.ok) {
      throw safeProviderError(
        "DeepSeek",
        response.status,
        await response.text(),
      );
    }
    if (!response.body) throw safeProviderError("DeepSeek", 502, "");

    for await (const data of iterateSseData(response.body)) {
      if (data === "[DONE]") break;
      const chunk = parseJson<DeepSeekChunk>(data);
      if (!chunk) continue;
      if (chunk.error) {
        throw safeProviderError(
          "DeepSeek",
          502,
          JSON.stringify({ error: { message: chunk.error.message } }),
        );
      }
      const text = chunk.choices?.[0]?.delta?.content;
      if (text) yield text;
    }
  }
}
