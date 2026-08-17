import { resolve } from "node:path";

export interface ServerConfig {
  host: string;
  port: number;
  deviceName: string;
  dataDir: string;
  allowedOrigins: string[];
  pairCodeTtlMs: number;
  tokenTtlMs: number;
  providers: {
    openai: {
      apiKey: string | undefined;
      model: string;
      transcribeModel: string;
      baseUrl: string;
    };
    anthropic: { apiKey: string | undefined; model: string; baseUrl: string };
    gemini: { apiKey: string | undefined; model: string; baseUrl: string };
    deepseek: { apiKey: string | undefined; model: string; baseUrl: string };
  };
}

function optional(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function positiveNumber(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  return {
    host: env.HOST || "0.0.0.0",
    port: positiveNumber(env.PORT, 8787),
    deviceName: env.DEVICE_NAME || "EchoPilot Windows",
    dataDir: resolve(env.DATA_DIR || "./data"),
    allowedOrigins: (
      env.ALLOWED_ORIGINS ||
      "capacitor://localhost,http://localhost,http://localhost:5173"
    )
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean),
    pairCodeTtlMs: positiveNumber(env.PAIR_CODE_TTL_MS, 10 * 60_000),
    tokenTtlMs: positiveNumber(env.TOKEN_TTL_MS, 12 * 60 * 60_000),
    providers: {
      openai: {
        apiKey: optional(env.OPENAI_API_KEY),
        model: env.OPENAI_MODEL || "gpt-5.5",
        transcribeModel: env.OPENAI_TRANSCRIBE_MODEL || "gpt-live-transcribe",
        baseUrl: (env.OPENAI_BASE_URL || "https://api.openai.com/v1").replace(
          /\/$/,
          "",
        ),
      },
      anthropic: {
        apiKey: optional(env.ANTHROPIC_API_KEY),
        model: env.ANTHROPIC_MODEL || "claude-sonnet-4-5",
        baseUrl: (
          env.ANTHROPIC_BASE_URL || "https://api.anthropic.com/v1"
        ).replace(/\/$/, ""),
      },
      gemini: {
        apiKey: optional(env.GEMINI_API_KEY),
        model: env.GEMINI_MODEL || "gemini-2.5-flash",
        baseUrl: (
          env.GEMINI_BASE_URL ||
          "https://generativelanguage.googleapis.com/v1beta"
        ).replace(/\/$/, ""),
      },
      deepseek: {
        apiKey: optional(env.DEEPSEEK_API_KEY),
        model: env.DEEPSEEK_MODEL || "deepseek-chat",
        baseUrl: (env.DEEPSEEK_BASE_URL || "https://api.deepseek.com").replace(
          /\/$/,
          "",
        ),
      },
    },
  };
}
