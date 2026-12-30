// @vitest-environment node

import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { createServer } from "vite";
import * as contentApi from "../src/index.js";
import * as previewApi from "../src/preview-adapter.js";
import * as vitePluginApi from "../src/vite-preview-plugin.js";

const fixtureDirectory = path.join(process.cwd(), "packages/content/fixtures/thales");
const temporaryDirectories: string[] = [];
const virtualModuleName = "virtual:mathbff-content-preview";

type PreviewContent = {
  courses: { id: string; status: string; title: string }[];
  skills: { id: string; status: string; title: string }[];
  exercises: {
    id: string;
    status: string;
    statement: { title: string };
    stages: unknown[];
  }[];
};
type PreviewLoadResult = {
  valid: boolean;
  content?: PreviewContent;
  errors: string[];
  diagnostics: { field: string; fix: string }[];
};
type Repository = {
  listItems(): { id: string; type: string; status: string; title: string }[];
  getExercise(id: string): PreviewContent["exercises"][number] | undefined;
};
type Plugin = {
  name: string;
  resolveId(id: string): string | null | undefined;
  load(id: string): string | null | undefined;
};

const api = { ...contentApi, ...previewApi, ...vitePluginApi } as unknown as {
  loadPreviewContentDirectory?: (directory: string) => PreviewLoadResult;
  InMemoryContentRepository?: new (content: PreviewContent) => Repository;
  contentPreviewPlugin?: (options?: { directory?: string }) => Plugin;
};

function temporaryContentDirectory(): string {
  const root = mkdtempSync(path.join(os.tmpdir(), "mathbff-preview-"));
  temporaryDirectories.push(root);
  const contentDirectory = path.join(root, "content");
  cpSync(fixtureDirectory, contentDirectory, { recursive: true });
  return contentDirectory;
}

function waitForFileEvent(
  server: Awaited<ReturnType<typeof createServer>>,
  event: "add" | "change" | "unlink",
  expectedPath: string,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      server.watcher.off(event, listener);
      reject(new Error(`Timed out waiting for ${event} on ${expectedPath}.`));
    }, 5000);
    const listener = (changedPath: string) => {
      if (path.resolve(changedPath) !== expectedPath) return;
      clearTimeout(timer);
      server.watcher.off(event, listener);
      resolve();
    };
    server.watcher.on(event, listener);
  });
}

type ServedModule = { status: number; body: string };

async function waitForServedModule(
  fetchModule: () => Promise<ServedModule>,
  step: string,
  predicate: (body: string) => boolean,
): Promise<string> {
  const deadline = Date.now() + 5000;
  let latestResponse = "No response received.";

  while (Date.now() < deadline) {
    try {
      const response = await fetchModule();
      latestResponse = `HTTP ${response.status}\n${response.body}`;
      if (response.status === 200 && predicate(response.body)) return response.body;
    } catch (error) {
      latestResponse = `Request failed: ${String(error)}`;
    }

    await new Promise((resolve) => setTimeout(resolve, 25));
  }

  throw new Error(`Timed out waiting for ${step}. Last served module:\n${latestResponse}`);
}

function waitForWatcherReady(
  server: Awaited<ReturnType<typeof createServer>>,
): Promise<void> {
  const watcher = server.watcher as typeof server.watcher & {
    _readyEmitted?: boolean;
  };
  // Chokidar emits "ready" once, so account for a scan completed before this call.
  if (watcher._readyEmitted) return Promise.resolve();

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      watcher.off("ready", listener);
      reject(new Error("Timed out waiting for Vite's file watcher initial scan to complete."));
    }, 10_000);
    const listener = () => {
      clearTimeout(timer);
      watcher.off("ready", listener);
      resolve();
    };
    watcher.on("ready", listener);
  });
}

