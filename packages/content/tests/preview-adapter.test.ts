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

type ServedModule = { status: number; body: string };

async function waitForServedModule(
  fetchModule: () => Promise<ServedModule>,
  step: string,
  predicate: (body: string) => boolean,
  timeout = 5000,
): Promise<string> {
  const deadline = Date.now() + timeout;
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

async function createPreviewServer(
  directory: string,
  watchFilesystem = false,
  beforeListen?: (server: Awaited<ReturnType<typeof createServer>>) => void,
): Promise<Awaited<ReturnType<typeof createServer>>> {
  const plugin = api.contentPreviewPlugin?.({ directory });
  if (!plugin) throw new Error("The content preview plugin is unavailable.");
  const server = await createServer({
    configFile: false,
    root: path.dirname(directory),
    logLevel: "silent",
    plugins: [plugin],
    server: {
      host: "127.0.0.1",
      port: 0,
      strictPort: false,
      ...(watchFilesystem ? {} : { watch: null }),
    },
  });
  beforeListen?.(server);
  await server.listen();
  return server;
}

async function waitForWatcherReady(
  server: Awaited<ReturnType<typeof createServer>>,
): Promise<void> {
  const watcher = server.watcher as typeof server.watcher & { _readyEmitted?: boolean };
  if (watcher._readyEmitted) return;

  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      watcher.off("ready", onReady);
      reject(new Error("Timed out waiting for Vite's file watcher initial scan."));
    }, 10_000);
    const onReady = () => {
      clearTimeout(timer);
      watcher.off("ready", onReady);
      resolve();
    };
    watcher.on("ready", onReady);
  });
}

function previewModuleUrl(server: Awaited<ReturnType<typeof createServer>>): string {
  const address = server.httpServer?.address();
  if (!address || typeof address === "string") {
    throw new Error("Vite did not open a TCP listener.");
  }
  return `http://127.0.0.1:${address.port}/@id/__x00__virtual:mathbff-content-preview`;
}

async function fetchServedModule(url: string): Promise<ServedModule> {
  const response = await fetch(url);
  return { status: response.status, body: await response.text() };
}

