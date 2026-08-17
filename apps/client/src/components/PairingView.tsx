import { Laptop, Link2, ShieldCheck, Wifi } from "lucide-react";
import { useState, type FormEvent } from "react";
import { translate } from "../i18n";
import type { Settings, UiLanguage } from "../types";

interface Props {
  settings: Settings;
  busy: boolean;
  error?: string;
  onUiLanguage(language: UiLanguage): void;
  onPair(input: {
    serverUrl: string;
    code: string;
    deviceName: string;
  }): Promise<void>;
}

export function PairingView({
  settings,
  busy,
  error,
  onUiLanguage,
  onPair,
}: Props) {
  const [serverUrl, setServerUrl] = useState(settings.serverUrl);
  const [code, setCode] = useState("");
  const [deviceName, setDeviceName] = useState("Nancy’s phone");
  const t = (key: Parameters<typeof translate>[1]) =>
    translate(settings.uiLanguage, key);

  async function submit(event: FormEvent) {
    event.preventDefault();
    await onPair({ serverUrl, code, deviceName });
  }

  return (
    <div className="pair-shell">
      <div className="language-toggle floating">
        <button
          className={settings.uiLanguage === "zh" ? "active" : ""}
          onClick={() => onUiLanguage("zh")}
        >
          中文
        </button>
        <button
          className={settings.uiLanguage === "en" ? "active" : ""}
          onClick={() => onUiLanguage("en")}
        >
          EN
        </button>
      </div>
      <section className="pair-hero">
        <div className="brand-mark large">E</div>
        <p className="eyebrow">ECHOPILOT</p>
        <h1>{t("pairTitle")}</h1>
        <p>{t("pairIntro")}</p>
        <div className="pair-benefits">
          <span>
            <Wifi size={18} /> Same Wi-Fi
          </span>
          <span>
            <ShieldCheck size={18} /> Keys stay on PC
          </span>
          <span>
            <Laptop size={18} /> Windows host
          </span>
        </div>
      </section>
      <form className="pair-card" onSubmit={submit}>
        <label>
          <span>{t("serverAddress")}</span>
          <div className="input-with-icon">
            <Wifi size={18} />
            <input
              value={serverUrl}
              onChange={(event) => setServerUrl(event.target.value)}
              placeholder="http://192.168.1.20:8787"
              inputMode="url"
              autoCapitalize="none"
              required
            />
          </div>
        </label>
        <label>
          <span>{t("pairCode")}</span>
          <div className="code-input-wrap">
            <input
              className="code-input"
              value={code}
              onChange={(event) =>
                setCode(event.target.value.replace(/\D/g, "").slice(0, 6))
              }
              placeholder="000000"
              inputMode="numeric"
              pattern="\d{6}"
              required
            />
          </div>
        </label>
        <label>
          <span>{t("deviceName")}</span>
          <div className="input-with-icon">
            <Laptop size={18} />
            <input
              value={deviceName}
              onChange={(event) => setDeviceName(event.target.value)}
              maxLength={80}
              required
            />
          </div>
        </label>
        {error && <div className="inline-error">{error}</div>}
        <button
          className="primary-button full"
          type="submit"
          disabled={busy || code.length !== 6}
        >
          <Link2 size={18} /> {busy ? t("pairing") : t("connect")}
        </button>
        <p className="form-hint">{t("pairHint")}</p>
      </form>
    </div>
  );
}
