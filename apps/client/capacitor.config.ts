import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.echopilot.interview",
  appName: "EchoPilot",
  webDir: "dist",
  server: {
    androidScheme: "http",
    cleartext: true,
  },
  plugins: {
    Camera: {
      presentationStyle: "popover",
    },
  },
};

export default config;
