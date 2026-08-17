export type ProviderId = "openai" | "anthropic" | "gemini" | "deepseek";
export type AnswerLanguage = "zh" | "en" | "bilingual";
export type UiLanguage = "zh" | "en";

export interface ProviderStatus {
  id: ProviderId;
  configured: boolean;
  defaultModel: string;
  capabilities: { vision: boolean; streaming: boolean };
}

export interface Discovery {
  deviceName: string;
  providers: ProviderStatus[];
  transcriptionConfigured: boolean;
  imageLimits: { maxImages: number; maxImageBytes: number };
}

export interface StoredImage {
  id: string;
  mimeType: string;
  fileName: string;
  source: "upload" | "phone-camera" | "screen" | "webcam";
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

export interface Settings {
  serverUrl: string;
  token: string;
  tokenExpiresAt: number;
  provider: ProviderId;
  model: string;
  answerLanguage: AnswerLanguage;
  uiLanguage: UiLanguage;
  autoAnswer: boolean;
  consentAccepted: boolean;
}

export interface TranscriptSegment {
  itemId: string;
  text: string;
  final: boolean;
}

export interface DesktopRuntimeInfo {
  serverUrl: string;
  addresses: string[];
  token: string;
  tokenExpiresAt: number;
  pairCode: string;
  pairCodeExpiresAt: number;
  platform: "windows";
}

export interface RemoteCaptureRequest {
  requestId: string;
  kind: "webcam";
}

export interface DesktopBridge {
  getRuntimeInfo(): Promise<DesktopRuntimeInfo>;
  onRemoteCapture(
    listener: (request: RemoteCaptureRequest) => void,
  ): () => void;
  submitRemoteCapture(result: {
    requestId: string;
    dataUrl?: string;
    error?: string;
  }): Promise<void>;
}
