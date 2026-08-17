import type { DesktopBridge } from "./types";

declare global {
  interface Window {
    desktopBridge?: DesktopBridge;
  }
}

export {};
