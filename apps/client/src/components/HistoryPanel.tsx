import { ArrowRight, Clock3, FileQuestion } from "lucide-react";
import { translate } from "../i18n";
import type { Question, UiLanguage } from "../types";

interface Props {
  language: UiLanguage;
  questions: Question[];
  onOpen(question: Question): void;
}

export function HistoryPanel({ language, questions, onOpen }: Props) {
  const t = (key: Parameters<typeof translate>[1]) => translate(language, key);
  return (
    <section className="panel history-panel">
      <div className="panel-heading">
        <div>
          <span className="section-kicker">
            <Clock3 size={15} /> LOCAL HISTORY
          </span>
          <h2>{t("history")}</h2>
        </div>
      </div>
      {questions.length ? (
        <div className="history-list">
          {questions.map((question) => (
            <article className="history-item" key={question.id}>
              <div className="history-icon">
                <FileQuestion size={20} />
              </div>
              <div className="history-copy">
                <h3>
                  {question.text || `${question.images.length} ${t("images")}`}
                </h3>
                <p>
                  {new Intl.DateTimeFormat(
                    language === "zh" ? "zh-CN" : "en-AU",
                    {
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    },
                  ).format(new Date(question.updatedAt))}
                  {" · "}
                  {question.images.length} {t("images")}
                  {question.answer ? ` · ${question.answer.provider}` : ""}
                </p>
              </div>
              <button
                className="secondary-button"
                onClick={() => onOpen(question)}
              >
                {t("openQuestion")} <ArrowRight size={16} />
              </button>
            </article>
          ))}
        </div>
      ) : (
        <div className="empty-state tall">
          <Clock3 size={34} />
          <p>{t("historyEmpty")}</p>
        </div>
      )}
    </section>
  );
}
