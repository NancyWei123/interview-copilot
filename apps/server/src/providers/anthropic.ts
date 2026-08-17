import { safeProviderError } from "../errors.js";
import { buildInterviewPrompt } from "../prompt.js";
import { iterateSseData } from "../sse.js";
import type { AnswerProvider, AnswerRequest } from "../types.js";
import { parseJson, requireApiKey } from "./base.js";

interface AnthropicEvent {
  type?: string;
  delta?: { type?: string; text?: string };
  error?: { message?: string };
}

export class AnthropicProvider implements AnswerProvider {
  readonly id = "anthropic" as const;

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
    const apiKey = requireApiKey("Anthropic", this.apiKey);
    const content = [
      ...request.images.map((image) => ({
        type: "image",
        source: {
          type: "base64",
          media_type: image.mimeType,
          data: image.base64,
        },
      })),
      { type: "text", text: request.question },
    ];
    const response = await this.fetchImpl(`${this.baseUrl}/messages`, {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: request.model || this.defaultModel,
        max_tokens: 1800,
        system: buildInterviewPrompt(request.language),
        messages: [{ role: "user", content }],
        stream: true,
      }),
      signal: request.signal ?? null,
    });
    if (!response.ok) {
      throw safeProviderError(
        "Anthropic",
        response.status,
        await response.text(),
      );
    }
    if (!response.body) throw safeProviderError("Anthropic", 502, "");

    for await (const data of iterateSseData(response.body)) {
      const event = parseJson<AnthropicEvent>(data);
      if (!event) continue;
      if (
        event.type === "content_block_delta" &&
        event.delta?.type === "text_delta"
      ) {
        if (event.delta.text) yield event.delta.text;
      }
      if (event.type === "error") {
        throw safeProviderError(
          "Anthropic",
          502,
          JSON.stringify({ error: { message: event.error?.message } }),
        );
      }
    }
  }
}
