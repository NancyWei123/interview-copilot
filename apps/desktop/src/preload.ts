import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("desktopBridge", {
  getRuntimeInfo: () => ipcRenderer.invoke("runtime:get"),
  onRemoteCapture: (
    listener: (request: { requestId: string; kind: "webcam" }) => void,
  ) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      request: { requestId: string; kind: "webcam" },
    ) => listener(request);
    ipcRenderer.on("capture:request", handler);
    return () => ipcRenderer.removeListener("capture:request", handler);
  },
  submitRemoteCapture: (result: {
    requestId: string;
    dataUrl?: string;
    error?: string;
  }) => ipcRenderer.invoke("capture:result", result),
});
