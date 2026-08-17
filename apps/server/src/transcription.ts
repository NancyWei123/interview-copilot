import WebSocket from "ws";
import { AppError } from "./errors.js";

export interface TranscriptionStartOptions {
  languages?: string[];
  prompt?: string;
  keywords?: string[];
}

export interface TranscriptionEvent {
  type: "ready" | "transcript.delta" | "transcript.completed" | "error";
  itemId?: string;
  text?: string;
  code?: string;
  message?: string;
}

interface OpenAiRealtimeEvent {
  type?: string;
  item_id?: string;
  delta?: string;
  transcript?: string;
  error?: { code?: string; message?: string };
}

export class OpenAIRealtimeTranscriber {
  private upstream?: WebSocket;
  private ready = false;
  private closed = false;

  constructor(
    private readonly apiKey: string | undefined,
    private readonly model: string,
    private readonly baseUrl: string,
    private readonly emit: (event: TranscriptionEvent) => void,
  ) {}

  start(options: TranscriptionStartOptions): void {
    if (this.closed)
      throw new AppError("TRANSCRIPTION_CLOSED", "Session is closed.");
    if (this.upstream) return;
    if (!this.apiKey) {
      throw new AppError(
        "TRANSCRIPTION_NOT_CONFIGURED",
        "OPENAI_API_KEY is required for realtime captions.",
        400,
      );
    }

    const realtimeUrl = this.realtimeUrl();
    this.upstream = new WebSocket(realtimeUrl, {
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "OpenAI-Beta": "realtime=v1",
      },
    });
    this.upstream.on("open", () => {
      const transcription: Record<string, unknown> = {
        model: this.model,
        delay: "low",
      };
      if (options.languages?.length)
        transcription.languages = options.languages;
      if (options.prompt?.trim())
        transcription.prompt = options.prompt.trim().slice(0, 1000);
      if (options.keywords?.length) {
        transcription.keywords = options.keywords
          .map((keyword) => keyword.replace(/[<>\r\n]/g, "").trim())
          .filter(Boolean)
          .slice(0, 50);
      }
      this.upstream?.send(
        JSON.stringify({
          type: "session.update",
          session: {
            type: "transcription",
            audio: {
              input: {
                format: { type: "audio/pcm", rate: 24000 },
                transcription,
                turn_detection: null,
              },
            },
          },
        }),
      );
    });
    this.upstream.on("message", (raw) =>
      this.handleUpstreamMessage(raw.toString()),
    );
    this.upstream.on("error", () => {
      this.emit({
        type: "error",
        code: "TRANSCRIPTION_UPSTREAM_ERROR",
        message: "Realtime transcription connection failed.",
      });
    });
    this.upstream.on("close", () => {
      this.ready = false;
      if (!this.closed) {
        this.emit({
          type: "error",
          code: "TRANSCRIPTION_DISCONNECTED",
          message: "Realtime transcription connection closed.",
        });
      }
    });
  }

  append(base64Pcm16: string): void {
    this.send({ type: "input_audio_buffer.append", audio: base64Pcm16 });
  }

  commit(): void {
    this.send({ type: "input_audio_buffer.commit" });
  }

  close(): void {
    this.closed = true;
    this.ready = false;
    this.upstream?.close(1000, "client stopped");
  }

  private send(event: Record<string, unknown>): void {
    if (!this.ready || this.upstream?.readyState !== WebSocket.OPEN) {
      throw new AppError(
        "TRANSCRIPTION_NOT_READY",
        "Realtime transcription is not ready yet.",
        409,
        true,
      );
    }
    this.upstream.send(JSON.stringify(event));
  }

  private handleUpstreamMessage(raw: string): void {
    let event: OpenAiRealtimeEvent;
    try {
      event = JSON.parse(raw) as OpenAiRealtimeEvent;
    } catch {
      return;
    }
    if (event.type === "conversation.item.input_audio_transcription.delta") {
      this.emit({
        type: "transcript.delta",
        itemId: event.item_id || "unknown",
        text: event.delta || "",
      });
    }
    if (event.type === "session.updated" && !this.ready) {
      this.ready = true;
      this.emit({ type: "ready" });
    }
    if (
      event.type === "conversation.item.input_audio_transcription.completed"
    ) {
      this.emit({
        type: "transcript.completed",
        itemId: event.item_id || "unknown",
        text: event.transcript || "",
      });
    }
    if (event.type === "error") {
      this.emit({
        type: "error",
        code: event.error?.code || "TRANSCRIPTION_PROVIDER_ERROR",
        message:
          event.error?.message || "Transcription provider returned an error.",
      });
    }
  }

  private realtimeUrl(): string {
    const url = new URL(this.baseUrl);
    url.protocol = url.protocol === "http:" ? "ws:" : "wss:";
    url.pathname = `${url.pathname.replace(/\/$/, "")}/realtime`;
    url.search = new URLSearchParams({ model: this.model }).toString();
    return url.toString();
  }
}
