import { Preferences } from "@capacitor/preferences";
import type { Settings } from "./types";

const KEY = "echopilot.settings.v1";

export const defaultSettings: Settings = {
  serverUrl: "http://192.168.1.10:8787",
  token: "",
  tokenExpiresAt: 0,
  provider: "openai",
  model: "",
  answerLanguage: "zh",
  uiLanguage: "zh",
  autoAnswer: true,
  consentAccepted: false,
};

export async function loadSettings(): Promise<Settings> {
  try {
    const { value } = await Preferences.get({ key: KEY });
    if (!value) return defaultSettings;
    return {
      ...defaultSettings,
      ...(JSON.parse(value) as Partial<Settings>),
      // Consent is intentionally session-scoped, never remembered across launches.
      consentAccepted: false,
    };
  } catch {
    return defaultSettings;
  }
}

export async function saveSettings(settings: Settings): Promise<void> {
  await Preferences.set({ key: KEY, value: JSON.stringify(settings) });
}
