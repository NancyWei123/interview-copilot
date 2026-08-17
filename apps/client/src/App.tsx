import {
  Captions,
  CircleAlert,
  Clock3,
  Images,
  Settings as SettingsIcon,
  ShieldCheck,
  Wifi,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EchoPilotApi } from "./api";
import { captureWebcamDataUrl } from "./camera";
import { ConsentModal } from "./components/ConsentModal";
import { HistoryPanel } from "./components/HistoryPanel";
import { HostBanner } from "./components/HostBanner";
import { LivePanel } from "./components/LivePanel";
import { PairingView } from "./components/PairingView";
import { PhotoPanel } from "./components/PhotoPanel";
import { SettingsPanel } from "./components/SettingsPanel";
import { translate } from "./i18n";
import { defaultSettings, loadSettings, saveSettings } from "./storage";
import type {
  DesktopRuntimeInfo,
  Discovery,
  ProviderId,
  Question,
  Settings,
  UiLanguage,
} from "./types";
import { normalizeServerUrl } from "./utils";

type Tab = "live" | "photos" | "history" | "settings";

export default function App() {
  const [settings, setSettings] = useState<Settings>(defaultSettings);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const [hydrated, setHydrated] = useState(false);
  const [runtime, setRuntime] = useState<DesktopRuntimeInfo>();
  const [discovery, setDiscovery] = useState<Discovery>();
  const [questions, setQuestions] = useState<Question[]>([]);
  const [currentQuestion, setCurrentQuestion] = useState<Question>();
  const currentQuestionRef = useRef<Question | undefined>(undefined);
  currentQuestionRef.current = currentQuestion;
  const [tab, setTab] = useState<Tab>("live");
  const [answer, setAnswer] = useState("");
  const [answerProvider, setAnswerProvider] = useState<ProviderId>();
  const [answerModel, setAnswerModel] = useState("");
  const [generating, setGenerating] = useState(false);
  const answerAbort = useRef<AbortController | undefined>(undefined);
  const [error, setError] = useState("");
  const [pairing, setPairing] = useState(false);
  const [consentOpen, setConsentOpen] = useState(false);
  const pendingConsentAction = useRef<(() => void) | undefined>(undefined);

  const t = useCallback(
    (key: Parameters<typeof translate>[1]) =>
      translate(settings.uiLanguage, key),
    [settings.uiLanguage],
  );
  const api = useMemo(
    () => new EchoPilotApi(settings.serverUrl, settings.token),
    [settings.serverUrl, settings.token],
  );

  const patchSettings = useCallback((patch: Partial<Settings>) => {
    setSettings((current) => {
      const next = { ...current, ...patch };
      settingsRef.current = next;
      void saveSettings(next);
      return next;
    });
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      let loaded = await loadSettings();
      if (window.desktopBridge) {
        const desktopRuntime = await window.desktopBridge.getRuntimeInfo();
        if (!active) return;
        setRuntime(desktopRuntime);
        loaded = {
          ...loaded,
          serverUrl: desktopRuntime.serverUrl,
          token: desktopRuntime.token,
          tokenExpiresAt: desktopRuntime.tokenExpiresAt,
        };
        await saveSettings(loaded);
      }
      if (!active) return;
      setSettings(loaded);
      settingsRef.current = loaded;
      setHydrated(true);
    })().catch((reason) => {
      if (active) {
        setError(reason instanceof Error ? reason.message : String(reason));
        setHydrated(true);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!hydrated || !settings.token || settings.tokenExpiresAt <= Date.now())
      return;
    let active = true;
    void Promise.all([api.discovery(), api.listQuestions()])
      .then(([nextDiscovery, nextQuestions]) => {
        if (!active) return;
        setDiscovery(nextDiscovery);
        setQuestions(nextQuestions);
        if (!settingsRef.current.model) {
          const selected =
            nextDiscovery.providers.find(
              (provider) => provider.id === settingsRef.current.provider,
            ) ||
            nextDiscovery.providers.find((provider) => provider.configured) ||
            nextDiscovery.providers[0];
          if (selected)
            patchSettings({
              provider: selected.id,
              model: selected.defaultModel,
            });
        }
      })
      .catch((reason) => {
        if (active) {
          setDiscovery(undefined);
          setError(reason instanceof Error ? reason.message : String(reason));
        }
      });
    return () => {
      active = false;
    };
  }, [api, hydrated, patchSettings, settings.token, settings.tokenExpiresAt]);

  useEffect(() => {
    if (!window.desktopBridge) return;
    return window.desktopBridge.onRemoteCapture((request) => {
      void (async () => {
        if (
          !window.confirm(
            translate(settingsRef.current.uiLanguage, "remoteCaptureConfirm"),
          )
        ) {
          await window.desktopBridge?.submitRemoteCapture({
            requestId: request.requestId,
            error: translate(
              settingsRef.current.uiLanguage,
              "captureCancelled",
            ),
          });
          return;
        }
        try {
          const dataUrl = await captureWebcamDataUrl();
          await window.desktopBridge?.submitRemoteCapture({
            requestId: request.requestId,
            dataUrl,
          });
        } catch (reason) {
          await window.desktopBridge?.submitRemoteCapture({
            requestId: request.requestId,
            error: reason instanceof Error ? reason.message : String(reason),
          });
        }
      })();
    });
  }, []);

  useEffect(() => {
    if (!window.desktopBridge) return;
    const refresh = () => {
      void window.desktopBridge
        ?.getRuntimeInfo()
        .then(setRuntime)
        .catch(() => undefined);
    };
    const timer = window.setInterval(refresh, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  async function pair(input: {
    serverUrl: string;
    code: string;
    deviceName: string;
  }) {
    setPairing(true);
    setError("");
    try {
      const serverUrl = normalizeServerUrl(input.serverUrl);
      const client = new EchoPilotApi(serverUrl);
      await client.discovery();
      const result = await client.pair(input.code, input.deviceName);
      patchSettings({
        serverUrl,
        token: result.token,
        tokenExpiresAt: result.expiresAt,
      });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setPairing(false);
    }
  }

  async function disconnect() {
    await api.revoke().catch(() => undefined);
    patchSettings({ token: "", tokenExpiresAt: 0 });
    setDiscovery(undefined);
    setQuestions([]);
    setCurrentQuestion(undefined);
  }

  function runWithConsent(action: () => void) {
    if (settings.consentAccepted) {
      action();
      return;
    }
    pendingConsentAction.current = action;
    setConsentOpen(true);
  }

  async function createQuestion(text = ""): Promise<Question> {
    const question = await api.createQuestion(
      text,
      settingsRef.current.answerLanguage,
    );
    currentQuestionRef.current = question;
    setCurrentQuestion(question);
    setQuestions((current) => [
      question,
      ...current.filter((item) => item.id !== question.id),
    ]);
    setAnswer("");
    return question;
  }

  async function ensureQuestion(): Promise<Question> {
    return currentQuestionRef.current || createQuestion("");
  }

  async function generateFor(questionInput?: Question): Promise<void> {
    let question = questionInput || currentQuestionRef.current;
    if (!question) {
      setError(t("noQuestion"));
      return;
    }
    if (!question.text.trim() && question.images.length === 0) {
      setError(t("noQuestion"));
      return;
    }
    answerAbort.current?.abort();
    const controller = new AbortController();
    answerAbort.current = controller;
    setAnswer("");
    setGenerating(true);
    setError("");
    try {
      question = await api.updateQuestion(
        question.id,
        question.text,
        settingsRef.current.answerLanguage,
      );
      currentQuestionRef.current = question;
      setCurrentQuestion(question);
      await api.streamAnswer(
        question.id,
        {
          provider: settingsRef.current.provider,
          model: settingsRef.current.model,
          language: settingsRef.current.answerLanguage,
        },
        {
          onMeta(meta) {
            setAnswerProvider(meta.provider);
            setAnswerModel(meta.model);
          },
          onDelta(delta) {
            setAnswer((current) => current + delta);
          },
          onDone(finalAnswer) {
            setAnswer(finalAnswer);
          },
        },
        controller.signal,
      );
      const refreshed = await api.listQuestions();
      setQuestions(refreshed);
      const updated = refreshed.find((item) => item.id === question!.id);
      if (updated) {
        currentQuestionRef.current = updated;
        setCurrentQuestion(updated);
      }
    } catch (reason) {
      if (!(reason instanceof DOMException && reason.name === "AbortError")) {
        setError(reason instanceof Error ? reason.message : String(reason));
      }
    } finally {
      if (answerAbort.current === controller) {
        answerAbort.current = undefined;
        setGenerating(false);
      }
    }
  }

  async function transcriptQuestion(text: string, generate: boolean) {
    try {
      const question = await createQuestion(text);
      setTab("live");
      if (generate) await generateFor(question);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  }

  async function addImage(dataUrl: string, source: "upload" | "phone-camera") {
    const question = await ensureQuestion();
    const result = await api.addImage(
      question.id,
      dataUrl,
      source,
      crypto.randomUUID(),
    );
    currentQuestionRef.current = result.question;
    setCurrentQuestion(result.question);
    setQuestions((current) => [
      result.question,
      ...current.filter((item) => item.id !== question.id),
    ]);
  }

  async function deleteImage(imageId: string) {
    const question = currentQuestionRef.current;
    if (!question) return;
    await api.deleteImage(question.id, imageId);
    const updated = {
      ...question,
      images: question.images.filter((image) => image.id !== imageId),
    };
    currentQuestionRef.current = updated;
    setCurrentQuestion(updated);
  }

  async function remoteCapture(kind: "screen" | "webcam") {
    const question = await ensureQuestion();
    const result = await api.capture(question.id, kind);
    currentQuestionRef.current = result.question;
    setCurrentQuestion(result.question);
    setQuestions((current) => [
      result.question,
      ...current.filter((item) => item.id !== question.id),
    ]);
  }

  function changeQuestionText(text: string) {
    const question = currentQuestionRef.current;
    if (!question) {
      void createQuestion(text).catch((reason) => setError(String(reason)));
      return;
    }
    const updated = { ...question, text };
    currentQuestionRef.current = updated;
    setCurrentQuestion(updated);
  }

  if (!hydrated) {
    return (
      <div className="splash">
        <div className="brand-mark large">E</div>
        <span>EchoPilot</span>
      </div>
    );
  }

  const hasValidToken = Boolean(
    settings.token && settings.tokenExpiresAt > Date.now(),
  );
  if (!hasValidToken) {
    return (
      <PairingView
        settings={settings}
        busy={pairing}
        error={error}
        onUiLanguage={(uiLanguage: UiLanguage) => patchSettings({ uiLanguage })}
        onPair={pair}
      />
    );
  }

  const providers = discovery?.providers || [
    {
      id: "openai" as const,
      configured: false,
      defaultModel: "gpt-5.5",
      capabilities: { vision: true, streaming: true },
    },
    {
      id: "anthropic" as const,
      configured: false,
      defaultModel: "claude-sonnet-4-5",
      capabilities: { vision: true, streaming: true },
    },
    {
      id: "gemini" as const,
      configured: false,
      defaultModel: "gemini-2.5-flash",
      capabilities: { vision: true, streaming: true },
    },
    {
      id: "deepseek" as const,
      configured: false,
      defaultModel: "deepseek-chat",
      capabilities: { vision: false, streaming: true },
    },
  ];
  const navItems: Array<{ id: Tab; label: string; icon: typeof Captions }> = [
    { id: "live", label: t("live"), icon: Captions },
    { id: "photos", label: t("photos"), icon: Images },
    { id: "history", label: t("history"), icon: Clock3 },
    { id: "settings", label: t("settings"), icon: SettingsIcon },
  ];

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand">
          <div className="brand-mark">E</div>
          <div>
            <strong>{t("appName")}</strong>
            <span>{t("appSubtitle")}</span>
          </div>
        </div>
        <div className="header-status">
          <div className={`connection-pill ${discovery ? "online" : ""}`}>
            <Wifi size={15} /> {discovery ? t("connected") : t("disconnected")}
          </div>
          <div className="language-toggle">
            <button
              className={settings.uiLanguage === "zh" ? "active" : ""}
              onClick={() => patchSettings({ uiLanguage: "zh" })}
            >
              中
            </button>
            <button
              className={settings.uiLanguage === "en" ? "active" : ""}
              onClick={() => patchSettings({ uiLanguage: "en" })}
            >
              EN
            </button>
          </div>
        </div>
      </header>

      <div className="practice-banner">
        <ShieldCheck size={16} /> {t("practiceOnly")}
      </div>
      {runtime && (
        <HostBanner runtime={runtime} language={settings.uiLanguage} />
      )}

      <nav className="main-nav" aria-label="Main navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              className={tab === item.id ? "active" : ""}
              onClick={() => setTab(item.id)}
            >
              <Icon size={19} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <main className="main-content">
        {tab === "live" && (
          <LivePanel
            api={api}
            settings={settings}
            answer={answer}
            generating={generating}
            answerModel={answerModel}
            answerProvider={answerProvider}
            runWithConsent={runWithConsent}
            onAutoAnswer={(autoAnswer) => patchSettings({ autoAnswer })}
            onQuestion={(text, generate) =>
              void transcriptQuestion(text, generate)
            }
            onError={setError}
            onStopAnswer={() => answerAbort.current?.abort()}
          />
        )}
        {tab === "photos" && (
          <PhotoPanel
            api={api}
            settings={settings}
            providers={providers}
            question={currentQuestion}
            answer={answer}
            answerModel={answerModel}
            answerProvider={answerProvider}
            generating={generating}
            onSettings={patchSettings}
            onNewQuestion={async () => {
              await createQuestion("");
            }}
            onQuestionText={changeQuestionText}
            onAddImage={addImage}
            onDeleteImage={deleteImage}
            onRemoteCapture={remoteCapture}
            onGenerate={() => generateFor()}
            onStopAnswer={() => answerAbort.current?.abort()}
            onError={setError}
          />
        )}
        {tab === "history" && (
          <HistoryPanel
            language={settings.uiLanguage}
            questions={questions}
            onOpen={(question) => {
              currentQuestionRef.current = question;
              setCurrentQuestion(question);
              setAnswer(question.answer?.text || "");
              setAnswerProvider(question.answer?.provider);
              setAnswerModel(question.answer?.model || "");
              setTab("photos");
            }}
          />
        )}
        {tab === "settings" && (
          <SettingsPanel
            settings={settings}
            providers={providers}
            onSettings={patchSettings}
            onDisconnect={disconnect}
          />
        )}
      </main>

      {error && (
        <div className="error-toast" role="alert">
          <CircleAlert size={20} />
          <div>
            <strong>{t("error")}</strong>
            <span>{error}</span>
          </div>
          <button className="icon-button" onClick={() => setError("")}>
            <X size={18} />
          </button>
        </div>
      )}
      <ConsentModal
        open={consentOpen}
        language={settings.uiLanguage}
        onCancel={() => {
          pendingConsentAction.current = undefined;
          setConsentOpen(false);
        }}
        onConfirm={() => {
          patchSettings({ consentAccepted: true });
          setConsentOpen(false);
          pendingConsentAction.current?.();
          pendingConsentAction.current = undefined;
        }}
      />
    </div>
  );
}
