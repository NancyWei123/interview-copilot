import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { QuestionStore } from "../src/store.js";

const directories: string[] = [];
const tinyPng = `data:image/png;base64,${Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).toString("base64")}`;

afterEach(async () => {
  await Promise.all(
    directories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

describe("QuestionStore", () => {
  it("keeps multiple ordered images under one question and deduplicates retries", async () => {
    const directory = await mkdtemp(join(tmpdir(), "echopilot-store-"));
    directories.push(directory);
    const store = new QuestionStore(directory);
    await store.init();
    const question = await store.create("What is shown?", "en");
    const first = await store.addImage(
      question.id,
      tinyPng,
      "phone-camera",
      "request-0001",
    );
    const retry = await store.addImage(
      question.id,
      tinyPng,
      "phone-camera",
      "request-0001",
    );
    const second = await store.addImage(
      question.id,
      tinyPng,
      "upload",
      "request-0002",
    );

    expect(retry.id).toBe(first.id);
    expect(store.get(question.id).images.map((image) => image.id)).toEqual([
      first.id,
      second.id,
    ]);
    expect(await store.answerImages(question.id)).toHaveLength(2);

    const persisted = JSON.parse(
      await readFile(join(directory, "questions.json"), "utf8"),
    );
    expect(persisted.questions[0].images).toHaveLength(2);
  });

  it("rejects declared image types that do not match magic bytes", async () => {
    const directory = await mkdtemp(join(tmpdir(), "echopilot-store-"));
    directories.push(directory);
    const store = new QuestionStore(directory);
    await store.init();
    const question = await store.create("", "zh");
    await expect(
      store.addImage(
        question.id,
        `data:image/jpeg;base64,${Buffer.from("not-a-jpeg").toString("base64")}`,
        "upload",
      ),
    ).rejects.toMatchObject({ code: "IMAGE_CONTENT_INVALID" });
  });
});
