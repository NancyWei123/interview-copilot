import cors from "@fastify/cors";
import websocket from "@fastify/websocket";
import Fastify, {
  type FastifyInstance,
  type FastifyReply,
  type FastifyRequest,
} from "fastify";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { ServerConfig } from "./config.js";
import { AppError, toAppError } from "./errors.js";
import { PairingService } from "./pairing.js";
import {
  createProviderRegistry,
  ProviderRegistry,
} from "./providers/registry.js";
import { QuestionStore, imageLimits } from "./store.js";
import { OpenAIRealtimeTranscriber } from "./transcription.js";
import type {
  AnswerLanguage,
  CaptureHandler,
  ProviderId,
  StoredImage,
} from "./types.js";

const languageSchema = z.enum(["zh", "en", "bilingual"]);
const providerSchema = z.enum(["openai", "anthropic", "gemini", "deepseek"]);
const createQuestionSchema = z.object({
  text: z.string().trim().max(20_000).default(""),
  language: languageSchema.default("zh"),
});
const updateQuestionSchema = z.object({
  text: z.string().trim().max(20_000),
  language: languageSchema.optional(),
});
const addImageSchema = z.object({
  dataUrl: z.string().min(20),
  source: z.enum(["upload", "phone-camera"]).default("upload"),
  idempotencyKey: z.string().min(8).max(120).optional(),
});
const answerSchema = z.object({
  provider: providerSchema,
  model: z.string().trim().min(1).max(120).optional(),
  language: languageSchema.optional(),
});
const captureSchema = z.object({
  kind: z.enum(["screen", "webcam"]),
  commandId: z.string().uuid().optional(),
});

export interface BuildAppOptions {
  config: ServerConfig;
  captureHandler?: CaptureHandler;
  registry?: ProviderRegistry;
  store?: QuestionStore;
  pairing?: PairingService;
  logger?: boolean;
}

export interface AppContext {
  app: FastifyInstance;
  store: QuestionStore;
  pairing: PairingService;
  registry: ProviderRegistry;
  desktopToken: { token: string; expiresAt: number };
}

function parsed<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new AppError(
      "VALIDATION_ERROR",
      result.error.issues.map((issue) => issue.message).join("; "),
      400,
    );
  }
  return result.data;
}

function bearerToken(request: FastifyRequest): string | undefined {
  const authorization = request.headers.authorization;
  return authorization?.startsWith("Bearer ")
    ? authorization.slice(7)
    : undefined;
}

function sse(reply: FastifyReply, event: string, data: unknown): void {
  reply.raw.write(`event: ${event}\n`);
  reply.raw.write(`data: ${JSON.stringify(data)}\n\n`);
}

