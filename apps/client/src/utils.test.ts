import { describe, expect, it } from "vitest";
import {
  looksLikeQuestion,
  normalizeServerUrl,
  pcm16Base64,
  toWebSocketUrl,
} from "./utils";

describe("client utilities", () => {
  it("detects common English and Chinese interview questions", () => {
    expect(looksLikeQuestion("How would you design a matching engine?")).toBe(
      true,
    );
    expect(looksLikeQuestion("请介绍一下你做过的风控项目")).toBe(true);
    expect(looksLikeQuestion("This is a short statement.")).toBe(false);
  });

  it("normalizes local HTTP and WebSocket addresses", () => {
    expect(normalizeServerUrl("192.168.1.2:8787/")).toBe(
      "http://192.168.1.2:8787",
    );
    expect(toWebSocketUrl("https://host.test", "/ws/transcribe")).toBe(
      "wss://host.test/ws/transcribe",
    );
  });

  it("downsamples float audio into little-endian PCM16 base64", () => {
    const input = new Float32Array(48_000).fill(0.5);
    const bytes = Uint8Array.from(atob(pcm16Base64(input, 48_000)), (char) =>
      char.charCodeAt(0),
    );
    expect(bytes.byteLength).toBe(24_000 * 2);
    const samples = new Int16Array(bytes.buffer);
    expect(samples[0]).toBeGreaterThan(16_000);
    expect(samples[0]).toBeLessThan(16_500);
  });
});
