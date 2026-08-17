import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";

const directories: string[] = [];

afterEach(async () => {
  await Promise.all(
    directories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

describe("local API", () => {
  it("protects question routes and supports the authenticated lifecycle", async () => {
    const directory = await mkdtemp(join(tmpdir(), "echopilot-api-"));
    directories.push(directory);
    const config = loadConfig({ DATA_DIR: directory, PORT: "8787" });
    const context = await buildApp({ config });
    const anonymous = await context.app.inject({
      method: "GET",
      url: "/api/questions",
    });
    expect(anonymous.statusCode).toBe(401);

    const headers = { Authorization: `Bearer ${context.desktopToken.token}` };
    const created = await context.app.inject({
      method: "POST",
      url: "/api/questions",
      headers,
      payload: { text: "Explain CAP theorem", language: "en" },
    });
    expect(created.statusCode).toBe(201);
    const id = created.json().question.id as string;
    const listed = await context.app.inject({
      method: "GET",
      url: "/api/questions",
      headers,
    });
    expect(listed.json().questions[0].id).toBe(id);
    await context.app.close();
  });

  it("never exposes the pairing code from public discovery", async () => {
    const directory = await mkdtemp(join(tmpdir(), "echopilot-api-"));
    directories.push(directory);
    const context = await buildApp({
      config: loadConfig({ DATA_DIR: directory }),
    });
    const response = await context.app.inject({
      method: "GET",
      url: "/api/discovery",
    });
    expect(response.statusCode).toBe(200);
    expect(response.body).not.toContain(context.pairing.currentCode().code);
    await context.app.close();
  });
});