export async function buildApp(options: BuildAppOptions): Promise<AppContext> {
  const { config } = options;
  const app = Fastify({
    logger: options.logger
      ? {
          level: "info",
          redact: {
            paths: [
              "req.headers.authorization",
              "headers.authorization",
              "*.apiKey",
              "*.dataUrl",
              "*.base64",
            ],
            censor: "[REDACTED]",
          },
        }
      : false,
    bodyLimit: 12 * 1024 * 1024,
    requestTimeout: 120_000,
  });
  await app.register(cors, {
    origin(origin, callback) {
      if (!origin || config.allowedOrigins.includes(origin))
        return callback(null, true);
      callback(new Error("Origin is not allowed."), false);
    },
  });
  await app.register(websocket, { options: { maxPayload: 2 * 1024 * 1024 } });

  const store = options.store || new QuestionStore(config.dataDir);
  await store.init();
  const pairing =
    options.pairing ||
    new PairingService(config.pairCodeTtlMs, config.tokenTtlMs);
  const registry = options.registry || createProviderRegistry(config);
  const desktopToken = pairing.issueDesktopToken();

  const requireAuth = async (request: FastifyRequest): Promise<void> => {
    pairing.authenticate(bearerToken(request));
  };

  app.setErrorHandler((error, _request, reply) => {
    const appError = toAppError(error);
    if (!reply.sent) {
      reply.status(appError.statusCode).send({
        error: {
          code: appError.code,
          message: appError.message,
          retryable: appError.retryable,
        },
      });
    }
  });

  app.get("/health", async () => ({ status: "ok", version: "0.1.0" }));
  app.get("/api/discovery", async () => ({
    deviceName: config.deviceName,
    providers: registry.status(),
    transcriptionConfigured: Boolean(config.providers.openai.apiKey),
    imageLimits,
  }));

  app.post("/api/pair", async (request) => {
    const body = parsed(
      z.object({
        code: z.string().regex(/^\d{6}$/),
        deviceName: z.string().trim().min(1).max(80),
      }),
      request.body,
    );
    return pairing.pair(body.code, body.deviceName, request.ip);
  });

  app.delete(
    "/api/pair/current",
    { preHandler: requireAuth },
    async (request, reply) => {
      const token = bearerToken(request)!;
      pairing.revoke(token);
      return reply.status(204).send();
    },
  );

  app.get("/api/questions", { preHandler: requireAuth }, async () => ({
    questions: store.list(),
  }));
  app.post(
    "/api/questions",
    { preHandler: requireAuth },
    async (request, reply) => {
      const body = parsed(createQuestionSchema, request.body);
      const question = await store.create(body.text, body.language);
      return reply.status(201).send({ question });
    },
  );
  app.get(
    "/api/questions/:id",
    { preHandler: requireAuth },
    async (request) => {
      const { id } = request.params as { id: string };
      return { question: store.get(id) };
    },
  );
  app.patch(
    "/api/questions/:id",
    { preHandler: requireAuth },
    async (request) => {
      const { id } = request.params as { id: string };
      const body = parsed(updateQuestionSchema, request.body);
      return { question: await store.updateText(id, body.text, body.language) };
    },
  );
  app.post(
    "/api/questions/:id/images",
    { preHandler: requireAuth },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = parsed(addImageSchema, request.body);
      const image = await store.addImage(
        id,
        body.dataUrl,
        body.source,
        body.idempotencyKey,
      );
      return reply.status(201).send({ image, question: store.get(id) });
    },
  );
  app.get(
    "/api/questions/:id/images/:imageId",
    { preHandler: requireAuth },
    async (request, reply) => {
      const { id, imageId } = request.params as { id: string; imageId: string };
      const image = await store.imageBytes(id, imageId);
      return reply.type(image.mimeType).send(image.bytes);
    },
  );
  app.delete(
    "/api/questions/:id/images/:imageId",
    { preHandler: requireAuth },
    async (request, reply) => {
      const { id, imageId } = request.params as { id: string; imageId: string };
      await store.deleteImage(id, imageId);
      return reply.status(204).send();
    },
  );

  app.post(
    "/api/questions/:id/capture",
    { preHandler: requireAuth },
    async (request, reply) => {
      if (!options.captureHandler) {
        throw new AppError(
          "CAPTURE_HOST_UNAVAILABLE",
          "Remote capture is available only while the Windows desktop app is running.",
          503,
          true,
        );
      }
      const { id } = request.params as { id: string };
      const body = parsed(captureSchema, request.body);
      const commandId = body.commandId || randomUUID();
      const capture = await options.captureHandler(body.kind, commandId);
      const source: StoredImage["source"] =
        capture.source === "screen" ? "screen" : "webcam";
      const image = await store.addImage(
        id,
        capture.dataUrl,
        source,
        commandId,
      );
      return reply
        .status(201)
        .send({ commandId, image, question: store.get(id) });
    },
  );

  app.post(
    "/api/questions/:id/answer",
    { preHandler: requireAuth },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = parsed(answerSchema, request.body);
      const question = store.get(id);
      const provider = registry.get(body.provider as ProviderId);
      const model = body.model || provider.defaultModel;
      const language = (body.language || question.language) as AnswerLanguage;
      const images = await store.answerImages(id);
      if (!question.text && images.length === 0) {
        throw new AppError(
          "QUESTION_EMPTY",
          "Add question text or at least one image before generating an answer.",
          400,
        );
      }

      reply.hijack();
      reply.raw.writeHead(200, {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      });
      sse(reply, "meta", { provider: provider.id, model });
      const controller = new AbortController();
      reply.raw.on("close", () => {
        if (!reply.raw.writableEnded) controller.abort();
      });
      let answer = "";
      try {
        for await (const delta of provider.stream({
          questionId: id,
          question:
            question.text ||
            "Read all attached images and answer the question shown.",
          language,
          model,
          images,
          signal: controller.signal,
        })) {
          answer += delta;
          sse(reply, "delta", { text: delta });
        }
        await store.saveAnswer(id, {
          provider: provider.id,
          model,
          language,
          text: answer,
          createdAt: new Date().toISOString(),
        });
        sse(reply, "done", { answer });
      } catch (error) {
        const appError = toAppError(error);
        sse(reply, "error", {
          code: appError.code,
          message: appError.message,
          retryable: appError.retryable,
        });
      } finally {
        reply.raw.end();
      }
    },
  );

  app.get("/ws/transcribe", { websocket: true }, (socket, request) => {
    try {
      const query = request.query as { token?: string };
      pairing.authenticate(query.token);
    } catch (error) {
      const appError = toAppError(error);
      socket.send(
        JSON.stringify({
          type: "error",
          code: appError.code,
          message: appError.message,
        }),
      );
      socket.close(1008, "authentication required");
      return;
    }
    const transcriber = new OpenAIRealtimeTranscriber(
      config.providers.openai.apiKey,
      config.providers.openai.transcribeModel,
      config.providers.openai.baseUrl,
      (event) => {
        if (socket.readyState === socket.OPEN)
          socket.send(JSON.stringify(event));
      },
    );
    socket.on("message", (raw) => {
      try {
        const event = JSON.parse(raw.toString()) as {
          type?: string;
          audio?: string;
          languages?: string[];
          prompt?: string;
          keywords?: string[];
        };
        if (event.type === "start") {
          transcriber.start({
            ...(event.languages ? { languages: event.languages } : {}),
            ...(event.prompt ? { prompt: event.prompt } : {}),
            ...(event.keywords ? { keywords: event.keywords } : {}),
          });
        } else if (event.type === "audio.append" && event.audio) {
          transcriber.append(event.audio);
        } else if (event.type === "audio.commit") {
          transcriber.commit();
        } else if (event.type === "stop") {
          transcriber.close();
        }
      } catch (error) {
        const appError = toAppError(error);
        socket.send(
          JSON.stringify({
            type: "error",
            code: appError.code,
            message: appError.message,
          }),
        );
      }
    });
    socket.on("close", () => transcriber.close());
  });

  return { app, store, pairing, registry, desktopToken };
}
