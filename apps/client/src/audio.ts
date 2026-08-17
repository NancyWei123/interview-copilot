import type { AnswerLanguage } from "./types";
import { pcm16Base64, rms } from "./utils";

export type AudioSource = "system" | "microphone";

export interface CaptionHandlers {
  onStatus(status: "connecting" | "ready" | "stopped"): void;
  onDelta(itemId: string, text: string): void;
  onCompleted(itemId: string, text: string): void;
  onError(error: Error): void;
}

export class CaptionSession {
  private socket?: WebSocket;
  private stream?: MediaStream;
  private context?: AudioContext;
  private processor?: ScriptProcessorNode;
  private sourceNode?: MediaStreamAudioSourceNode;
  private speechActive = false;
  private lastVoiceAt = 0;
  private sentChunks = 0;
  private preRoll: string[] = [];
  private stopped = false;

  constructor(
    private readonly websocketUrl: string,
    private readonly handlers: CaptionHandlers,
  ) {}

  async start(source: AudioSource, language: AnswerLanguage): Promise<void> {
    this.handlers.onStatus("connecting");
    this.stream = await this.mediaStream(source);
    const socket = new WebSocket(this.websocketUrl);
    this.socket = socket;

    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(
        () => reject(new Error("Caption service timed out.")),
        15_000,
      );
      socket.onopen = () => {
        socket.send(
          JSON.stringify({
            type: "start",
            languages:
              language === "zh"
                ? ["zh-cn"]
                : language === "en"
                  ? ["en"]
                  : ["zh-cn", "en"],
            prompt:
              "A software engineering, product, data, or behavioral interview.",
            keywords: [
              "API",
              "database",
              "Java",
              "Node.js",
              "React",
              "machine learning",
            ],
          }),
        );
      };
      socket.onmessage = (message) => {
        const event = JSON.parse(String(message.data)) as {
          type: string;
          itemId?: string;
          text?: string;
          message?: string;
        };
        if (event.type === "ready") {
          window.clearTimeout(timeout);
          resolve();
        } else if (event.type === "transcript.delta") {
          this.handlers.onDelta(event.itemId || "unknown", event.text || "");
        } else if (event.type === "transcript.completed") {
          this.handlers.onCompleted(
            event.itemId || "unknown",
            event.text || "",
          );
        } else if (event.type === "error") {
          this.handlers.onError(
            new Error(event.message || "Caption service error."),
          );
        }
      };
      socket.onerror = () => {
        window.clearTimeout(timeout);
        reject(new Error("Could not connect to caption service."));
      };
      socket.onclose = () => {
        if (!this.stopped)
          this.handlers.onError(new Error("Caption service disconnected."));
      };
    });

    this.connectAudioGraph();
    this.handlers.onStatus("ready");
  }

  async stop(): Promise<void> {
    if (this.stopped) return;
    this.stopped = true;
    if (this.speechActive && this.sentChunks >= 3)
      this.send({ type: "audio.commit" });
    this.send({ type: "stop" });
    this.processor?.disconnect();
    this.sourceNode?.disconnect();
    await this.context?.close().catch(() => undefined);
    this.stream?.getTracks().forEach((track) => track.stop());
    this.socket?.close(1000, "stopped");
    this.handlers.onStatus("stopped");
  }

  private async mediaStream(source: AudioSource): Promise<MediaStream> {
    if (source === "microphone") {
      return navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
    }
    const stream = await navigator.mediaDevices.getDisplayMedia({
      audio: true,
      video: { displaySurface: "monitor" },
    });
    if (stream.getAudioTracks().length === 0) {
      stream.getTracks().forEach((track) => track.stop());
      throw new Error(
        "No system audio track was shared. Select a screen and enable audio.",
      );
    }
    return stream;
  }

  private connectAudioGraph(): void {
    if (!this.stream) return;
    this.context = new AudioContext();
    this.sourceNode = this.context.createMediaStreamSource(this.stream);
    this.processor = this.context.createScriptProcessor(4096, 1, 1);
    this.processor.onaudioprocess = (event) => {
      if (this.stopped || this.socket?.readyState !== WebSocket.OPEN) return;
      const samples = event.inputBuffer.getChannelData(0);
      const encoded = pcm16Base64(samples, this.context!.sampleRate);
      const level = rms(samples);
      const now = performance.now();

      if (level >= 0.009) {
        if (!this.speechActive) {
          this.preRoll.forEach((audio) => this.append(audio));
          this.preRoll = [];
          this.speechActive = true;
        }
        this.lastVoiceAt = now;
        this.append(encoded);
      } else if (this.speechActive) {
        this.append(encoded);
        if (now - this.lastVoiceAt >= 900 && this.sentChunks >= 3) {
          this.send({ type: "audio.commit" });
          this.speechActive = false;
          this.sentChunks = 0;
        }
      } else {
        this.preRoll.push(encoded);
        if (this.preRoll.length > 3) this.preRoll.shift();
      }
    };
    this.sourceNode.connect(this.processor);
    this.processor.connect(this.context.destination);
  }

  private append(audio: string): void {
    this.send({ type: "audio.append", audio });
    this.sentChunks += 1;
  }

  private send(event: Record<string, unknown>): void {
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(event));
    }
  }
}
