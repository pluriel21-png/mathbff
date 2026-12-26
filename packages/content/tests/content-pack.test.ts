// @vitest-environment node

import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { execFileSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { validateCatalogTransition, hashContent } from "../src/validator.js";
import { validateContentDirectory } from "../src/directory-validator.js";
import { CatalogSchema } from "../src/schemas.js";

const repositoryRoot = fileURLToPath(new URL("../../../", import.meta.url));
const fixtureDirectory = path.join(repositoryRoot, "packages/content/fixtures/thales");
const packScript = path.join(repositoryRoot, "packages/content/scripts/content-pack.mjs");
const temporaryDirectories: string[] = [];

type JsonObject = Record<string, unknown>;

function readJson<T>(file: string): T {
  return JSON.parse(readFileSync(file, "utf8")) as T;
}

function writeJson(file: string, value: unknown): void {
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

function makeFixture() {
  const temporaryDirectory = mkdtempSync(path.join(os.tmpdir(), "mathbff-content-pack-"));
  temporaryDirectories.push(temporaryDirectory);
  const contentDirectory = path.join(temporaryDirectory, "content");
  const outputDirectory = path.join(temporaryDirectory, "packs");
  cpSync(fixtureDirectory, contentDirectory, { recursive: true });
  return { temporaryDirectory, contentDirectory, outputDirectory };
}

function runPack(contentDirectory: string, outputDirectory: string) {
  return spawnSync(
    process.execPath,
    [packScript, contentDirectory, "--out", outputDirectory],
    { encoding: "utf8" },
  );
}

function readExercise(contentDirectory: string, id: string): JsonObject {
  return readJson<JsonObject>(
    path.join(contentDirectory, "exercises", "3e-maths", `${id}.json`),
  );
}

function writeExercise(contentDirectory: string, exercise: JsonObject): void {
  writeJson(
    path.join(
      contentDirectory,
      "exercises",
      "3e-maths",
      `${String(exercise.id)}.json`,
    ),
    exercise,
  );
}

function catalogFile(contentDirectory: string): string {
  return path.join(contentDirectory, "catalog.json");
}

function outputFiles(outputDirectory: string): string[] {
  return existsSync(outputDirectory) ? readdirSync(outputDirectory).sort() : [];
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe("local content pack builder", () => {
  it("builds a local test pack from published fixture content only", () => {
    const { contentDirectory, outputDirectory } = makeFixture();

    const result = runPack(contentDirectory, outputDirectory);

    expect(result.status, `${result.stdout}\n${result.stderr}`).toBe(0);
    expect(result.stdout).toMatch(/local test pack/i);
    const pack = readJson<JsonObject>(
      path.join(outputDirectory, "course-3e-maths-1.json"),
    );
    expect(pack.version).toBe(1);
    expect((pack.skills as JsonObject[]).map((skill) => skill.id)).toEqual([
      "thales-recognise",
    ]);
    expect((pack.exercises as JsonObject[]).map((exercise) => exercise.id).sort()).toEqual([
      "thales-missing-alignment-1",
      "thales-missing-length-1",
      "thales-non-parallel-1",
    ]);
    expect((pack.tombstones as JsonObject[])).toEqual([]);
    expect(
      (readJson<JsonObject>(catalogFile(contentDirectory)).packs as JsonObject[]).map(
        (entry) => [entry.courseId, entry.version],
      ),
    ).toEqual([["3e-maths", 1]]);
  });

  it("rebuilding unchanged content preserves the pack version and catalog bytes", () => {
    const { contentDirectory, outputDirectory } = makeFixture();
    expect(runPack(contentDirectory, outputDirectory).status).toBe(0);
    const originalCatalog = readFileSync(catalogFile(contentDirectory), "utf8");
    const originalPack = readFileSync(
      path.join(outputDirectory, "course-3e-maths-1.json"),
      "utf8",
    );

    const result = runPack(contentDirectory, outputDirectory);

    expect(result.status).toBe(0);
    expect(readFileSync(catalogFile(contentDirectory), "utf8")).toBe(originalCatalog);
    expect(
      readFileSync(path.join(outputDirectory, "course-3e-maths-1.json"), "utf8"),
    ).toBe(originalPack);
    expect(outputFiles(outputDirectory)).toEqual(["course-3e-maths-1.json"]);
  });

  it("reports a legacy figure kind and can rebuild after deleting the old local test pack", () => {
    const { contentDirectory, outputDirectory } = makeFixture();
    expect(runPack(contentDirectory, outputDirectory).status).toBe(0);
    const previousPackPath = path.join(outputDirectory, "course-3e-maths-1.json");
    const previousPack = readJson<JsonObject>(previousPackPath);
    const previousExercise = (previousPack.exercises as JsonObject[]).find(
      (exercise) => exercise.id === "thales-missing-length-1",
    )!;
    const figure = previousExercise.figure as JsonObject;
    const elements = figure.elements as JsonObject[];
    elements.push({
      id: "old-parallel",
      kind: "parallelMarks",
      segments: ["DE", "BC"],
    });
    writeJson(previousPackPath, previousPack);
    const previousContent = { ...previousPack };
    delete previousContent.version;
    const catalog = readJson<JsonObject>(catalogFile(contentDirectory));
    const packEntry = (catalog.packs as JsonObject[])[0]!;
    packEntry.contentHash = hashContent(previousContent);
    writeJson(catalogFile(contentDirectory), catalog);

    const result = runPack(contentDirectory, outputDirectory);
    const output = `${result.stdout}\n${result.stderr}`;

    expect(result.status).toBe(1);
    expect(output).toMatch(
      /previous local test pack.*built with the removed figure kind.*parallelMarks.*delete that file and run content:pack again/i,
    );
    expect(output).not.toMatch(/TypeError|Cannot read properties/i);

    rmSync(previousPackPath);
    const rebuilt = runPack(contentDirectory, outputDirectory);

    expect(rebuilt.status, `${rebuilt.stdout}\n${rebuilt.stderr}`).toBe(0);
    expect(
      readJson<JsonObject>(path.join(outputDirectory, "course-3e-maths-2.json")).version,
    ).toBe(2);
    expect(
      (readJson<JsonObject>(catalogFile(contentDirectory)).packs as JsonObject[])[0],
    ).toMatchObject({ courseId: "3e-maths", version: 2 });
  });

  it("writes a higher immutable pack for a versioned exercise revision", () => {
    const { contentDirectory, outputDirectory } = makeFixture();
    expect(runPack(contentDirectory, outputDirectory).status).toBe(0);
    const oldPackPath = path.join(outputDirectory, "course-3e-maths-1.json");
    const originalPackBytes = readFileSync(oldPackPath, "utf8");
    const originalPackCatalogHash = (
      readJson<JsonObject>(catalogFile(contentDirectory)).packs as JsonObject[]
    )[0]!.contentHash;
    const exercise = readExercise(contentDirectory, "thales-missing-length-1");
    const statement = exercise.statement as JsonObject;
    writeExercise(contentDirectory, {
      ...exercise,
      version: Number(exercise.version) + 1,
      statement: { ...statement, goal: "Trouver une autre longueur." },
    });

    const result = runPack(contentDirectory, outputDirectory);

    expect(result.status).toBe(0);
    const revised = readJson<JsonObject>(
      path.join(outputDirectory, "course-3e-maths-2.json"),
    );
    const original = readJson<JsonObject>(oldPackPath);
    expect(revised.version).toBe(2);
    expect(readFileSync(oldPackPath, "utf8")).toBe(originalPackBytes);
    expect((revised.exercises as JsonObject[]).map((item) => item.id).sort()).toEqual(
      (original.exercises as JsonObject[]).map((item) => item.id).sort(),
    );
    expect(
      (revised.exercises as JsonObject[]).find(
        (item) => item.id === "thales-missing-length-1",
      )?.version,
    ).toBe(3);
    expect((readJson<JsonObject>(catalogFile(contentDirectory)).packs as JsonObject[])[0])
      .toMatchObject({ courseId: "3e-maths", version: 2 });
    expect(
      (readJson<JsonObject>(catalogFile(contentDirectory)).packs as JsonObject[])[0]!
        .contentHash,
    ).not.toBe(originalPackCatalogHash);
    expect(
      (
        (revised.exercises as JsonObject[]).find(
          (item) => item.id === "thales-missing-length-1",
        )!.statement as JsonObject
      ).goal,
    ).toBe("Trouver une autre longueur.");
  });

  it("refuses a published exercise revision without a version increase and writes nothing", () => {
    const { contentDirectory, outputDirectory } = makeFixture();
    expect(runPack(contentDirectory, outputDirectory).status).toBe(0);
    const catalogBefore = readFileSync(catalogFile(contentDirectory), "utf8");
    const filesBefore = outputFiles(outputDirectory);
    const exercise = readExercise(contentDirectory, "thales-missing-length-1");
    const statement = exercise.statement as JsonObject;
    writeExercise(contentDirectory, {
      ...exercise,
      statement: { ...statement, goal: "A changed goal without a version bump." },
    });

    const result = runPack(contentDirectory, outputDirectory);

    expect(result.status).toBe(1);
    expect(`${result.stdout}\n${result.stderr}`).toMatch(/increase.*version|version.*increase/i);
    expect(readFileSync(catalogFile(contentDirectory), "utf8")).toBe(catalogBefore);
    expect(outputFiles(outputDirectory)).toEqual(filesBefore);
  });

  it("turns a retired exercise into a tombstone without changing the prior pack", () => {
    const { contentDirectory, outputDirectory } = makeFixture();
    expect(runPack(contentDirectory, outputDirectory).status).toBe(0);
    const oldPackPath = path.join(outputDirectory, "course-3e-maths-1.json");
    const oldPackBytes = readFileSync(oldPackPath, "utf8");
    const exercise = readExercise(contentDirectory, "thales-missing-length-1");
    writeExercise(contentDirectory, {
      ...exercise,
      version: Number(exercise.version) + 1,
      status: "retired",
    });

    const result = runPack(contentDirectory, outputDirectory);

    expect(result.status).toBe(0);
    const revised = readJson<JsonObject>(
      path.join(outputDirectory, "course-3e-maths-2.json"),
    );
    expect((revised.exercises as JsonObject[]).some(
      (item) => item.id === "thales-missing-length-1",
    )).toBe(false);
    expect((revised.tombstones as JsonObject[])).toContainEqual({
      schemaVersion: 1,
      id: "thales-missing-length-1",
      version: 3,
      status: "retired",
    });
    expect(readFileSync(oldPackPath, "utf8")).toBe(oldPackBytes);
    expect(
      (readJson<JsonObject>(catalogFile(contentDirectory)).entries as JsonObject[]).find(
        (entry) => entry.id === "thales-missing-length-1",
      ),
    ).toMatchObject({ status: "retired", version: 3 });
    const validation = validateContentDirectory(contentDirectory);
    expect(validation.valid, validation.errors.join("\n")).toBe(true);
  });

  it("refuses invalid content before creating a pack or updating its catalog", () => {
    const { contentDirectory, outputDirectory } = makeFixture();
    const exercise = readExercise(contentDirectory, "thales-missing-length-1");
    const catalog = readJson<JsonObject>(catalogFile(contentDirectory));
    const catalogEntry = (catalog.entries as JsonObject[]).find(
      (entry) => entry.id === exercise.id,
    )!;
    catalogEntry.version = exercise.version;
    catalogEntry.contentHash = hashContent(exercise);
    writeJson(catalogFile(contentDirectory), catalog);
    const catalogBefore = readFileSync(catalogFile(contentDirectory), "utf8");
    const statement = exercise.statement as JsonObject;
    writeExercise(contentDirectory, {
      ...exercise,
      statement: { ...statement, goal: "Changed without a version increase." },
    });

    const result = runPack(contentDirectory, outputDirectory);

    expect(result.status).toBe(1);
    expect(outputFiles(outputDirectory)).toEqual([]);
    expect(readFileSync(catalogFile(contentDirectory), "utf8")).toBe(catalogBefore);
  });

  it("embeds authored exercise JSON without schema defaults", () => {
    const { contentDirectory, outputDirectory } = makeFixture();
    const exercise = readExercise(contentDirectory, "thales-missing-length-1");
    const stages = exercise.stages as JsonObject[];
    const stage = { ...stages[0] };
    delete stage.distractorCount;
    writeExercise(contentDirectory, {
      ...exercise,
      version: Number(exercise.version) + 1,
      stages: [stage, ...stages.slice(1)],
    });

    const catalog = readJson<JsonObject>(catalogFile(contentDirectory));
    const entries = catalog.entries as JsonObject[];
    const entry = entries.find((item) => item.id === exercise.id)!;
    const updatedExercise = readExercise(contentDirectory, "thales-missing-length-1");
    entry.version = updatedExercise.version;
    entry.contentHash = hashContent(updatedExercise);
    writeJson(catalogFile(contentDirectory), catalog);

    const result = runPack(contentDirectory, outputDirectory);

    expect(result.status).toBe(0);
    const pack = readJson<JsonObject>(
      path.join(outputDirectory, "course-3e-maths-1.json"),
    );
    const packedExercise = (pack.exercises as JsonObject[]).find(
      (item) => item.id === exercise.id,
    )!;
    expect(
      (packedExercise.stages as JsonObject[])[0]!.distractorCount,
    ).toBeUndefined();
  });

  it("never overwrites a versioned pack file with different content", () => {
    const { contentDirectory, outputDirectory } = makeFixture();
    mkdirSync(outputDirectory, { recursive: true });
    const conflictingFile = path.join(outputDirectory, "course-3e-maths-1.json");
    writeFileSync(conflictingFile, '{"not":"the fixture pack"}\n');
    const conflictingBytes = readFileSync(conflictingFile, "utf8");
    const catalogBefore = readFileSync(catalogFile(contentDirectory), "utf8");

    const result = runPack(contentDirectory, outputDirectory);

    expect(result.status).toBe(1);
    expect(`${result.stdout}\n${result.stderr}`).toMatch(/will not overwrite|different content/i);
    expect(readFileSync(conflictingFile, "utf8")).toBe(conflictingBytes);
    expect(readFileSync(catalogFile(contentDirectory), "utf8")).toBe(catalogBefore);
  });

  it("requires a pack version to increase only when its content hash changes", () => {
    const previous = {
      schemaVersion: 1,
      entries: [],
      packs: [{ courseId: "3e-maths", version: 1, contentHash: "a".repeat(64) }],
    };

    const changedAtSameVersion = validateCatalogTransition(
      {
        ...previous,
        packs: [{ courseId: "3e-maths", version: 1, contentHash: "b".repeat(64) }],
      },
      previous,
    );
    const bumpedWithoutChange = validateCatalogTransition(
      {
        ...previous,
        packs: [{ courseId: "3e-maths", version: 2, contentHash: "a".repeat(64) }],
      },
      previous,
    );

    expect(changedAtSameVersion.errors.join("\n")).toMatch(/pack.*increase.*version/i);
    expect(bumpedWithoutChange.errors.join("\n")).toMatch(/pack.*version.*only.*content/i);
  });

  it("rejects duplicate pack entries for a course", () => {
    const catalog = {
      schemaVersion: 1,
      entries: [],
      packs: [
        { courseId: "3e-maths", version: 1, contentHash: "a".repeat(64) },
        { courseId: "3e-maths", version: 2, contentHash: "b".repeat(64) },
      ],
    };

    const result = validateCatalogTransition(catalog, {
      schemaVersion: 1,
      entries: [],
      packs: [],
    });

    expect(result.errors.join("\n")).toMatch(/duplicate.*pack.*course.*3e-maths/i);
  });

  it("reports an invalid catalog pack hash with a field-specific correction", () => {
    const { contentDirectory } = makeFixture();
    const catalog = readJson<JsonObject>(catalogFile(contentDirectory));
    catalog.packs = [
      { courseId: "3e-maths", version: 1, contentHash: "not-a-hash" },
    ];
    writeJson(catalogFile(contentDirectory), catalog);

    const result = validateContentDirectory(contentDirectory);

    expect(result.valid).toBe(false);
    expect(result.errors.join("\n")).toMatch(/catalog\.json.*packs.*contentHash.*SHA-256/i);
    expect(result.errors.join("\n")).toMatch(/Fix:.*lowercase 64-character SHA-256/i);
  });

  it.each([
    ["version", { courseId: "3e-maths", version: 0, contentHash: "a".repeat(64) }, /positive integer/i],
    ["course ID", { courseId: "3E Maths", version: 1, contentHash: "a".repeat(64) }, /lowercase kebab-case/i],
  ])("reports an invalid catalog pack %s with a concrete correction", (_field, pack, fix) => {
    const { contentDirectory } = makeFixture();
    const catalog = readJson<JsonObject>(catalogFile(contentDirectory));
    catalog.packs = [pack];
    writeJson(catalogFile(contentDirectory), catalog);

    const result = validateContentDirectory(contentDirectory);

    expect(result.valid).toBe(false);
    const correction = result.errors.join("\n").split("Fix:").at(-1) ?? "";
    expect(correction).toMatch(fix);
  });

  it("requires the catalog to explicitly record its pack versions", () => {
    const result = CatalogSchema.safeParse({
      schemaVersion: 1,
      entries: [],
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.map((issue) => issue.message).join("\n"))
        .toMatch(/packs.*required|expected array/i);
    }
  });

  it("rejects duplicate course pack entries during directory validation", () => {
    const { contentDirectory } = makeFixture();
    const catalog = readJson<JsonObject>(catalogFile(contentDirectory));
    catalog.packs = [
      { courseId: "3e-maths", version: 1, contentHash: "a".repeat(64) },
      { courseId: "3e-maths", version: 2, contentHash: "b".repeat(64) },
    ];
    writeJson(catalogFile(contentDirectory), catalog);

    const result = validateContentDirectory(contentDirectory);

    expect(result.valid).toBe(false);
    expect(result.errors.join("\n")).toMatch(/duplicate course pack catalog entry/i);
    expect(result.errors.join("\n")).toMatch(/keep exactly one last-version entry per course/i);
  });

  it("uses committed pack history to reject a same-version catalog hash change", () => {
    const { temporaryDirectory, contentDirectory, outputDirectory } = makeFixture();
    expect(runPack(contentDirectory, outputDirectory).status).toBe(0);
    execFileSync("git", ["init", "--quiet"], { cwd: temporaryDirectory });
    execFileSync("git", ["config", "user.name", "Pack Builder Tests"], {
      cwd: temporaryDirectory,
    });
    execFileSync("git", ["config", "user.email", "pack-builder@example.invalid"], {
      cwd: temporaryDirectory,
    });
    execFileSync("git", ["add", "--all"], { cwd: temporaryDirectory });
    execFileSync("git", ["commit", "--quiet", "-m", "Record initial local pack"], {
      cwd: temporaryDirectory,
    });

    const catalog = readJson<JsonObject>(catalogFile(contentDirectory));
    const packEntry = (catalog.packs as JsonObject[])[0]!;
    const originalPackBytes = readFileSync(
      path.join(outputDirectory, "course-3e-maths-1.json"),
      "utf8",
    );
    packEntry.contentHash = "f".repeat(64);
    writeJson(catalogFile(contentDirectory), catalog);

    const alternateOutputDirectory = path.join(temporaryDirectory, "alternate-packs");
    const result = runPack(contentDirectory, alternateOutputDirectory);

    expect(result.status).toBe(1);
    expect(`${result.stdout}\n${result.stderr}`).toMatch(/course pack.*must increase version/i);
    expect(outputFiles(alternateOutputDirectory)).toEqual([]);
    expect(readFileSync(path.join(outputDirectory, "course-3e-maths-1.json"), "utf8"))
      .toBe(originalPackBytes);
    expect((readJson<JsonObject>(catalogFile(contentDirectory)).packs as JsonObject[])[0])
      .toMatchObject({ version: 1, contentHash: "f".repeat(64) });
  });
});
