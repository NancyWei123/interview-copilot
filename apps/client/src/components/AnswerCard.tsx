import { Bot, Copy, Square, WandSparkles } from "lucide-react";
import { useState } from "react";
import { translate } from "../i18n";
import type { ProviderId, UiLanguage } from "../types";

interface Props {
  language: UiLanguage;
  answer: string;
  generating: boolean;
  provider?: ProviderId;
  model?: string;
  onStop(): void;
}

export function AnswerCard({
  language,
  answer,
  generating,
  provider,
  model,
  onStop,
}: Props) {
  const [copied, setCopied] = useState(false);
  const t = (key: Parameters<typeof translate>[1]) => translate(language, key);
  return (
    <section className="panel answer-panel">
      <div className="panel-heading">
        <div>
          <span className="section-kicker">
            <WandSparkles size={15} /> AI COACH
          </span>
          <h2>{t("answer")}</h2>
        </div>
        <div className="answer-actions">
          {generating && (
            <button className="danger-ghost" onClick={onStop}>
              <Square size={15} /> {t("stopAnswer")}
            </button>
          )}
          {answer && (
            <button
              className="icon-button"
              aria-label={t("copy")}
              onClick={async () => {
                await navigator.clipboard.writeText(answer);
                setCopied(true);
                window.setTimeout(() => setCopied(false), 1200);
              }}
            >
              <Copy size={18} />
            </button>
          )}
        </div>
      </div>
      {(provider || model) && (
        <div className="answer-meta">
          <Bot size={14} /> {provider}
          {model ? ` · ${model}` : ""}
          {copied ? ` · ${t("copied")}` : ""}
        </div>
      )}
      <div
        className={`answer-body ${!answer ? "empty" : ""}`}
        aria-live="polite"
      >
        {answer || t("answerPlaceholder")}
        {generating && <span className="typing-cursor" />}
      </div>
    </section>
  );
}
