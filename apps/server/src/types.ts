export type ProviderId = "openai" | "anthropic" | "gemini" | "deepseek";
export type AnswerLanguage = "zh" | "en" | "bilingual";

export interface AnswerImage {
  id: string;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  base64: string;
}

export interface AnswerRequest {
  questionId: string;
  question: string;
  language: AnswerLanguage;
  model: string;
  images: AnswerImage[];
  signal?: AbortSignal;
}

export interface ProviderCapabilities {
  vision: boolean;
  streaming: boolean;
}

export interface AnswerProvider {
  readonly id: ProviderId;
  readonly defaultModel: string;
  capabilities(): ProviderCapabilities;
  isConfigured(): boolean;
  stream(request: AnswerRequest): AsyncIterable<string>;
}

export interface StoredImage {
  id: string;
  mimeType: AnswerImage["mimeType"];
  fileName: string;
  source: "upload" | "phone-camera" | "screen" | "webcam";
  idempotencyKey?: string;
  createdAt: string;
}

export interface StoredAnswer {
  provider: ProviderId;
  model: string;
  language: AnswerLanguage;
  text: string;
  createdAt: string;
}

export interface Question {
  id: string;
  text: string;
  language: AnswerLanguage;
  images: StoredImage[];
  answer?: StoredAnswer;
  createdAt: string;
  updatedAt: string;
}

export interface CaptureResult {
  dataUrl: string;
  source: "screen" | "webcam";
}

export type CaptureHandler = (
  kind: "screen" | "webcam",
  commandId: string,
) => Promise<CaptureResult>;