async function waitForFilesystemServedModule(
  fetchModule: () => Promise<ServedModule>,
  sourceFile: string,
  source: string,
  step: string,
  predicate: (body: string) => boolean,
): Promise<string> {
  const deadline = Date.now() + 15_000;
  let nextSaveAt = 0;
  let latestResponse = "No response received.";

  while (Date.now() < deadline) {
    if (Date.now() >= nextSaveAt) {
      writeFileSync(sourceFile, source);
      nextSaveAt = Date.now() + 500;
    }

    try {
      const response = await fetchModule();
      latestResponse = `HTTP ${response.status}\n${response.body}`;
      if (response.status === 200 && predicate(response.body)) return response.body;
    } catch (error) {
      latestResponse = `Request failed: ${String(error)}`;
    }

    await new Promise((resolve) => setTimeout(resolve, 50));
  }

  throw new Error(
    `Timed out during filesystem watcher step "${step}". Last served module:\n${latestResponse}`,
  );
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

it("invalidates and reloads changed, added, and removed files without OS watcher events", async () => {
  const directory = temporaryContentDirectory();
  expect(api.contentPreviewPlugin).toBeTypeOf("function");
  if (!api.contentPreviewPlugin) return;
  const server = await createPreviewServer(directory);
  try {
    expect(server.config.server.watch).toBeNull();
    const moduleUrl = previewModuleUrl(server);
    const fetchModule = () => fetchServedModule(moduleUrl);
    const initialModule = await fetchModule();
    expect(initialModule.status).toBe(200);
    expect(initialModule.body).toContain("thales-figure-all-kinds-draft");

    const moduleGraph = server.environments.client.moduleGraph;
    const virtualModule = moduleGraph.getModuleById(`\0${virtualModuleName}`);
    expect(virtualModule).toBeDefined();
    if (!virtualModule) return;
    const invalidate = vi.spyOn(moduleGraph, "invalidateModule");
    const reload = vi.spyOn(server.ws, "send");
    const sourceFile = path.join(
      directory,
      "exercises/3e-maths/thales-figure-all-kinds-draft.json",
    );
    const addedFile = path.join(directory, "exercises/3e-maths/preview-added-draft.json");
    const original = JSON.parse(readFileSync(sourceFile, "utf8")) as {
      statement: { title: string };
    } & Record<string, unknown>;
    original.statement.title = "Figure modifiée après validation";
    writeFileSync(sourceFile, `${JSON.stringify(original)}\n`);
    server.watcher.emit("change", sourceFile);
    await vi.waitFor(() => expect(reload).toHaveBeenNthCalledWith(1, { type: "full-reload" }));
    expect(invalidate).toHaveBeenNthCalledWith(1, virtualModule);
    const changedModule = await waitForServedModule(
      fetchModule,
      "the changed content",
      (body) =>
        body.includes('"valid":true') && body.includes("Figure modifiée après validation"),
    );
    expect(changedModule).toContain('"valid":true');
    expect(changedModule).toContain("Figure modifiée après validation");
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(reload).toHaveBeenCalledTimes(1);

    const exercise = JSON.parse(readFileSync(sourceFile, "utf8")) as Record<string, unknown>;
    exercise.id = "preview-added-draft";
    writeFileSync(addedFile, `${JSON.stringify(exercise)}\n`);
    server.watcher.emit("add", addedFile);
    await vi.waitFor(() => expect(reload).toHaveBeenNthCalledWith(2, { type: "full-reload" }));
    expect(invalidate).toHaveBeenNthCalledWith(2, virtualModule);
    const addedModule = await waitForServedModule(
      fetchModule,
      "the added content",
      (body) => body.includes('"valid":true') && body.includes("preview-added-draft"),
    );
    expect(addedModule).toContain('"valid":true');
    expect(addedModule).toContain("preview-added-draft");
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(reload).toHaveBeenCalledTimes(2);

    rmSync(addedFile);
    server.watcher.emit("unlink", addedFile);
    await vi.waitFor(() => expect(reload).toHaveBeenNthCalledWith(3, { type: "full-reload" }));
    expect(invalidate).toHaveBeenNthCalledWith(3, virtualModule);
    const removedModule = await waitForServedModule(
      fetchModule,
      "the removed content",
      (body) => body.includes('"valid":true') && !body.includes("preview-added-draft"),
    );
    expect(removedModule).toContain('"valid":true');
    expect(removedModule).not.toContain("preview-added-draft");
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(reload).toHaveBeenCalledTimes(3);
  } finally {
    await server.close();
  }
}, 15_000);

it("serves the second write when no second event arrives inside the change throttle", async () => {
  const directory = temporaryContentDirectory();
  expect(api.contentPreviewPlugin).toBeTypeOf("function");
  if (!api.contentPreviewPlugin) return;

  const server = await createPreviewServer(directory);
  let usingFakeTimers = false;
  try {
    const moduleUrl = previewModuleUrl(server);
    const fetchModule = () => fetchServedModule(moduleUrl);
    const initialModule = await fetchModule();
    expect(initialModule.status).toBe(200);
    expect(initialModule.body).toContain("thales-figure-all-kinds-draft");
    const moduleGraph = server.environments.client.moduleGraph;
    const virtualModule = moduleGraph.getModuleById(`\0${virtualModuleName}`);
    expect(virtualModule).toBeDefined();
    if (!virtualModule) return;
    const invalidate = vi.spyOn(moduleGraph, "invalidateModule");
    const reload = vi.spyOn(server.ws, "send");
    const sourceFile = path.join(
      directory,
      "exercises/3e-maths/thales-figure-all-kinds-draft.json",
    );
    const edited = JSON.parse(readFileSync(sourceFile, "utf8")) as {
      statement: { title: string };
    } & Record<string, unknown>;
    const firstTitle = "Première écriture visible par le watcher";
    const secondTitle = "Seconde écriture dans la fenêtre de throttle";
    edited.statement.title = firstTitle;
    writeFileSync(sourceFile, `${JSON.stringify(edited)}\n`);
    vi.useFakeTimers();
    usingFakeTimers = true;
    server.watcher.emit("change", sourceFile);
    await vi.advanceTimersByTimeAsync(50);
    expect(reload).not.toHaveBeenCalled();

    edited.statement.title = secondTitle;
    writeFileSync(sourceFile, `${JSON.stringify(edited)}\n`);
    await vi.advanceTimersByTimeAsync(50);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(reload).toHaveBeenCalledWith({ type: "full-reload" });
    expect(invalidate).toHaveBeenCalledWith(virtualModule);
    vi.useRealTimers();
    usingFakeTimers = false;

    const reloadedModule = await fetchModule();
    expect(reloadedModule.status).toBe(200);
    expect(reloadedModule.body).toContain(secondTitle);
    expect(reloadedModule.body).not.toContain(firstTitle);
  } finally {
    if (usingFakeTimers) vi.useRealTimers();
    await server.close();
  }
}, 20_000);

it("serves valid edits, actionable invalid-edit errors, and recovery through a real watcher", async () => {
  const directory = temporaryContentDirectory();
  expect(api.contentPreviewPlugin).toBeTypeOf("function");
  if (!api.contentPreviewPlugin) return;

  let reload: ReturnType<typeof vi.spyOn> | undefined;
  let restoreWatcherEmit: (() => void) | undefined;
  const server = await createPreviewServer(directory, true, (createdServer) => {
    reload = vi.spyOn(createdServer.ws, "send");
  });
  try {
    if (!reload) throw new Error("Could not observe Vite's reload messages.");
    await waitForWatcherReady(server);
    reload.mockClear();

    let swallowedFirstChange = false;
    const originalEmit = server.watcher.emit.bind(server.watcher);
    const watcherEmit = vi.spyOn(server.watcher, "emit");
    restoreWatcherEmit = () => watcherEmit.mockRestore();
    watcherEmit.mockImplementation((...args) => {
      if (args[0] === "change" && !swallowedFirstChange) {
        swallowedFirstChange = true;
        return true;
      }
      return originalEmit(...args);
    });

    const moduleUrl = previewModuleUrl(server);
    const fetchModule = () => fetchServedModule(moduleUrl);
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
    const validSource = `${JSON.stringify(edited)}\n`;
    const validModule = await waitForFilesystemServedModule(
      fetchModule,
      sourceFile,
      validSource,
      "the valid edit",
      (body) => body.includes(updatedTitle),
    );
    expect(swallowedFirstChange).toBe(true);
    expect(validModule).toContain(updatedTitle);
    expect(reload).toHaveBeenCalledWith({ type: "full-reload" });

    const invalidModule = await waitForFilesystemServedModule(
      fetchModule,
      sourceFile,
      "{",
      "the actionable invalid-edit result",
      (body) => body.includes('"valid":false') && body.includes("cannot parse JSON"),
    );
    expect(invalidModule).toContain('"valid":false');
    expect(invalidModule).toContain("cannot parse JSON");
    expect(invalidModule).not.toContain(updatedTitle);

    edited.statement.title = "Édition rétablie après une écriture interrompue";
    const recoveredSource = `${JSON.stringify(edited)}\n`;
    const recoveredModule = await waitForFilesystemServedModule(
      fetchModule,
      sourceFile,
      recoveredSource,
      "the recovered valid edit",
      (body) =>
        body.includes('"valid":true') &&
        body.includes("Édition rétablie après une écriture interrompue"),
    );
    expect(recoveredModule).toContain('"valid":true');
    expect(recoveredModule).toContain("Édition rétablie après une écriture interrompue");
  } finally {
    restoreWatcherEmit?.();
    reload?.mockRestore();
    await server.close();
  }
}, 60_000);

it("cancels a queued preview reload when the Vite server closes", async () => {
  const directory = temporaryContentDirectory();
  expect(api.contentPreviewPlugin).toBeTypeOf("function");
  if (!api.contentPreviewPlugin) return;

  const server = await createPreviewServer(directory);
  let reload: { mockRestore(): void } | undefined;
  const scheduledTimeouts = vi.spyOn(globalThis, "setTimeout");
  const clearedTimeouts = vi.spyOn(globalThis, "clearTimeout");

  try {
    const sourceFile = path.join(
      directory,
      "exercises/3e-maths/thales-figure-all-kinds-draft.json",
    );
    const source = JSON.parse(readFileSync(sourceFile, "utf8")) as {
      statement: { title: string };
    } & Record<string, unknown>;
    const timerCallOffset = scheduledTimeouts.mock.calls.length;
    reload = vi.spyOn(server.ws, "send");
    source.statement.title = "Édition avant fermeture du serveur";
    writeFileSync(sourceFile, `${JSON.stringify(source)}\n`);
    server.watcher.emit("change", sourceFile);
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
