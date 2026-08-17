import { describe, expect, it } from "vitest";
import { PairingService } from "../src/pairing.js";

describe("PairingService", () => {
  it("issues high entropy expiring tokens and stores authentication state", () => {
    let now = 1_000;
    const service = new PairingService(60_000, 120_000, () => now);
    const code = service.currentCode().code;
    const pair = service.pair(code, "Phone", "192.168.1.4");
    expect(pair.token.length).toBeGreaterThan(40);
    expect(service.authenticate(pair.token).deviceName).toBe("Phone");
    now = pair.expiresAt + 1;
    expect(() => service.authenticate(pair.token)).toThrowError(/expired/i);
  });

  it("rate limits repeated wrong pairing codes", () => {
    const service = new PairingService(60_000, 120_000, () => 5_000);
    for (let index = 0; index < 5; index += 1) {
      expect(() => service.pair("999999", "Phone", "10.0.0.2")).toThrow();
    }
    expect(() =>
      service.pair(service.currentCode().code, "Phone", "10.0.0.2"),
    ).toThrowError(/too many/i);
  });

  it("revokes a paired device token", () => {
    const service = new PairingService(60_000, 120_000);
    const token = service.pair(
      service.currentCode().code,
      "Phone",
      "local",
    ).token;
    service.revoke(token);
    expect(() => service.authenticate(token)).toThrow();
  });
});
