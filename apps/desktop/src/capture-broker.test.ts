import { afterEach, describe, expect, it, vi } from "vitest";
import { CaptureBroker } from "./capture-broker.js";

afterEach(() => {
  vi.useRealTimers();
});

describe("CaptureBroker", () => {
  it("correlates one renderer result with its remote command id", async () => {
    const broker = new CaptureBroker();
    const dispatch = vi.fn();
    const pending = broker.request("command-1", dispatch);
    expect(dispatch).toHaveBeenCalledOnce();
    expect(
      broker.complete({
        requestId: "command-1",
        dataUrl: "data:image/jpeg;base64,/9g=",
      }),
    ).toBe(true);
    await expect(pending).resolves.toEqual({
      dataUrl: "data:image/jpeg;base64,/9g=",
      source: "webcam",
    });
    expect(broker.size()).toBe(0);
  });

  it("rejects duplicate command ids and expires unanswered requests", async () => {
    vi.useFakeTimers();
    const broker = new CaptureBroker(1_000);
    const first = broker.request("same-command", () => undefined);
    await expect(
      broker.request("same-command", () => undefined),
    ).rejects.toThrow(/duplicate/i);
    vi.advanceTimersByTime(1_001);
    await expect(first).rejects.toThrow(/timed out/i);
  });
});
