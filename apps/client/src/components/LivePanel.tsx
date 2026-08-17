import { Capacitor } from "@capacitor/core";
import {
  Captions,
  Eraser,
  Mic,
  MonitorUp,
  Radio,
  Send,
  Square,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { EchoPilotApi } from "../api";
import { CaptionSession, type AudioSource } from "../audio";
import { translate } from "../i18n";
import type { Settings, TranscriptSegment } from "../types";
import { looksLikeQuestion } from "../utils";
import { AnswerCard } from "./AnswerCard";

interface Props {
  api: EchoPilotApi;
  settings: Settings;
  answer: string;
  generating: boolean;
  answerModel?: string;
  answerProvider?: Settings["provider"];
  runWithConsent(action: () => void): void;
  onAutoAnswer(value: boolean): void;
  onQuestion(text: string, generate: boolean): void;
  onError(message: string): void;
  onStopAnswer(): void;
}

export function LivePanel({
  api,
  settings,
  answer,
  generating,
  answerModel,
  answerProvider,
  runWithConsent,
  onAutoAnswer,
  onQuestion,
  onError,
  onStopAnswer,
}: Props) {
  const [source, setSource] = useState<AudioSource>(
    window.desktopBridge ? "system" : "microphone",
  );
  const [status, setStatus] = useState<"idle" | "connecting" | "ready">("idle");
  const [segments, setSegments] = useState<TranscriptSegment[]>([]);
  const session = useRef<CaptionSession | undefined>(undefined);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const t = (key: Parameters<typeof translate>[1]) =>
    translate(settings.uiLanguage, key);

  const transcript = useMemo(
    () =>
      segments
        .map((segment) => segment.text.trim())
        .filter(Boolean)
        .join(" "),
    [segments],
  );

  useEffect(
    () => () => {
      void session.current?.stop();
    },
    [],
  );

  function updateDelta(itemId: string, delta: string) {
    setSegments((current) => {
      const index = current.findIndex((segment) => segment.itemId === itemId);
      if (index < 0) return [...current, { itemId, text: delta, final: false }];
      return current.map((segment, itemIndex) =>
        itemIndex === index
          ? { ...segment, text: segment.text + delta }
          : segment,
      );
    });
  }

  function complete(itemId: string, text: string) {
    setSegments((current) => {
      const index = current.findIndex((segment) => segment.itemId === itemId);
      if (index < 0) return [...current, { itemId, text, final: true }];
      return current.map((segment, itemIndex) =>
        itemIndex === index ? { itemId, text, final: true } : segment,
      );
    });
    if (settingsRef.current.autoAnswer && looksLikeQuestion(text))
      onQuestion(text, true);
  }

  async function start() {
    const platform = Capacitor.getPlatform();
    if (source === "system" && (platform === "android" || platform === "ios")) {
      onError(t("mobileSystemUnsupported"));
      return;
    }
    setStatus("connecting");
    const next = new CaptionSession(api.transcriptionUrl(), {
      onStatus(nextStatus) {
        setStatus(
          nextStatus === "ready"
            ? "ready"
            : nextStatus === "connecting"
              ? "connecting"
              : "idle",
        );
      },
      onDelta: updateDelta,
      onCompleted: complete,
      onError(error) {
        onError(error.message);
        setStatus("idle");
      },
    });
    session.current = next;
    try {
      await next.start(source, settings.answerLanguage);
    } catch (error) {
      await next.stop();
      setStatus("idle");
      onError(error instanceof Error ? error.message : String(error));
    }
  }

  async function stop() {
    await session.current?.stop();
    session.current = undefined;
    setStatus("idle");
  }

  return (
    <div className="content-grid live-grid">
      <section className="panel transcript-panel">
        <div className="panel-heading">
          <div>
            <span className="section-kicker">
              <Captions size={15} /> LIVE TRANSCRIPT
            </span>
            <h2>{t("liveCaption")}</h2>
          </div>
          {status !== "idle" && (
            <div className={`recording-pill ${status}`}>
              <span className="recording-dot" />
              {status === "ready" ? t("listening") : t("connectingCaption")}
            </div>
          )}
        </div>
        <div className="audio-source-tabs">
          <button
            className={source === "system" ? "active" : ""}
            disabled={status !== "idle"}
            onClick={() => setSource("system")}
          >
            <MonitorUp size={17} /> {t("systemAudio")}
          </button>
          <button
            className={source === "microphone" ? "active" : ""}
            disabled={status !== "idle"}
            onClick={() => setSource("microphone")}
          >
            <Mic size={17} /> {t("microphone")}
          </button>
        </div>
        <div
          className={`transcript-body ${transcript ? "" : "empty"}`}
          aria-live="polite"
        >
          {segments.length ? (
            segments.map((segment) => (
              <span
                key={segment.itemId}
                className={segment.final ? "final-segment" : "partial-segment"}
              >
                {segment.text}{" "}
              </span>
            ))
          ) : (
            <div className="empty-state">
              <Radio size={28} />
              <p>
                {status === "ready"
                  ? t("waitingForSpeech")
                  : t("readyToListen")}
              </p>
            </div>
          )}
        </div>
        <div className="transcript-actions">
          {status === "idle" ? (
            <button
              className="primary-button"
              onClick={() => runWithConsent(() => void start())}
            >
              <Radio size={18} /> {t("startCaptions")}
            </button>
          ) : (
            <button className="stop-button" onClick={() => void stop()}>
              <Square size={17} /> {t("stopCaptions")}
            </button>
          )}
          <button
            className="secondary-button"
            disabled={!transcript}
            onClick={() => onQuestion(transcript, false)}
          >
            <Send size={17} /> {t("useAsQuestion")}
          </button>
          <button
            className="ghost-button"
            disabled={!transcript}
            onClick={() => setSegments([])}
          >
            <Eraser size={17} /> {t("clearTranscript")}
          </button>
        </div>
        <label className="toggle-row">
          <input
            type="checkbox"
            checked={settings.autoAnswer}
            onChange={(event) => onAutoAnswer(event.target.checked)}
          />
          <span className="toggle" />
          <span>{t("autoAnswer")}</span>
        </label>
      </section>
      <AnswerCard
        language={settings.uiLanguage}
        answer={answer}
        generating={generating}
        provider={answerProvider}
        model={answerModel}
        onStop={onStopAnswer}
      />
    </div>
  );
}
