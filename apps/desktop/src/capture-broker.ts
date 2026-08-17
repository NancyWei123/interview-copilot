export interface WebcamCaptureResult {
  requestId: string;
  dataUrl?: string;
  error?: string;
}

interface PendingCapture {
  resolve(value: { dataUrl: string; source: "webcam" }): void;
  reject(reason: Error): void;
  timeout: ReturnType<typeof setTimeout>;
}

export class CaptureBroker {
  private readonly pending = new Map<string, PendingCapture>();

  constructor(private readonly timeoutMs = 30_000) {}

  request(
    requestId: string,
    dispatch: () => void,
  ): Promise<{ dataUrl: string; source: "webcam" }> {
    if (this.pending.has(requestId)) {
      return Promise.reject(new Error("Duplicate capture command."));
    }
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pending.delete(requestId);
        reject(new Error("Webcam capture timed out."));
      }, this.timeoutMs);
      this.pending.set(requestId, { resolve, reject, timeout });
      dispatch();
    });
  }

  complete(result: WebcamCaptureResult): boolean {
    const pending = this.pending.get(result.requestId);
    if (!pending) return false;
    clearTimeout(pending.timeout);
    this.pending.delete(result.requestId);
    if (result.error || !result.dataUrl) {
      pending.reject(new Error(result.error || "Webcam returned no image."));
    } else {
      pending.resolve({ dataUrl: result.dataUrl, source: "webcam" });
    }
    return true;
  }

  rejectAll(message: string): void {
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timeout);
      pending.reject(new Error(message));
    }
    this.pending.clear();
  }

  size(): number {
    return this.pending.size;
  }
}