function readVirtualPayload(plugin: Plugin, id: string): PreviewLoadResult {
  const source = plugin.load(id);
  if (!source) throw new Error(`Virtual module ${id} did not load.`);
  return JSON.parse(source.replace(/^export default /, "").replace(/;$/, "")) as PreviewLoadResult;
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

it("loads valid fixture content, including drafts, through the directory validator", () => {
  expect(api.loadPreviewContentDirectory).toBeTypeOf("function");
  if (!api.loadPreviewContentDirectory) return;
  const loaded = api.loadPreviewContentDirectory(fixtureDirectory);

  expect(loaded.valid).toBe(true);
  expect(loaded.content?.exercises.map(({ id, status }) => [id, status])).toContainEqual([
    "thales-figure-all-kinds-draft",
    "draft",
  ]);
});

it("returns structured actionable validation errors instead of invalid content", () => {
  const directory = temporaryContentDirectory();
  const invalidFile = path.join(
    directory,
    "exercises/3e-maths/thales-figure-all-kinds-draft.json",
  );
  writeFileSync(invalidFile, "{");
  expect(api.loadPreviewContentDirectory).toBeTypeOf("function");
  if (!api.loadPreviewContentDirectory) return;

  const loaded = api.loadPreviewContentDirectory(directory);

  expect(loaded.valid).toBe(false);
  expect(loaded.content).toBeUndefined();
  expect(loaded.errors.join("\n")).toMatch(/cannot parse JSON/i);
  expect(loaded.diagnostics.some(({ field, fix }) => field === "JSON" && fix.length > 0)).toBe(
    true,
  );
});

it("lists item statuses including drafts and retrieves full exercises in memory", () => {
  expect(api.loadPreviewContentDirectory).toBeTypeOf("function");
  expect(api.InMemoryContentRepository).toBeTypeOf("function");
  if (!api.loadPreviewContentDirectory || !api.InMemoryContentRepository) return;
  const loaded = api.loadPreviewContentDirectory(fixtureDirectory);
  if (!loaded.content) return;
  const repository = new api.InMemoryContentRepository(loaded.content);

  expect(repository.listItems()).toContainEqual({
    id: "thales-figure-all-kinds-draft",
    type: "exercise",
    status: "draft",
    title: "Figure de démonstration",
  });
  expect(repository.getExercise("thales-figure-all-kinds-draft")?.stages).toHaveLength(1);
  expect(repository.getExercise("missing-exercise")).toBeUndefined();
});

it("serves a virtual module and reloads its content for added and removed exercise files", async () => {
  const directory = temporaryContentDirectory();
  const root = path.dirname(directory);
  expect(api.contentPreviewPlugin).toBeTypeOf("function");
  if (!api.contentPreviewPlugin) return;
  const plugin = api.contentPreviewPlugin({ directory });
  expect(plugin.resolveId(virtualModuleName)).toBe("\0virtual:mathbff-content-preview");
  const resolvedId = plugin.resolveId(virtualModuleName)!;
  const initialModule = plugin.load(resolvedId)!;
  expect(initialModule).toContain("thales-figure-all-kinds-draft");

  const server = await createServer({
    configFile: false,
    root,
    logLevel: "silent",
    plugins: [plugin],
    server: { middlewareMode: true },
  });
  try {
    await waitForWatcherReady(server);
    await server.ssrLoadModule(virtualModuleName);
    const reload = vi.spyOn(server.ws, "send");
    const sourceFile = path.join(
      directory,
      "exercises/3e-maths/thales-figure-all-kinds-draft.json",
    );
    const addedFile = path.join(directory, "exercises/3e-maths/preview-added-draft.json");
    const original = JSON.parse(readFileSync(sourceFile, "utf8")) as {
      statement: { title: string };
    } & Record<string, unknown>;
    const changeEvent = waitForFileEvent(server, "change", sourceFile);
    original.statement.title = "Figure modifiée après validation";
    writeFileSync(sourceFile, `${JSON.stringify(original)}\n`);
    await changeEvent;
    const afterEdit = readVirtualPayload(plugin, resolvedId);
    expect(afterEdit.valid).toBe(true);
    expect(
      afterEdit.content?.exercises.find(({ id }) => id === "thales-figure-all-kinds-draft")
        ?.statement.title,
    ).toBe("Figure modifiée après validation");
    await vi.waitFor(() => expect(reload).toHaveBeenNthCalledWith(1, { type: "full-reload" }));

    const exercise = JSON.parse(readFileSync(sourceFile, "utf8")) as Record<string, unknown>;
    exercise.id = "preview-added-draft";
    const addEvent = waitForFileEvent(server, "add", addedFile);
    writeFileSync(addedFile, `${JSON.stringify(exercise)}\n`);
    await addEvent;

    const currentPayload = readVirtualPayload(plugin, resolvedId);
    expect(currentPayload.valid).toBe(true);
    expect(currentPayload.content?.exercises.map(({ id }) => id)).toContain(
      "preview-added-draft",
    );
    await vi.waitFor(() => expect(reload).toHaveBeenNthCalledWith(2, { type: "full-reload" }));

    const removeEvent = waitForFileEvent(server, "unlink", addedFile);
    rmSync(addedFile);
    await removeEvent;

    const afterRemove = readVirtualPayload(plugin, resolvedId);
    expect(afterRemove.content?.exercises.map(({ id }) => id)).not.toContain(
      "preview-added-draft",
    );
    await vi.waitFor(() => expect(reload).toHaveBeenNthCalledWith(3, { type: "full-reload" }));
  } finally {
    await server.close();
  }
}, 20_000);

it("serves validated edits and actionable invalid-edit errors through a real Vite dev server", async () => {
  const directory = temporaryContentDirectory();
  const root = path.dirname(directory);
  expect(api.contentPreviewPlugin).toBeTypeOf("function");
  if (!api.contentPreviewPlugin) return;

  const server = await createServer({
    configFile: false,
    root,
    logLevel: "silent",
    plugins: [api.contentPreviewPlugin({ directory })],
    server: { host: "127.0.0.1", port: 0, strictPort: false },
  });
  try {
    await server.listen();
    await waitForWatcherReady(server);
    const address = server.httpServer?.address();
    if (!address || typeof address === "string") {
      throw new Error("Vite did not open a TCP listener.");
    }
    const moduleUrl = `http://127.0.0.1:${address.port}/@id/__x00__virtual:mathbff-content-preview`;
    const fetchModule = async () => {
      const response = await fetch(moduleUrl);
      return { status: response.status, body: await response.text() };
    };

    const initialModule = await fetchModule();
    expect(initialModule.status).toBe(200);
    expect(initialModule.body).toContain("thales-figure-all-kinds-draft");

    const sourceFile = path.join(
      directory,
      "exercises/3e-maths/thales-figure-all-kinds-draft.json",
    );
    const edited = JSON.parse(readFileSync(sourceFile, "utf8")) as {
      statement: { title: string };
    } & Record<string, unknown>;
    const updatedTitle = "Édition validée servie par Vite";
    edited.statement.title = updatedTitle;
    writeFileSync(sourceFile, `${JSON.stringify(edited)}\n`);
    await waitForServedModule(fetchModule, "the validated edit", (body) =>
      body.includes(updatedTitle),
    );

    writeFileSync(sourceFile, "{");
    const invalidModule = await waitForServedModule(
      fetchModule,
      "the actionable invalid-edit result",
      (body) => body.includes('"valid":false') && body.includes("cannot parse JSON"),
    );
    expect(invalidModule).toContain('"valid":false');
    expect(invalidModule).toContain("cannot parse JSON");
    expect(invalidModule).not.toContain(updatedTitle);

    edited.statement.title = "Édition rétablie après une écriture interrompue";
    writeFileSync(sourceFile, `${JSON.stringify(edited)}\n`);
    const recoveredModule = await waitForServedModule(
      fetchModule,
      "the recovered valid edit",
      (body) =>
        body.includes('"valid":true') &&
        body.includes("Édition rétablie après une écriture interrompue"),
    );
    expect(recoveredModule).toContain('"valid":true');
    expect(recoveredModule).toContain("Édition rétablie après une écriture interrompue");
  } finally {
    await server.close();
  }
}, 20_000);

it("serves the second write when it lands inside Chokidar's change throttle", async () => {
  const directory = temporaryContentDirectory();
  const root = path.dirname(directory);
  expect(api.contentPreviewPlugin).toBeTypeOf("function");
  if (!api.contentPreviewPlugin) return;

  const plugin = api.contentPreviewPlugin({ directory });
  const server = await createServer({
    configFile: false,
    root,
    logLevel: "silent",
    plugins: [plugin],
    server: { host: "127.0.0.1", port: 0, strictPort: false },
  });
  const sourceFile = path.join(
    directory,
    "exercises/3e-maths/thales-figure-all-kinds-draft.json",
  );
  let reload: { mockRestore(): void } | undefined;

  try {
    await server.listen();
    await waitForWatcherReady(server);
    const address = server.httpServer?.address();
    if (!address || typeof address === "string") {
      throw new Error("Vite did not open a TCP listener.");
    }
    const moduleUrl = `http://127.0.0.1:${address.port}/@id/__x00__virtual:mathbff-content-preview`;
    const fetchModule = async () => {
      const response = await fetch(moduleUrl);
      return { status: response.status, body: await response.text() };
    };
    const initialModule = await fetchModule();
    expect(initialModule.status).toBe(200);
    expect(initialModule.body).toContain("thales-figure-all-kinds-draft");
    let firstReloadedModule: ServedModule | undefined;
    let firstReloadError: unknown;
    let firstReloadStarted = false;
    let moduleAtFirstReload: string | undefined;
    const originalSend = server.ws.send.bind(server.ws);
    reload = vi.spyOn(server.ws, "send").mockImplementation((...args) => {
      originalSend(...args);
      const payload = args[0] as unknown;
      if (
        firstReloadStarted ||
        typeof payload !== "object" ||
        payload === null ||
        !("type" in payload) ||
        payload.type !== "full-reload"
      ) {
        return;
      }
      firstReloadStarted = true;
      moduleAtFirstReload = plugin.load(`\0${virtualModuleName}`) ?? undefined;
      void fetchModule().then(
        (module) => {
          firstReloadedModule = module;
        },
        (error: unknown) => {
          firstReloadError = error;
        },
      );
    });

    const edited = JSON.parse(readFileSync(sourceFile, "utf8")) as {
      statement: { title: string };
    } & Record<string, unknown>;
    const firstTitle = "Première écriture visible par le watcher";
    const secondTitle = "Seconde écriture dans la fenêtre de throttle";
    edited.statement.title = firstTitle;
    const secondWrite = new Promise<void>((resolve, reject) => {
      const onFirstChange = (changedPath: string) => {
        if (path.resolve(changedPath) !== sourceFile) return;
        server.watcher.off("change", onFirstChange);
        clearTimeout(timeout);
        queueMicrotask(() => {
          try {
            edited.statement.title = secondTitle;
            writeFileSync(sourceFile, `${JSON.stringify(edited)}\n`);
            resolve();
          } catch (error) {
            reject(error);
          }
        });
      };
      const timeout = setTimeout(() => {
        server.watcher.off("change", onFirstChange);
        reject(new Error("Timed out waiting for the first high-level change before the second write."));
      }, 5000);
      server.watcher.on("change", onFirstChange);
    });
    writeFileSync(sourceFile, `${JSON.stringify(edited)}\n`);
    await secondWrite;
    await vi.waitFor(
      () => {
        if (firstReloadError) throw firstReloadError;
        expect(firstReloadedModule, "the first module served after Vite's reload").toBeDefined();
      },
      { timeout: 5000, interval: 10 },
    );
    expect(moduleAtFirstReload).toContain(secondTitle);
    expect(moduleAtFirstReload).not.toContain(firstTitle);
    expect(firstReloadedModule?.status).toBe(200);
    expect(firstReloadedModule?.body).toContain(secondTitle);
    expect(reload).toHaveBeenCalledTimes(1);
    await waitForServedModule(
      fetchModule,
      "the second write made inside the first change callback",
      (body) => body.includes(secondTitle),
    );
  } finally {
    reload?.mockRestore();
    await server.close();
  }
}, 20_000);

it("cancels a queued preview reload when the Vite server closes", async () => {
  const directory = temporaryContentDirectory();
  const root = path.dirname(directory);
  expect(api.contentPreviewPlugin).toBeTypeOf("function");
  if (!api.contentPreviewPlugin) return;

  const server = await createServer({
    configFile: false,
    root,
    logLevel: "silent",
    plugins: [api.contentPreviewPlugin({ directory })],
    server: { host: "127.0.0.1", port: 0, strictPort: false },
  });
  let reload: { mockRestore(): void } | undefined;
  const scheduledTimeouts = vi.spyOn(globalThis, "setTimeout");
  const clearedTimeouts = vi.spyOn(globalThis, "clearTimeout");

  try {
    await server.listen();
    await waitForWatcherReady(server);
    const sourceFile = path.join(
      directory,
      "exercises/3e-maths/thales-figure-all-kinds-draft.json",
    );
    const source = JSON.parse(readFileSync(sourceFile, "utf8")) as {
      statement: { title: string };
    } & Record<string, unknown>;
    const changeEvent = waitForFileEvent(server, "change", sourceFile);
    const timerCallOffset = scheduledTimeouts.mock.calls.length;
    reload = vi.spyOn(server.ws, "send");
    source.statement.title = "Édition avant fermeture du serveur";
    writeFileSync(sourceFile, `${JSON.stringify(source)}\n`);
    await changeEvent;
    const reloadTimerIndex = scheduledTimeouts.mock.calls.findIndex(
      ([, delay], index) => index >= timerCallOffset && delay === 100,
    );
    expect(reloadTimerIndex).toBeGreaterThanOrEqual(0);
    const reloadTimer = scheduledTimeouts.mock.results[reloadTimerIndex]?.value;
    expect(reloadTimer).toBeDefined();
    await server.close();

    expect(reload).not.toHaveBeenCalled();
    expect(clearedTimeouts).toHaveBeenCalledWith(reloadTimer);
  } finally {
    reload?.mockRestore();
    await server.close();
    scheduledTimeouts.mockRestore();
    clearedTimeouts.mockRestore();
  }
}, 20_000);
