import {
  Camera,
  ImagePlus,
  MonitorDown,
  Plus,
  ScanSearch,
  Upload,
  Video,
} from "lucide-react";
import { useRef, useState, type ChangeEvent } from "react";
import type { EchoPilotApi } from "../api";
import { takePhonePhoto } from "../camera";
import { translate } from "../i18n";
import type { ProviderStatus, Question, Settings } from "../types";
import { fileToDataUrl } from "../utils";
import { AnswerCard } from "./AnswerCard";
import { ImageThumb } from "./ImageThumb";
import { ModelControls } from "./ModelControls";

interface Props {
  api: EchoPilotApi;
  settings: Settings;
  providers: ProviderStatus[];
  question?: Question;
  answer: string;
  answerModel?: string;
  answerProvider?: Settings["provider"];
  generating: boolean;
  onSettings(patch: Partial<Settings>): void;
  onNewQuestion(): Promise<void>;
  onQuestionText(text: string): void;
  onAddImage(dataUrl: string, source: "upload" | "phone-camera"): Promise<void>;
  onDeleteImage(imageId: string): Promise<void>;
  onRemoteCapture(kind: "screen" | "webcam"): Promise<void>;
  onGenerate(): Promise<void>;
  onStopAnswer(): void;
  onError(message: string): void;
}

export function PhotoPanel({
  api,
  settings,
  providers,
  question,
  answer,
  answerModel,
  answerProvider,
  generating,
  onSettings,
  onNewQuestion,
  onQuestionText,
  onAddImage,
  onDeleteImage,
  onRemoteCapture,
  onGenerate,
  onStopAnswer,
  onError,
}: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState("");
  const t = (key: Parameters<typeof translate>[1]) =>
    translate(settings.uiLanguage, key);

  async function guarded(label: string, action: () => Promise<void>) {
    setBusy(label);
    try {
      await action();
    } catch (error) {
      onError(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy("");
    }
  }

  async function filesSelected(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files || [])];
    await guarded("upload", async () => {
      for (const file of files)
        await onAddImage(await fileToDataUrl(file), "upload");
    });
    event.target.value = "";
  }

  return (
    <div className="photo-layout">
      <section className="panel question-panel">
        <div className="panel-heading">
          <div>
            <span className="section-kicker">
              <ScanSearch size={15} /> MULTI-IMAGE
            </span>
            <h2>{t("question")}</h2>
          </div>
          <button
            className="secondary-button small-button"
            onClick={() => void onNewQuestion()}
          >
            <Plus size={16} /> {t("newQuestion")}
          </button>
        </div>
        <textarea
          className="question-input"
          value={question?.text || ""}
          onChange={(event) => onQuestionText(event.target.value)}
          placeholder={t("questionPlaceholder")}
          rows={4}
        />

        <div className="image-section-heading">
          <div>
            <ImagePlus size={18} />
            <strong>{t("images")}</strong>
          </div>
          <span>
            {question?.images.length || 0}/10 · {t("imageLimit")}
          </span>
        </div>
        {question?.images.length ? (
          <div className="image-grid">
            {question.images.map((image) => (
              <ImageThumb
                key={image.id}
                api={api}
                questionId={question.id}
                image={image}
                language={settings.uiLanguage}
                onDelete={() => void onDeleteImage(image.id)}
              />
            ))}
          </div>
        ) : (
          <div className="image-drop-empty">
            <ImagePlus size={28} />
            <p>{t("imageEmpty")}</p>
          </div>
        )}

        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          hidden
          onChange={(event) => void filesSelected(event)}
        />
        <div className="capture-toolbar">
          <button
            className="capture-button"
            disabled={Boolean(busy)}
            onClick={() =>
              void guarded("phone", async () =>
                onAddImage(await takePhonePhoto(), "phone-camera"),
              )
            }
          >
            <Camera size={19} /> {t("addPhoto")}
          </button>
          <button
            className="capture-button"
            disabled={Boolean(busy)}
            onClick={() => input.current?.click()}
          >
            <Upload size={19} /> {t("uploadImage")}
          </button>
          <button
            className="capture-button"
            disabled={Boolean(busy)}
            onClick={() =>
              void guarded("screen", () => onRemoteCapture("screen"))
            }
          >
            <MonitorDown size={19} /> {t("remoteScreen")}
          </button>
          <button
            className="capture-button"
            disabled={Boolean(busy)}
            onClick={() =>
              void guarded("webcam", () => onRemoteCapture("webcam"))
            }
          >
            <Video size={19} /> {t("remoteWebcam")}
          </button>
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
        <button
          className="primary-button full generate-button"
          disabled={
            generating || (!question?.text.trim() && !question?.images.length)
          }
          onClick={() => void onGenerate()}
        >
          <ScanSearch size={19} />{" "}
          {generating ? t("generating") : t("generateAnswer")}
        </button>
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
