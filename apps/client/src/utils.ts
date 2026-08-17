import type { UiLanguage } from "./types";

export function normalizeServerUrl(value: string): string {
  const trimmed = value.trim().replace(/\/$/, "");
  if (!/^https?:\/\//i.test(trimmed)) return `http://${trimmed}`;
  return trimmed;
}

export function toWebSocketUrl(serverUrl: string, path: string): string {
  const url = new URL(path, `${normalizeServerUrl(serverUrl)}/`);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  return url.toString();
}

export function looksLikeQuestion(text: string): boolean {
  const value = text.trim();
  if (value.length < 5) return false;
  return (
    /[?？]\s*$/.test(value) ||
    /^(what|why|how|when|where|who|which|can you|could you|would you|tell me|describe|explain|walk me)/i.test(
      value,
    ) ||
    /^(请|你能|你可以|为什么|怎么|如何|什么|哪|谁|介绍一下|说说|讲讲|描述|解释)/.test(
      value,
    )
  );
}

export function formatExpiry(timestamp: number, language: UiLanguage): string {
  return new Intl.DateTimeFormat(language === "zh" ? "zh-CN" : "en-AU", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(timestamp));
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () =>
      reject(reader.error || new Error("Could not read image."));
    reader.readAsDataURL(file);
  });
}

export function pcm16Base64(samples: Float32Array, inputRate: number): string {
  const outputRate = 24_000;
  const ratio = inputRate / outputRate;
  const length = Math.max(1, Math.floor(samples.length / ratio));
  const pcm = new Int16Array(length);
  for (let outputIndex = 0; outputIndex < length; outputIndex += 1) {
    const start = Math.floor(outputIndex * ratio);
    const end = Math.min(samples.length, Math.floor((outputIndex + 1) * ratio));
    let sum = 0;
    for (let inputIndex = start; inputIndex < end; inputIndex += 1) {
      sum += samples[inputIndex] || 0;
    }
    const sample = Math.max(-1, Math.min(1, sum / Math.max(1, end - start)));
    pcm[outputIndex] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
  }
  const bytes = new Uint8Array(pcm.buffer);
  let binary = "";
  const block = 0x8000;
  for (let index = 0; index < bytes.length; index += block) {
    binary += String.fromCharCode(...bytes.subarray(index, index + block));
  }
  return btoa(binary);
}

export function rms(samples: Float32Array): number {
  let total = 0;
  for (const sample of samples) total += sample * sample;
  return Math.sqrt(total / Math.max(1, samples.length));
}
