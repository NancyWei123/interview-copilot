import { CircleAlert } from "lucide-react";
import { translate } from "../i18n";
import type {
  AnswerLanguage,
  ProviderId,
  ProviderStatus,
  UiLanguage,
} from "../types";

interface Props {
  uiLanguage: UiLanguage;
  providers: ProviderStatus[];
  provider: ProviderId;
  model: string;
  answerLanguage: AnswerLanguage;
  onProvider(provider: ProviderId, defaultModel: string): void;
  onModel(model: string): void;
  onLanguage(language: AnswerLanguage): void;
  compact?: boolean;
}

export function ModelControls({
  uiLanguage,
  providers,
  provider,
  model,
  answerLanguage,
  onProvider,
  onModel,
  onLanguage,
  compact,
}: Props) {
  const t = (key: Parameters<typeof translate>[1]) =>
    translate(uiLanguage, key);
  const selected = providers.find((item) => item.id === provider);
  return (
    <div className={`model-controls ${compact ? "compact" : ""}`}>
      <label>
        <span>{t("provider")}</span>
        <select
          value={provider}
          onChange={(event) => {
            const next = providers.find(
              (item) => item.id === event.target.value,
            );
            onProvider(
              event.target.value as ProviderId,
              next?.defaultModel || "",
            );
          }}
        >
          {providers.map((item) => (
            <option key={item.id} value={item.id}>
              {item.id === "openai"
                ? "OpenAI GPT"
                : item.id === "anthropic"
                  ? "Claude"
                  : item.id === "gemini"
                    ? "Gemini"
                    : "DeepSeek"}
              {item.configured ? "" : ` · ${t("notConfigured")}`}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span>{t("model")}</span>
        <input
          value={model}
          onChange={(event) => onModel(event.target.value)}
        />
      </label>
      <label>
        <span>{t("answerLanguage")}</span>
        <select
          value={answerLanguage}
          onChange={(event) => onLanguage(event.target.value as AnswerLanguage)}
        >
          <option value="zh">{t("chinese")}</option>
          <option value="en">{t("english")}</option>
          <option value="bilingual">{t("bilingual")}</option>
        </select>
      </label>
      {selected && !selected.configured && (
        <div className="model-warning">
          <CircleAlert size={16} /> {t("notConfigured")}
        </div>
      )}
    </div>
  );
}
