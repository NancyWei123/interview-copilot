import { AppError } from "../errors.js";
import type { AnswerRequest } from "../types.js";

export function requireApiKey(
  provider: string,
  apiKey: string | undefined,
): string {
  if (!apiKey) {
    throw new AppError(
      "PROVIDER_NOT_CONFIGURED",
      `${provider} API key is not configured on the Windows host.`,
      400,
      false,
    );
  }
  return apiKey;
}

export function assertVisionSupport(
  provider: string,
  request: AnswerRequest,
  supported: boolean,
): void {
  if (!supported && request.images.length > 0) {
    throw new AppError(
      "MODEL_INPUT_MODALITY_UNSUPPORTED",
      `${provider} is configured as text-only and cannot answer a question with images. Choose GPT, Gemini, or Claude, or remove the images.`,
      400,
      false,
    );
  }
}

export function parseJson<T>(value: string): T | undefined {
  try {
    return JSON.parse(value) as T;
  } catch {
    return undefined;
  }
}
