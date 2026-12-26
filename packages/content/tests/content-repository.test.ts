// @vitest-environment node

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, expect, it } from "vitest";
import { build } from "vite";
import { InMemoryContentRepository } from "@mathbff/content/content-repository";
import { loadPreviewContentDirectory } from "../src/preview-adapter.js";

const repositoryRoot = fileURLToPath(new URL("../../../", import.meta.url));
const fixtureDirectory = fileURLToPath(new URL("../fixtures/thales/", import.meta.url));
const temporaryDirectories: string[] = [];

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

it("exports the in-memory content repository from its browser-safe package subpath", () => {
  const loaded = loadPreviewContentDirectory(fixtureDirectory);
  if (!loaded.valid) throw new Error("The content fixture did not validate.");

  const repository = new InMemoryContentRepository(loaded.content);

  expect(repository.listItems()).toContainEqual({
    id: "thales-figure-all-kinds-draft",
    type: "exercise",
    status: "draft",
    title: "Figure de démonstration",
  });
  expect(repository.getExercise("thales-figure-all-kinds-draft")?.stages).toHaveLength(1);
});

it("bundles the repository subpath for browsers without Zod or Node built-ins", async () => {
  const directory = mkdtempSync(path.join(repositoryRoot, "packages/content/tests/.repository-entry-"));
  temporaryDirectories.push(directory);
  const entry = path.join(directory, "entry.ts");
  writeFileSync(
    entry,
    'export { InMemoryContentRepository } from "@mathbff/content/content-repository";\n',
  );

  const result = await build({
    configFile: false,
    logLevel: "silent",
    root: repositoryRoot,
    build: {
      write: false,
      minify: false,
      lib: { entry, formats: ["es"] },
    },
  });
  const outputs = Array.isArray(result) ? result : "output" in result ? [result] : [];
  if (outputs.length === 0) throw new Error("Vite did not return a browser bundle.");
  const chunks = outputs.flatMap((output) => output.output).filter((item) => "code" in item);

  expect(chunks).toHaveLength(1);
  expect(chunks[0]?.exports).toContain("InMemoryContentRepository");
  expect(chunks[0]?.imports).toEqual([]);
  expect(chunks[0]?.dynamicImports).toEqual([]);
  expect(
    Object.keys(chunks[0]?.modules ?? {}).some((id) => /node_modules[\\/]zod[\\/]/.test(id)),
  ).toBe(false);
});
