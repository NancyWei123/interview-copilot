# Architecture / 架构

```mermaid
flowchart TD
  Mobile[Android / iOS client] -->|Pair code + token| Gateway[Local Fastify gateway]
  Desktop[Windows Electron client] --> Gateway
  Desktop -->|Loopback PCM 24 kHz| Gateway
  Gateway -->|Realtime WebSocket| STT[OpenAI transcription]
  Gateway --> Adapters[Provider adapters]
  Adapters --> GPT[GPT]
  Adapters --> Gemini[Gemini]
  Adapters --> Claude[Claude]
  Adapters --> DeepSeek[DeepSeek]
  Gateway --> Store[Local question and image store]
```

## Trust boundary

The Windows machine is the trust anchor. Provider keys stay in its environment. A phone receives only a scoped, expiring bearer token after entering the rotating six-digit pairing code. Questions and images are stored locally on the Windows machine and are sent only to the provider selected for that request.

## Audio path

1. Electron requests a visible `getDisplayMedia` capture with loopback audio, or the client requests microphone audio.
2. The renderer downsamples mono float audio to signed PCM16 at 24 kHz.
3. Chunks are sent over an authenticated local WebSocket.
4. The gateway creates an OpenAI Realtime transcription session and forwards deltas and committed transcripts.
5. Client-side silence detection commits a speech turn. Final transcript items are indexed by `item_id` because completion order is not guaranteed.

## Remote capture path

1. The paired mobile client asks the gateway for `screen` or `webcam` capture.
2. The embedded gateway calls the Electron capture coordinator.
3. Screen capture is performed by Electron's desktop capture API. Webcam capture is performed by the visible renderer after camera permission.
4. The gateway validates and stores the JPEG/PNG, attaches it to the selected question, and returns its local image id.

## Provider contract

Every provider implements one streaming contract:

```ts
interface AnswerProvider {
  readonly id: "openai" | "anthropic" | "gemini" | "deepseek";
  capabilities(): { vision: boolean; streaming: boolean };
  stream(request: AnswerRequest): AsyncIterable<string>;
}
```

Input validation occurs before the provider call. In particular, image questions are rejected for providers configured as text-only.

## Production hardening checklist

- Replace in-memory device tokens with OS-protected device identities.
- Use local HTTPS certificates or a mutually authenticated relay outside trusted LANs.
- Encrypt the local question store if answers contain sensitive material.
- Add provider budgets, retention controls, audit export, and token revocation UI.
- Sign desktop and mobile builds; add automatic dependency and vulnerability scanning.
