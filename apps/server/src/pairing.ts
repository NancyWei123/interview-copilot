import {
  createHash,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from "node:crypto";
import { AppError } from "./errors.js";

interface TokenRecord {
  tokenHash: string;
  deviceName: string;
  expiresAt: number;
  trustedDesktop: boolean;
}

interface AttemptWindow {
  count: number;
  resetAt: number;
}

export interface AuthenticatedDevice {
  deviceName: string;
  expiresAt: number;
  trustedDesktop: boolean;
}

export class PairingService {
  private code = "";
  private codeExpiresAt = 0;
  private readonly tokens = new Map<string, TokenRecord>();
  private readonly attempts = new Map<string, AttemptWindow>();

  constructor(
    private readonly codeTtlMs: number,
    private readonly tokenTtlMs: number,
    private readonly now: () => number = Date.now,
  ) {
    this.rotateCode();
  }

  currentCode(): { code: string; expiresAt: number } {
    if (this.now() >= this.codeExpiresAt) this.rotateCode();
    return { code: this.code, expiresAt: this.codeExpiresAt };
  }

  rotateCode(): { code: string; expiresAt: number } {
    this.code = randomInt(0, 1_000_000).toString().padStart(6, "0");
    this.codeExpiresAt = this.now() + this.codeTtlMs;
    return { code: this.code, expiresAt: this.codeExpiresAt };
  }

  pair(
    candidateCode: string,
    deviceName: string,
    remoteAddress: string,
  ): { token: string; expiresAt: number } {
    this.enforceAttemptLimit(remoteAddress);
    const current = this.currentCode();
    const expected = Buffer.from(current.code);
    const candidate = Buffer.from(candidateCode);
    const matches =
      candidate.length === expected.length &&
      timingSafeEqual(candidate, expected);
    if (!matches) {
      this.recordFailedAttempt(remoteAddress);
      throw new AppError(
        "PAIRING_REJECTED",
        "Pairing code is invalid or expired.",
        401,
      );
    }
    this.attempts.delete(remoteAddress);
    return this.issueToken(deviceName.slice(0, 80), false);
  }

  issueDesktopToken(): { token: string; expiresAt: number } {
    return this.issueToken("Windows host", true, 365 * 24 * 60 * 60_000);
  }

  authenticate(rawToken: string | undefined): AuthenticatedDevice {
    if (!rawToken)
      throw new AppError("AUTH_REQUIRED", "Pairing token is required.", 401);
    const tokenHash = this.hashToken(rawToken);
    const record = this.tokens.get(tokenHash);
    if (!record || record.expiresAt <= this.now()) {
      if (record) this.tokens.delete(tokenHash);
      throw new AppError(
        "TOKEN_EXPIRED",
        "Pairing token is invalid or expired.",
        401,
      );
    }
    return {
      deviceName: record.deviceName,
      expiresAt: record.expiresAt,
      trustedDesktop: record.trustedDesktop,
    };
  }

  revoke(rawToken: string): void {
    this.tokens.delete(this.hashToken(rawToken));
  }

  private issueToken(
    deviceName: string,
    trustedDesktop: boolean,
    ttl = this.tokenTtlMs,
  ): { token: string; expiresAt: number } {
    const token = randomBytes(32).toString("base64url");
    const expiresAt = this.now() + ttl;
    const tokenHash = this.hashToken(token);
    this.tokens.set(tokenHash, {
      tokenHash,
      deviceName,
      expiresAt,
      trustedDesktop,
    });
    return { token, expiresAt };
  }

  private hashToken(token: string): string {
    return createHash("sha256").update(token).digest("hex");
  }

  private enforceAttemptLimit(remoteAddress: string): void {
    const window = this.attempts.get(remoteAddress);
    if (!window || window.resetAt <= this.now()) {
      this.attempts.delete(remoteAddress);
      return;
    }
    if (window.count >= 5) {
      throw new AppError(
        "PAIRING_RATE_LIMITED",
        "Too many pairing attempts. Try again in a few minutes.",
        429,
        true,
      );
    }
  }

  private recordFailedAttempt(remoteAddress: string): void {
    const existing = this.attempts.get(remoteAddress);
    if (!existing || existing.resetAt <= this.now()) {
      this.attempts.set(remoteAddress, {
        count: 1,
        resetAt: this.now() + 5 * 60_000,
      });
      return;
    }
    existing.count += 1;
  }
}
