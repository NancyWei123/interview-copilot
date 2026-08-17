import type {
  AnswerLanguage,
  Discovery,
  ProviderId,
  Question,
  StoredImage,
} from "./types";
import { normalizeServerUrl, toWebSocketUrl } from "./utils";

export class ApiError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number,
    public readonly retryable = false,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

interface ErrorBody {
  error?: { code?: string; message?: string; retryable?: boolean };
}

export class EchoPilotApi {
  constructor(
    private readonly baseUrl: string,
    private readonly token = "",
  ) {}

  withAuth(baseUrl: string, token: string): EchoPilotApi {
    return new EchoPilotApi(baseUrl, token);
  }

  async discovery(): Promise<Discovery> {
    return this.request<Discovery>("/api/discovery", {}, false);
  }

  async pair(
    code: string,
    deviceName: string,
  ): Promise<{ token: string; expiresAt: number }> {
    return this.request(
      "/api/pair",
      { method: "POST", body: JSON.stringify({ code, deviceName }) },
      false,
    );
  }

  async revoke(): Promise<void> {
    await this.request("/api/pair/current", { method: "DELETE" });
  }

  async listQuestions(): Promise<Question[]> {
    const result = await this.request<{ questions: Question[] }>(
      "/api/questions",
    );
    return result.questions;
  }

  async createQuestion(
    text: string,
    language: AnswerLanguage,
  ): Promise<Question> {
    const result = await this.request<{ question: Question }>(
      "/api/questions",
      {
        method: "POST",
        body: JSON.stringify({ text, language }),
      },
    );
    return result.question;
  }

  async updateQuestion(
    id: string,
    text: string,
    language: AnswerLanguage,
  ): Promise<Question> {
    const result = await this.request<{ question: Question }>(
      `/api/questions/${id}`,
      {
        method: "PATCH",
        body: JSON.stringify({ text, language }),
      },
    );
    return result.question;
  }

  async addImage(
    id: string,
    dataUrl: string,
    source: "upload" | "phone-camera",
    idempotencyKey: string,
  ): Promise<{ image: StoredImage; question: Question }> {
    return this.request(`/api/questions/${id}/images`, {
      method: "POST",
      body: JSON.stringify({ dataUrl, source, idempotencyKey }),
    });
  }

  async deleteImage(questionId: string, imageId: string): Promise<void> {
    await this.request(`/api/questions/${questionId}/images/${imageId}`, {
      method: "DELETE",
    });
  }

  async capture(
    questionId: string,
    kind: "screen" | "webcam",
  ): Promise<{ image: StoredImage; question: Question; commandId: string }> {
    return this.request(`/api/questions/${questionId}/capture`, {
      method: "POST",
      body: JSON.stringify({ kind, commandId: crypto.randomUUID() }),
    });
  }

  async imageObjectUrl(questionId: string, imageId: string): Promise<string> {
    const response = await fetch(
      `${normalizeServerUrl(this.baseUrl)}/api/questions/${questionId}/images/${imageId}`,
      { headers: this.token ? { Authorization: `Bearer ${this.token}` } : {} },
    );
    if (!response.ok) throw await this.errorFrom(response);
    return URL.createObjectURL(await response.blob());
  }

  async streamAnswer(
    questionId: string,
    input: { provider: ProviderId; model: string; language: AnswerLanguage },
    handlers: {
      onMeta?: (meta: { provider: ProviderId; model: string }) => void;
      onDelta: (text: string) => void;
      onDone?: (answer: string) => void;
    },
    signal?: AbortSignal,
  ): Promise<void> {
    const response = await fetch(
      `${normalizeServerUrl(this.baseUrl)}/api/questions/${questionId}/answer`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.token}`,
        },
        body: JSON.stringify(input),
        signal,
      },
    );
    if (!response.ok) throw await this.errorFrom(response);
    if (!response.body)
      throw new ApiError("EMPTY_STREAM", "Answer stream is empty.", 502, true);

    for await (const event of parseEventStream(response.body)) {
      if (event.event === "meta") handlers.onMeta?.(JSON.parse(event.data));
      if (event.event === "delta") {
        const data = JSON.parse(event.data) as { text: string };
        handlers.onDelta(data.text);
      }
      if (event.event === "done") {
        const data = JSON.parse(event.data) as { answer: string };
        handlers.onDone?.(data.answer);
      }
      if (event.event === "error") {
        const data = JSON.parse(event.data) as {
          code: string;
          message: string;
          retryable?: boolean;
        };
        throw new ApiError(
          data.code,
          data.message,
          502,
          Boolean(data.retryable),
        );
      }
    }
  }

  transcriptionUrl(): string {
    const url = new URL(toWebSocketUrl(this.baseUrl, "/ws/transcribe"));
    url.searchParams.set("token", this.token);
    return url.toString();
  }

  private async request<T>(
    path: string,
    init: RequestInit = {},
    authenticated = true,
  ): Promise<T> {
    const headers = new Headers(init.headers);
    if (init.body) headers.set("Content-Type", "application/json");
    if (authenticated && this.token)
      headers.set("Authorization", `Bearer ${this.token}`);
    const response = await fetch(`${normalizeServerUrl(this.baseUrl)}${path}`, {
      ...init,
      headers,
    });
    if (!response.ok) throw await this.errorFrom(response);
    if (response.status === 204) return undefined as T;
    return (await response.json()) as T;
  }

  private async errorFrom(response: Response): Promise<ApiError> {
    let body: ErrorBody = {};
    try {
      body = (await response.json()) as ErrorBody;
    } catch {
      body = {};
    }
    return new ApiError(
      body.error?.code || "REQUEST_FAILED",
      body.error?.message || `Request failed (${response.status}).`,
      response.status,
      Boolean(body.error?.retryable),
    );
  }
}

export interface ParsedSseEvent {
  event: string;
  data: string;
}

export async function* parseEventStream(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<ParsedSseEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const chunks = buffer.split(/\r?\n\r?\n/);
      buffer = chunks.pop() || "";
      for (const chunk of chunks) {
        const lines = chunk.split(/\r?\n/);
        const event =
          lines
            .find((line) => line.startsWith("event:"))
            ?.slice(6)
            .trim() || "message";
        const data = lines
          .filter((line) => line.startsWith("data:"))
          .map((line) => line.slice(5).trimStart())
          .join("\n");
        if (data) yield { event, data };
      }
      if (done) break;
    }
  } finally {
    reader.releaseLock();
  }
}
