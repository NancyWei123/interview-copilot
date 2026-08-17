# Local API

Default base URL: `http://<windows-ip>:8787`.

Except for health, discovery, and pairing, requests require:

```http
Authorization: Bearer <paired-device-token>
```

## Discovery and pairing

| Method | Path                | Purpose                                                              |
| ------ | ------------------- | -------------------------------------------------------------------- |
| GET    | `/health`           | Basic readiness                                                      |
| GET    | `/api/discovery`    | Device name and enabled capabilities; never returns the pairing code |
| POST   | `/api/pair`         | Exchange `{ code, deviceName }` for an expiring token                |
| DELETE | `/api/pair/current` | Revoke current token                                                 |

## Questions

| Method | Path                                 | Purpose                                             |
| ------ | ------------------------------------ | --------------------------------------------------- |
| GET    | `/api/questions`                     | Recent local questions                              |
| POST   | `/api/questions`                     | Create a text question                              |
| GET    | `/api/questions/:id`                 | Question, images, and latest answer                 |
| POST   | `/api/questions/:id/images`          | Add one base64 data URL; repeat for multiple images |
| DELETE | `/api/questions/:id/images/:imageId` | Remove one image                                    |
| POST   | `/api/questions/:id/answer`          | Stream answer as Server-Sent Events                 |

Answer stream events:

```text
event: meta
data: {"provider":"openai","model":"gpt-5.5"}

event: delta
data: {"text":"First token"}

event: done
data: {"answer":"Complete answer"}
```

## Remote capture

`POST /api/questions/:id/capture`

```json
{ "kind": "screen" }
```

`kind` is `screen` or `webcam`. The request waits for the Windows client to complete the visible capture, then stores the image against the question.

## Realtime transcription

Connect to `ws://<windows-ip>:8787/ws/transcribe?token=<token>`.

Client events:

```json
{ "type": "start", "languages": ["zh-cn", "en"], "prompt": "Software engineering interview" }
{ "type": "audio.append", "audio": "<base64 PCM16 24 kHz mono>" }
{ "type": "audio.commit" }
{ "type": "stop" }
```

Server events:

```json
{ "type": "ready" }
{ "type": "transcript.delta", "itemId": "item_123", "text": "..." }
{ "type": "transcript.completed", "itemId": "item_123", "text": "..." }
{ "type": "error", "code": "...", "message": "..." }
```
