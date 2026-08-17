import { Mic, ShieldCheck, X } from "lucide-react";
import { useState } from "react";
import { translate } from "../i18n";
import type { UiLanguage } from "../types";

interface Props {
  open: boolean;
  language: UiLanguage;
  onCancel(): void;
  onConfirm(): void;
}

export function ConsentModal({ open, language, onCancel, onConfirm }: Props) {
  const [checked, setChecked] = useState(false);
  const t = (key: Parameters<typeof translate>[1]) => translate(language, key);
  if (!open) return null;
  return (
    <div className="modal-backdrop" role="presentation">
      <section
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="consent-title"
      >
        <button
          className="icon-button modal-close"
          onClick={onCancel}
          aria-label={t("consentCancel")}
        >
          <X size={20} />
        </button>
        <div className="modal-icon">
          <Mic size={28} />
        </div>
        <h2 id="consent-title">{t("consentTitle")}</h2>
        <p>{t("consentBody")}</p>
        <label className="consent-check">
          <input
            type="checkbox"
            checked={checked}
            onChange={(event) => setChecked(event.target.checked)}
          />
          <span>{t("consentCheck")}</span>
        </label>
        <div className="capture-note">
          <ShieldCheck size={18} /> {t("captureVisible")}
        </div>
        <div className="modal-actions">
          <button className="secondary-button" onClick={onCancel}>
            {t("consentCancel")}
          </button>
          <button
            className="primary-button"
            disabled={!checked}
            onClick={() => {
              setChecked(false);
              onConfirm();
            }}
          >
            {t("consentContinue")}
          </button>
        </div>
      </section>
    </div>
  );
}
