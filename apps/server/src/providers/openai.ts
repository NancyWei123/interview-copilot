import { safeProviderError } from "../errors.js";
import { buildInterviewPrompt } from "../prompt.js";
import { dataUrlFor, iterateSseData } from "../sse.js";
import type { AnswerProvider, AnswerRequest } from "../types.js";
import { parseJson, requireApiKey } from "./base.js";

interface OpenAiStreamEvent {
  type?: string;
  delta?: string;
  error?: { message?: string };
  response?: { error?: { message?: string } };
}

export class OpenAiProvider implements AnswerProvider {
  readonly id = "openai" as const;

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
    const apiKey = requireApiKey("OpenAI", this.apiKey);
    const content: Array<Record<string, unknown>> = [
      { type: "input_text", text: request.question },
      ...request.images.map((image) => ({
        type: "input_image",
        image_url: dataUrlFor(image),
        detail: "high",
      })),
    ];
    const response = await this.fetchImpl(`${this.baseUrl}/responses`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: request.model || this.defaultModel,
        instructions: buildInterviewPrompt(request.language),
        input: [{ role: "user", content }],
        stream: true,
        store: false,
      }),
      signal: request.signal ?? null,
    });
    if (!response.ok) {
      throw safeProviderError("OpenAI", response.status, await response.text());
    }
    if (!response.body) throw safeProviderError("OpenAI", 502, "");

    for await (const data of iterateSseData(response.body)) {
      if (data === "[DONE]") break;
      const event = parseJson<OpenAiStreamEvent>(data);
      if (!event) continue;
      if (event.type === "response.output_text.delta" && event.delta) {
        yield event.delta;
      }
      if (event.type === "error" || event.type === "response.failed") {
        const message =
          event.error?.message || event.response?.error?.message || "";
        throw safeProviderError(
          "OpenAI",
          502,
          JSON.stringify({ error: { message } }),
        );
      }
    }
  }
}
