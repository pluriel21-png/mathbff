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
    expect(reload).toHaveBeenNthCalledWith(1, { type: "full-reload" });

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
    expect(reload).toHaveBeenNthCalledWith(2, { type: "full-reload" });

    const removeEvent = waitForFileEvent(server, "unlink", addedFile);
    rmSync(addedFile);
    await removeEvent;

    const afterRemove = readVirtualPayload(plugin, resolvedId);
    expect(afterRemove.content?.exercises.map(({ id }) => id)).not.toContain(
      "preview-added-draft",
    );
    expect(reload).toHaveBeenNthCalledWith(3, { type: "full-reload" });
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
      expect(response.ok).toBe(true);
      return response.text();
    };

    expect(await fetchModule()).toContain("thales-figure-all-kinds-draft");

    const sourceFile = path.join(
      directory,
      "exercises/3e-maths/thales-figure-all-kinds-draft.json",
    );
    const edited = JSON.parse(readFileSync(sourceFile, "utf8")) as {
      statement: { title: string };
    } & Record<string, unknown>;
    const updatedTitle = "Édition validée servie par Vite";
    const editEvent = waitForFileEvent(server, "change", sourceFile);
    edited.statement.title = updatedTitle;
    writeFileSync(sourceFile, `${JSON.stringify(edited)}\n`);
    await editEvent;

    expect(await fetchModule()).toContain(updatedTitle);

    const invalidEditEvent = waitForFileEvent(server, "change", sourceFile);
    writeFileSync(sourceFile, "{");
    await invalidEditEvent;

    const invalidModule = await fetchModule();
    expect(invalidModule).toContain('"valid":false');
    expect(invalidModule).toContain("cannot parse JSON");
    expect(invalidModule).not.toContain(updatedTitle);

    const recoveryEvent = waitForFileEvent(server, "change", sourceFile);
    edited.statement.title = "Édition rétablie après une écriture interrompue";
    writeFileSync(sourceFile, `${JSON.stringify(edited)}\n`);
    await recoveryEvent;

    const recoveredModule = await fetchModule();
    expect(recoveredModule).toContain('"valid":true');
    expect(recoveredModule).toContain("Édition rétablie après une écriture interrompue");
  } finally {
    await server.close();
  }
}, 20_000);
