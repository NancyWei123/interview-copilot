import { Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import type { EchoPilotApi } from "../api";
import { translate } from "../i18n";
import type { StoredImage, UiLanguage } from "../types";

interface Props {
  api: EchoPilotApi;
  questionId: string;
  image: StoredImage;
  language: UiLanguage;
  onDelete(): void;
}

const sourceKeys = {
  upload: "sourceUpload",
  "phone-camera": "sourcePhone",
  screen: "sourceScreen",
  webcam: "sourceWebcam",
} as const;

export function ImageThumb({
  api,
  questionId,
  image,
  language,
  onDelete,
}: Props) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    let active = true;
    let objectUrl = "";
    api
      .imageObjectUrl(questionId, image.id)
      .then((result) => {
        objectUrl = result;
        if (active) setUrl(result);
        else URL.revokeObjectURL(result);
      })
      .catch(() => undefined);
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [api, image.id, questionId]);

  return (
    <figure className="image-thumb">
      {url ? (
        <img src={url} alt="Question reference" />
      ) : (
        <div className="image-loading" />
      )}
      <figcaption>
        <span>{translate(language, sourceKeys[image.source])}</span>
        <button
          className="icon-button small"
          onClick={onDelete}
          aria-label={translate(language, "delete")}
        >
          <Trash2 size={15} />
        </button>
      </figcaption>
    </figure>
  );
}
