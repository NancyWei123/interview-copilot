import { describe, expect, it, vi } from "vitest";
import { AnthropicProvider } from "../src/providers/anthropic.js";
import { DeepSeekProvider } from "../src/providers/deepseek.js";
import { GeminiProvider } from "../src/providers/gemini.js";
import { OpenAiProvider } from "../src/providers/openai.js";
import type { AnswerRequest } from "../src/types.js";

function streamResponse(events: string[]): Response {
  const encoder = new TextEncoder();
  return new Response(
    new ReadableStream({
      start(controller) {
        for (const event of events)
          controller.enqueue(encoder.encode(`data: ${event}\n\n`));
        controller.close();
      },
    }),
    { status: 200, headers: { "Content-Type": "text/event-stream" } },
  );
}

function request(images = 2): AnswerRequest {
  return {
    questionId: "q1",
    question: "Explain the diagrams.",
    language: "bilingual",
    model: "test-model",
    images: Array.from({ length: images }, (_, index) => ({
      id: `image-${index}`,
      mimeType: "image/png" as const,
      base64: "iVBORw0KGgo=",
    })),
  };
}

async function collect(iterable: AsyncIterable<string>): Promise<string> {
  let result = "";
  for await (const value of iterable) result += value;
  return result;
}

describe("provider adapters", () => {
  it("maps multiple images to OpenAI Responses input_image blocks", async () => {
    const fetchMock = vi.fn(
      async (_url: string | URL | Request, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body)) as any;
        const imageBlocks = body.input[0].content.filter(
          (item: any) => item.type === "input_image",
        );
        expect(imageBlocks).toHaveLength(2);
        expect(imageBlocks[0].image_url).toMatch(/^data:image\/png;base64,/);
        expect(body.store).toBe(false);
        return streamResponse([
          JSON.stringify({
            type: "response.output_text.delta",
            delta: "Hello",
          }),
          JSON.stringify({
            type: "response.output_text.delta",
            delta: " world",
          }),
          "[DONE]",
        ]);
      },
    );
    const provider = new OpenAiProvider(
      "secret",
      "default",
      "https://example.test/v1",
      fetchMock as typeof fetch,
    );
    await expect(collect(provider.stream(request()))).resolves.toBe(
      "Hello world",
    );
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("sends pure base64 image sources to Anthropic", async () => {
    const fetchMock = vi.fn(
      async (_url: string | URL | Request, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body)) as any;
        expect(body.system).toContain("consented practice");
        expect(body.messages[0].content[0].source.data).toBe("iVBORw0KGgo=");
        expect(body.messages[0].content[0].source.data).not.toContain("data:");
        return streamResponse([
          JSON.stringify({
            type: "content_block_delta",
            delta: { type: "text_delta", text: "Claude" },
          }),
        ]);
      },
    );
    const provider = new AnthropicProvider(
      "secret",
      "default",
      "https://example.test/v1",
      fetchMock as typeof fetch,
    );
    await expect(collect(provider.stream(request(1)))).resolves.toBe("Claude");
  });

  it("maps all images to Gemini inline data parts", async () => {
    const fetchMock = vi.fn(
      async (_url: string | URL | Request, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body)) as any;
        expect(
          body.contents[0].parts.filter((part: any) => part.inline_data),
        ).toHaveLength(2);
        return streamResponse([
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: "Gemini" }] } }],
          }),
        ]);
      },
    );
    const provider = new GeminiProvider(
      "secret",
      "default",
      "https://example.test/v1beta",
      fetchMock as typeof fetch,
    );
    await expect(collect(provider.stream(request()))).resolves.toBe("Gemini");
  });

  it("rejects visual questions for the text-only DeepSeek adapter before network I/O", async () => {
    const fetchMock = vi.fn();
    const provider = new DeepSeekProvider(
      "secret",
      "deepseek-chat",
      "https://example.test",
      fetchMock as typeof fetch,
    );
    await expect(collect(provider.stream(request(1)))).rejects.toMatchObject({
      code: "MODEL_INPUT_MODALITY_UNSUPPORTED",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("fails locally when a provider key is missing", async () => {
    const provider = new OpenAiProvider(
      undefined,
      "default",
      "https://example.test/v1",
    );
    await expect(collect(provider.stream(request(0)))).rejects.toMatchObject({
      code: "PROVIDER_NOT_CONFIGURED",
    });
  });
});
