export class AppError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly statusCode = 400,
    public readonly retryable = false,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  if (error instanceof Error && error.name === "AbortError") {
    return new AppError(
      "REQUEST_ABORTED",
      "Request was cancelled.",
      499,
      false,
    );
  }
  return new AppError(
    "INTERNAL_ERROR",
    "Unexpected local service error.",
    500,
    true,
  );
}

export function safeProviderError(
  provider: string,
  status: number,
  responseText: string,
): AppError {
  let upstreamMessage = "";
  try {
    const parsed = JSON.parse(responseText) as {
      error?: { message?: string } | string;
      message?: string;
    };
    upstreamMessage =
      typeof parsed.error === "string"
        ? parsed.error
        : parsed.error?.message || parsed.message || "";
  } catch {
    upstreamMessage = "";
  }
  const suffix = upstreamMessage ? ` ${upstreamMessage.slice(0, 240)}` : "";
  return new AppError(
    "PROVIDER_REQUEST_FAILED",
    `${provider} request failed (${status}).${suffix}`,
    status === 429 ? 429 : status >= 500 ? 502 : 400,
    status === 429 || status >= 500,
  );
}
