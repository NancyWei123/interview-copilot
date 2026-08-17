import { describe, expect, it } from "vitest";
import { parseEventStream } from "./api";

describe("SSE parser", () => {
  it("handles events split across network chunks", async () => {
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode('event: delta\ndata: {"te'));
        controller.enqueue(encoder.encode('xt":"Hello"}\n\nevent: done\n'));
        controller.enqueue(encoder.encode('data: {"answer":"Hello"}\n\n'));
        controller.close();
      },
    });
    const events = [];
    for await (const event of parseEventStream(body)) events.push(event);
    expect(events).toEqual([
      { event: "delta", data: '{"text":"Hello"}' },
      { event: "done", data: '{"answer":"Hello"}' },
    ]);
  });
});
