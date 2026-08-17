import { Check, Copy, Laptop, Smartphone, Timer } from "lucide-react";
import { useState } from "react";
import { translate } from "../i18n";
import type { DesktopRuntimeInfo, UiLanguage } from "../types";
import { formatExpiry } from "../utils";

interface Props {
  runtime: DesktopRuntimeInfo;
  language: UiLanguage;
}

export function HostBanner({ runtime, language }: Props) {
  const [copied, setCopied] = useState("");
  const t = (key: Parameters<typeof translate>[1]) => translate(language, key);
  const address = runtime.addresses[0] || runtime.serverUrl;

  async function copy(value: string, key: string) {
    await navigator.clipboard.writeText(value);
    setCopied(key);
    window.setTimeout(() => setCopied(""), 1200);
  }

  return (
    <section className="host-banner">
      <div className="host-title">
        <Laptop size={19} />
        <strong>{t("hostCardTitle")}</strong>
      </div>
      <div className="host-detail">
        <Smartphone size={17} />
        <div>
          <small>{t("phoneAddress")}</small>
          <code>{address}</code>
        </div>
        <button
          className="icon-button small"
          onClick={() => void copy(address, "address")}
        >
          {copied === "address" ? <Check size={15} /> : <Copy size={15} />}
        </button>
      </div>
      <div className="host-detail pair-code-detail">
        <div>
          <small>{t("pairCode")}</small>
          <strong>{runtime.pairCode}</strong>
        </div>
        <button
          className="icon-button small"
          onClick={() => void copy(runtime.pairCode, "code")}
        >
          {copied === "code" ? <Check size={15} /> : <Copy size={15} />}
        </button>
      </div>
      <div className="host-expiry">
        <Timer size={14} /> {t("pairExpires")}{" "}
        {formatExpiry(runtime.pairCodeExpiresAt, language)}
      </div>
    </section>
  );
}
