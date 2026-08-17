import { AppError } from "../errors.js";
import type { ServerConfig } from "../config.js";
import type { AnswerProvider, ProviderId } from "../types.js";
import { AnthropicProvider } from "./anthropic.js";
import { DeepSeekProvider } from "./deepseek.js";
import { GeminiProvider } from "./gemini.js";
import { OpenAiProvider } from "./openai.js";

export class ProviderRegistry {
  private readonly providers: Map<ProviderId, AnswerProvider>;

  constructor(providers: AnswerProvider[]) {
    this.providers = new Map(
      providers.map((provider) => [provider.id, provider]),
    );
  }

  get(id: ProviderId): AnswerProvider {
    const provider = this.providers.get(id);
    if (!provider) {
      throw new AppError(
        "PROVIDER_UNKNOWN",
        `Unknown provider: ${id}`,
        400,
        false,
      );
    }
    return provider;
  }

  status() {
    return [...this.providers.values()].map((provider) => ({
      id: provider.id,
      configured: provider.isConfigured(),
      defaultModel: provider.defaultModel,
      capabilities: provider.capabilities(),
    }));
  }
}

export function createProviderRegistry(config: ServerConfig): ProviderRegistry {
  return new ProviderRegistry([
    new OpenAiProvider(
      config.providers.openai.apiKey,
      config.providers.openai.model,
      config.providers.openai.baseUrl,
    ),
    new AnthropicProvider(
      config.providers.anthropic.apiKey,
      config.providers.anthropic.model,
      config.providers.anthropic.baseUrl,
    ),
    new GeminiProvider(
      config.providers.gemini.apiKey,
      config.providers.gemini.model,
      config.providers.gemini.baseUrl,
    ),
    new DeepSeekProvider(
      config.providers.deepseek.apiKey,
      config.providers.deepseek.model,
      config.providers.deepseek.baseUrl,
    ),
  ]);
}
