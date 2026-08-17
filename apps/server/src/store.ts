import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { AppError } from "./errors.js";
import type {
  AnswerImage,
  AnswerLanguage,
  Question,
  StoredAnswer,
  StoredImage,
} from "./types.js";

const MAX_IMAGES = 10;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MIME_EXTENSIONS: Record<AnswerImage["mimeType"], string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

interface PersistedData {
  version: 1;
  questions: Question[];
}

function parseImageDataUrl(dataUrl: string): {
  mimeType: AnswerImage["mimeType"];
  bytes: Buffer;
} {
  const match =
    /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/.exec(
      dataUrl,
    );
  if (!match) {
    throw new AppError(
      "IMAGE_FORMAT_UNSUPPORTED",
      "Image must be a JPEG, PNG, or WebP base64 data URL.",
      400,
    );
  }
  const mimeType = match[1] as AnswerImage["mimeType"];
  const bytes = Buffer.from(match[2]!.replace(/\s/g, ""), "base64");
  if (bytes.length === 0 || bytes.length > MAX_IMAGE_BYTES) {
    throw new AppError(
      "IMAGE_TOO_LARGE",
      `Each image must be between 1 byte and ${MAX_IMAGE_BYTES / 1024 / 1024} MB.`,
      413,
    );
  }
  validateMagicBytes(mimeType, bytes);
  return { mimeType, bytes };
}

function validateMagicBytes(
  mimeType: AnswerImage["mimeType"],
  bytes: Buffer,
): void {
  const valid =
    (mimeType === "image/jpeg" && bytes[0] === 0xff && bytes[1] === 0xd8) ||
    (mimeType === "image/png" &&
      bytes
        .subarray(0, 8)
        .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) ||
    (mimeType === "image/webp" &&
      bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
      bytes.subarray(8, 12).toString("ascii") === "WEBP");
  if (!valid) {
    throw new AppError(
      "IMAGE_CONTENT_INVALID",
      "Image bytes do not match the declared format.",
      400,
    );
  }
}

export class QuestionStore {
  private readonly questions = new Map<string, Question>();
  private readonly indexPath: string;
  private readonly imageDir: string;
  private persistQueue: Promise<void> = Promise.resolve();

  constructor(private readonly dataDir: string) {
    this.indexPath = join(dataDir, "questions.json");
    this.imageDir = join(dataDir, "images");
  }

  async init(): Promise<void> {
    await mkdir(this.imageDir, { recursive: true });
    try {
      const raw = await readFile(this.indexPath, "utf8");
      const data = JSON.parse(raw) as PersistedData;
      if (data.version === 1 && Array.isArray(data.questions)) {
        for (const question of data.questions)
          this.questions.set(question.id, question);
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }

  list(): Question[] {
    return [...this.questions.values()]
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, 100)
      .map((question) => structuredClone(question));
  }

  get(id: string): Question {
    const question = this.questions.get(id);
    if (!question)
      throw new AppError("QUESTION_NOT_FOUND", "Question not found.", 404);
    return structuredClone(question);
  }

  async create(text: string, language: AnswerLanguage): Promise<Question> {
    const timestamp = new Date().toISOString();
    const question: Question = {
      id: randomUUID(),
      text: text.trim(),
      language,
      images: [],
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    this.questions.set(question.id, question);
    await this.persist();
    return structuredClone(question);
  }

  async updateText(
    id: string,
    text: string,
    language?: AnswerLanguage,
  ): Promise<Question> {
    const question = this.mutable(id);
    question.text = text.trim();
    if (language) question.language = language;
    question.updatedAt = new Date().toISOString();
    await this.persist();
    return structuredClone(question);
  }

  async addImage(
    questionId: string,
    dataUrl: string,
    source: StoredImage["source"],
    idempotencyKey?: string,
  ): Promise<StoredImage> {
    const question = this.mutable(questionId);
    if (idempotencyKey) {
      const existing = question.images.find(
        (image) => image.idempotencyKey === idempotencyKey,
      );
      if (existing) return structuredClone(existing);
    }
    if (question.images.length >= MAX_IMAGES) {
      throw new AppError(
        "IMAGE_COUNT_EXCEEDED",
        `A question can contain at most ${MAX_IMAGES} images.`,
        400,
      );
    }
    const { mimeType, bytes } = parseImageDataUrl(dataUrl);
    const id = randomUUID();
    const fileName = `${id}${MIME_EXTENSIONS[mimeType]}`;
    const image: StoredImage = {
      id,
      mimeType,
      fileName,
      source,
      ...(idempotencyKey ? { idempotencyKey } : {}),
      createdAt: new Date().toISOString(),
    };
    await writeFile(join(this.imageDir, fileName), bytes, { mode: 0o600 });
    question.images.push(image);
    question.updatedAt = image.createdAt;
    await this.persist();
    return structuredClone(image);
  }

  async deleteImage(questionId: string, imageId: string): Promise<void> {
    const question = this.mutable(questionId);
    const index = question.images.findIndex((image) => image.id === imageId);
    if (index < 0)
      throw new AppError("IMAGE_NOT_FOUND", "Image not found.", 404);
    const [image] = question.images.splice(index, 1);
    await unlink(join(this.imageDir, image!.fileName)).catch(
      (error: NodeJS.ErrnoException) => {
        if (error.code !== "ENOENT") throw error;
      },
    );
    question.updatedAt = new Date().toISOString();
    await this.persist();
  }

  async answerImages(questionId: string): Promise<AnswerImage[]> {
    const question = this.mutable(questionId);
    return Promise.all(
      question.images.map(async (image) => ({
        id: image.id,
        mimeType: image.mimeType,
        base64: (await readFile(join(this.imageDir, image.fileName))).toString(
          "base64",
        ),
      })),
    );
  }

  async imageBytes(
    questionId: string,
    imageId: string,
  ): Promise<{
    bytes: Buffer;
    mimeType: AnswerImage["mimeType"];
  }> {
    const question = this.mutable(questionId);
    const image = question.images.find((item) => item.id === imageId);
    if (!image) throw new AppError("IMAGE_NOT_FOUND", "Image not found.", 404);
    return {
      bytes: await readFile(join(this.imageDir, image.fileName)),
      mimeType: image.mimeType,
    };
  }

  async saveAnswer(questionId: string, answer: StoredAnswer): Promise<void> {
    const question = this.mutable(questionId);
    question.answer = answer;
    question.updatedAt = answer.createdAt;
    await this.persist();
  }

  private mutable(id: string): Question {
    const question = this.questions.get(id);
    if (!question)
      throw new AppError("QUESTION_NOT_FOUND", "Question not found.", 404);
    return question;
  }

  private async persist(): Promise<void> {
    this.persistQueue = this.persistQueue.then(async () => {
      const temporaryPath = `${this.indexPath}.${process.pid}.tmp`;
      const data: PersistedData = {
        version: 1,
        questions: [...this.questions.values()],
      };
      await writeFile(temporaryPath, JSON.stringify(data, null, 2), {
        encoding: "utf8",
        mode: 0o600,
      });
      await rename(temporaryPath, this.indexPath);
    });
    return this.persistQueue;
  }
}

export const imageLimits = {
  maxImages: MAX_IMAGES,
  maxImageBytes: MAX_IMAGE_BYTES,
  allowedExtensions: Object.values(MIME_EXTENSIONS),
};
