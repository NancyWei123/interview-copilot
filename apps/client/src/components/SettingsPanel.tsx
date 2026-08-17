import { KeyRound, Languages, LogOut, Server, ShieldCheck } from "lucide-react";
import { translate } from "../i18n";
import type { ProviderStatus, Settings } from "../types";
import { ModelControls } from "./ModelControls";

interface Props {
  settings: Settings;
  providers: ProviderStatus[];
  onSettings(patch: Partial<Settings>): void;
  onDisconnect(): Promise<void>;
}

export function SettingsPanel({
  settings,
  providers,
  onSettings,
  onDisconnect,
}: Props) {
  const t = (key: Parameters<typeof translate>[1]) =>
    translate(settings.uiLanguage, key);
  return (
    <div className="settings-layout">
      <section className="panel settings-card">
        <div className="settings-title">
          <Server size={20} />
          <div>
            <h2>{t("connection")}</h2>
            <p>{t("hostCardTitle")}</p>
          </div>
        </div>
        <label>
          <span>{t("serverAddress")}</span>
          <input
            value={settings.serverUrl}
            onChange={(event) => onSettings({ serverUrl: event.target.value })}
          />
        </label>
        <div className="security-note">
          <ShieldCheck size={18} /> {t("apiKeysHint")}
        </div>
      </section>

      <section className="panel settings-card">
        <div className="settings-title">
          <KeyRound size={20} />
          <div>
            <h2>{t("provider")}</h2>
            <p>GPT · Gemini · Claude · DeepSeek</p>
          </div>
        </div>
        <ModelControls
          uiLanguage={settings.uiLanguage}
          providers={providers}
          provider={settings.provider}
          model={settings.model}
          answerLanguage={settings.answerLanguage}
          onProvider={(provider, defaultModel) =>
            onSettings({ provider, model: defaultModel })
          }
          onModel={(model) => onSettings({ model })}
          onLanguage={(answerLanguage) => onSettings({ answerLanguage })}
        />
        <div className="provider-status-list">
          {providers.map((provider) => (
            <div key={provider.id}>
              <span
                className={`status-dot ${provider.configured ? "ok" : ""}`}
              />
              <strong>{provider.id}</strong>
              <small>
                {provider.configured ? t("configured") : t("notConfigured")}
              </small>
            </div>
          ))}
        </div>
      </section>

      <section className="panel settings-card">
        <div className="settings-title">
          <Languages size={20} />
          <div>
            <h2>{t("uiLanguage")}</h2>
            <p>中文 / English</p>
          </div>
        </div>
        <div className="language-toggle settings-toggle">
          <button
            className={settings.uiLanguage === "zh" ? "active" : ""}
            onClick={() => onSettings({ uiLanguage: "zh" })}
          >
            中文
          </button>
          <button
            className={settings.uiLanguage === "en" ? "active" : ""}
            onClick={() => onSettings({ uiLanguage: "en" })}
          >
            English
          </button>
        </div>
        <button
          className="danger-button full"
          onClick={() => void onDisconnect()}
        >
          <LogOut size={17} /> {t("disconnect")}
        </button>
      </section>
    </div>
  );
}
