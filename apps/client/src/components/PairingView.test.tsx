import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { defaultSettings } from "../storage";
import { PairingView } from "./PairingView";

describe("PairingView", () => {
  it("submits a six digit pairing code and device details", async () => {
    const onPair = vi.fn(async () => undefined);
    render(
      <PairingView
        settings={defaultSettings}
        busy={false}
        onUiLanguage={() => undefined}
        onPair={onPair}
      />,
    );
    fireEvent.change(screen.getByPlaceholderText("000000"), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByRole("button", { name: "连接" }));
    expect(onPair).toHaveBeenCalledWith(
      expect.objectContaining({ code: "123456", deviceName: "Nancy’s phone" }),
    );
  });
});
