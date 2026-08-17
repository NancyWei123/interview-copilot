import { loadConfig, startServer, type RunningServer } from "@echopilot/server";
import dotenv from "dotenv";
import {
  app,
  BrowserWindow,
  desktopCapturer,
  dialog,
  ipcMain,
  screen,
  session,
} from "electron";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { CaptureBroker } from "./capture-broker.js";

let mainWindow: BrowserWindow | null = null;
let runningServer: RunningServer | null = null;
const captureBroker = new CaptureBroker();

function loadEnvironment(): void {
  const candidates = [
    resolve(process.cwd(), ".env"),
    resolve(process.cwd(), "../../.env"),
    join(app.getPath("userData"), ".env"),
    join(process.resourcesPath, ".env"),
  ];
  const found = candidates.find(existsSync);
  if (found) dotenv.config({ path: found, quiet: true });
}

async function captureScreen(commandId: string): Promise<{
  dataUrl: string;
  source: "screen";
}> {
  if (!mainWindow) throw new Error("Windows host window is unavailable.");
  const confirmation = await dialog.showMessageBox(mainWindow, {
    type: "question",
    title: "EchoPilot remote capture",
    message: "A paired phone requested a screenshot.",
    detail:
      "The screenshot will be attached to the current practice question and sent only when you generate an answer.",
    buttons: ["Capture screen", "Cancel"],
    defaultId: 0,
    cancelId: 1,
    noLink: true,
  });
  if (confirmation.response !== 0)
    throw new Error("Screen capture was cancelled.");
  const display = screen.getPrimaryDisplay();
  const width = Math.min(
    3840,
    Math.round(display.size.width * display.scaleFactor),
  );
  const height = Math.min(
    2160,
    Math.round(display.size.height * display.scaleFactor),
  );
  const sources = await desktopCapturer.getSources({
    types: ["screen"],
    thumbnailSize: { width, height },
    fetchWindowIcons: false,
  });
  const selected =
    sources.find((source) => source.display_id === String(display.id)) ||
    sources[0];
  if (!selected || selected.thumbnail.isEmpty()) {
    throw new Error(`Could not capture the primary screen (${commandId}).`);
  }
  return {
    dataUrl: `data:image/png;base64,${selected.thumbnail.toPNG().toString("base64")}`,
    source: "screen",
  };
}

function captureWebcam(commandId: string): Promise<{
  dataUrl: string;
  source: "webcam";
}> {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return Promise.reject(new Error("Windows host window is unavailable."));
  }
  return captureBroker.request(commandId, () => {
    mainWindow?.show();
    mainWindow?.focus();
    mainWindow?.webContents.send("capture:request", {
      requestId: commandId,
      kind: "webcam",
    });
  });
}

async function createWindow(): Promise<void> {
  mainWindow = new BrowserWindow({
    width: 1380,
    height: 900,
    minWidth: 980,
    minHeight: 700,
    show: false,
    backgroundColor: "#f3f5f9",
    title: "EchoPilot",
    webPreferences: {
      preload: join(__dirname, "preload.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
    },
  });
  mainWindow.once("ready-to-show", () => mainWindow?.show());
  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  const clientUrl = process.env.CLIENT_URL;
  if (clientUrl) {
    await mainWindow.loadURL(clientUrl);
  } else {
    await mainWindow.loadFile(
      join(process.resourcesPath, "client", "index.html"),
    );
  }
}

function configureMediaPermissions(): void {
  session.defaultSession.setPermissionCheckHandler(
    (_webContents, permission) => permission === "media",
  );
  session.defaultSession.setPermissionRequestHandler(
    (_webContents, permission, callback) => {
      callback(permission === "media" || permission === "display-capture");
    },
  );
  session.defaultSession.setDisplayMediaRequestHandler(
    async (_request, callback) => {
      const sources = await desktopCapturer.getSources({ types: ["screen"] });
      const primary = screen.getPrimaryDisplay();
      const selected =
        sources.find((source) => source.display_id === String(primary.id)) ||
        sources[0];
      if (!selected) {
        callback({});
        return;
      }
      callback({ video: selected, audio: "loopback" });
    },
  );
}

function configureIpc(): void {
  ipcMain.handle("runtime:get", () => {
    if (!runningServer) throw new Error("Local gateway is not ready.");
    const pairing = runningServer.getPairingInfo();
    return {
      serverUrl: `http://127.0.0.1:${runningServer.port}`,
      addresses: runningServer.addresses,
      token: runningServer.desktopToken,
      tokenExpiresAt: runningServer.desktopTokenExpiresAt,
      pairCode: pairing.code,
      pairCodeExpiresAt: pairing.expiresAt,
      platform: "windows",
    };
  });
  ipcMain.handle(
    "capture:result",
    (
      _event,
      result: { requestId?: string; dataUrl?: string; error?: string },
    ) => {
      if (!result.requestId) return;
      captureBroker.complete({
        requestId: result.requestId,
        ...(result.dataUrl ? { dataUrl: result.dataUrl } : {}),
        ...(result.error ? { error: result.error } : {}),
      });
    },
  );
}

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) void createWindow();
});
app.on("before-quit", () => {
  captureBroker.rejectAll("Desktop app is closing.");
  void runningServer?.close();
});

async function bootstrap(): Promise<void> {
  await app.whenReady();
  loadEnvironment();
  const config = loadConfig();
  config.dataDir = join(app.getPath("userData"), "data");
  runningServer = await startServer({
    config,
    logger: true,
    captureHandler: async (kind, commandId) =>
      kind === "screen" ? captureScreen(commandId) : captureWebcam(commandId),
  });
  configureMediaPermissions();
  configureIpc();
  await createWindow();
}

void bootstrap().catch((error) => {
  dialog.showErrorBox(
    "EchoPilot could not start",
    error instanceof Error ? error.message : String(error),
  );
  app.quit();
});
