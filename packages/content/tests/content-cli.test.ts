// @vitest-environment node

import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const repositoryRoot = fileURLToPath(new URL("../../../", import.meta.url));
const cliPath = path.join(repositoryRoot, "packages/content/scripts/content-validate.mjs");
const fixturePath = path.join(repositoryRoot, "packages/content/fixtures/thales");
const temporaryDirectories: string[] = [];

function writeJson(file: string, value: unknown): void {
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const members = Object.entries(value).sort(([left], [right]) =>
      left < right ? -1 : left > right ? 1 : 0,
    );
    return `{${members.map(([key, child]) => `${JSON.stringify(key)}:${canonicalJson(child)}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

function contentHash(value: unknown): string {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}

function makeGitFixture(): { repository: string; contentDirectory: string } {
  const repository = mkdtempSync(path.join(os.tmpdir(), "mathbff-content-cli-git-"));
  temporaryDirectories.push(repository);
  const contentDirectory = path.join(repository, "content");
  cpSync(fixturePath, contentDirectory, { recursive: true });
  initializeGitFixture(repository);
  return { repository, contentDirectory };
}

function makeRootGitFixture(): { repository: string; contentDirectory: string } {
  const repository = mkdtempSync(path.join(os.tmpdir(), "mathbff-content-cli-root-git-"));
  temporaryDirectories.push(repository);
  cpSync(fixturePath, repository, { recursive: true });
  initializeGitFixture(repository);
  return { repository, contentDirectory: repository };
}

function initializeGitFixture(repository: string): void {
  const noGlobalConfig = path.join(repository, "no-global-git-config");
  const env = {
    ...process.env,
    GIT_CONFIG_GLOBAL: noGlobalConfig,
    GIT_CONFIG_NOSYSTEM: "1",
  };
  const init = spawnSync("git", ["init", "--quiet"], {
    cwd: repository,
    env,
    encoding: "utf8",
  });
  if (init.status !== 0) throw new Error(`Could not initialize temporary Git repository: ${init.stderr}`);
  for (const [key, value] of [
    ["user.name", "Content Validator Tests"],
    ["user.email", "content-validator@example.invalid"],
    ["commit.gpgsign", "false"],
  ] as const) {
    const result = spawnSync("git", ["config", "--local", key, value], {
      cwd: repository,
      env,
      encoding: "utf8",
    });
    if (result.status !== 0) throw new Error(`Could not set temporary Git config ${key}.`);
  }
  commitFixture(repository, env, "Add content fixture");
}

function commitFixture(repository: string, env: NodeJS.ProcessEnv, message: string): void {
  for (const args of [
    ["add", "--all"],
    ["commit", "--quiet", "-m", message],
  ]) {
    const result = spawnSync("git", args, {
      cwd: repository,
      env,
      encoding: "utf8",
    });
    if (result.status !== 0) {
      throw new Error(`Could not run git ${args.join(" ")}: ${result.stderr}`);
    }
  }
}

function temporaryGitEnvironment(repository: string): NodeJS.ProcessEnv {
  return {
    ...process.env,
    GIT_CONFIG_GLOBAL: path.join(repository, "no-global-git-config"),
    GIT_CONFIG_NOSYSTEM: "1",
  };
}

function removeCatalogEntry(contentDirectory: string, id: string): void {
  const catalogPath = path.join(contentDirectory, "catalog.json");
  const catalog = JSON.parse(readFileSync(catalogPath, "utf8")) as {
    entries: Array<Record<string, unknown>>;
  };
  catalog.entries = catalog.entries.filter((entry) => entry.id !== id);
  writeJson(catalogPath, catalog);
}

function runCli(
  contentDirectory: string,
  options: { cwd?: string; env?: NodeJS.ProcessEnv } = {},
) {
  return spawnSync(process.execPath, [cliPath, contentDirectory], {
    cwd: options.cwd ?? repositoryRoot,
    env: options.env,
    encoding: "utf8",
  });
}

function readJson<T>(file: string): T {
  return JSON.parse(readFileSync(file, "utf8")) as T;
}

type SkillRecord = Record<string, unknown> & {
  id: string;
  version: number;
  status: string;
};

type ExerciseRecord = Record<string, unknown> & {
  id: string;
  version: number;
  status: string;
  stages: Array<Record<string, unknown>>;
};

function updateCatalogEntry(
  contentDirectory: string,
  item: Record<string, unknown> & { id: string; version: number; status: string },
): void {
  const catalogPath = path.join(contentDirectory, "catalog.json");
  const catalog = readJson<{
    entries: Array<Record<string, unknown> & { id: string }>;
  }>(catalogPath);
  const entry = catalog.entries.find((candidate) => candidate.id === item.id);
  if (!entry) throw new Error(`Missing catalog entry ${item.id}.`);
  entry.version = item.version;
  entry.status = item.status;
  entry.contentHash = contentHash(item);
  if (item.status === "retired" && typeof item.replacedBy === "string") {
    entry.replacedBy = item.replacedBy;
  } else {
    delete entry.replacedBy;
  }
  writeJson(catalogPath, catalog);
}

function makeReplacementFixture(): {
  repository: string;
  contentDirectory: string;
  env: NodeJS.ProcessEnv;
  skillPath: string;
  skills: SkillRecord[];
  retiredSkillA: SkillRecord;
  publishedSkillB: SkillRecord;
  publishedSkillC: SkillRecord;
  practicePathsForB: string[];
} {
  const { repository, contentDirectory } = makeGitFixture();
  const env = temporaryGitEnvironment(repository);
  const skillPath = path.join(contentDirectory, "skills", "3e-maths.json");
  const skills = readJson<SkillRecord[]>(skillPath);
  const publishedSkillC = skills.find((skill) => skill.id === "thales-recognise");
  if (!publishedSkillC) throw new Error("Fixture skill is missing.");

  const retiredSkillA: SkillRecord = {
    ...publishedSkillC,
    id: "retired-skill-a",
    version: 1,
    status: "retired",
    replacedBy: "retired-skill-b",
  };
  const publishedSkillB: SkillRecord = {
    ...publishedSkillC,
    id: "retired-skill-b",
    title: "Compétence intermédiaire de Thalès",
  };
  skills.push(retiredSkillA, publishedSkillB);
  writeJson(skillPath, skills);

  const catalogPath = path.join(contentDirectory, "catalog.json");
  const catalog = readJson<{ entries: Array<Record<string, unknown>> }>(catalogPath);
  catalog.entries.push(
    {
      id: retiredSkillA.id,
      version: retiredSkillA.version,
      status: retiredSkillA.status,
      contentHash: contentHash(retiredSkillA),
      replacedBy: retiredSkillA.replacedBy,
    },
    {
      id: publishedSkillB.id,
      version: publishedSkillB.version,
      status: publishedSkillB.status,
      contentHash: contentHash(publishedSkillB),
    },
  );
  writeJson(catalogPath, catalog);

  const sourceExercisePath = path.join(
    contentDirectory,
    "exercises/3e-maths/thales-missing-length-1.json",
  );
  const sourceExercise = readJson<ExerciseRecord>(sourceExercisePath);
  const practicePathsForB = ["retired-skill-b-practice-1", "retired-skill-b-practice-2"].map(
    (id) => {
      const exercise: ExerciseRecord = {
        ...sourceExercise,
        id,
        stages: sourceExercise.stages.map((stage) => ({
          ...stage,
          skillId: publishedSkillB.id,
        })),
      };
      const exercisePath = path.join(
        contentDirectory,
        "exercises/3e-maths",
        `${id}.json`,
      );
      writeJson(exercisePath, exercise);
      catalog.entries.push({
        id: exercise.id,
        version: exercise.version,
        status: exercise.status,
        contentHash: contentHash(exercise),
      });
      return exercisePath;
    },
  );
  writeJson(catalogPath, catalog);
  commitFixture(repository, env, "Prepare valid replacement fixture");

  const initialValidation = runCli(contentDirectory, { cwd: repository, env });
  if (initialValidation.status !== 0) {
    throw new Error(
      `Replacement fixture must validate before the retirement: ${initialValidation.stderr}`,
    );
  }

  return {
    repository,
    contentDirectory,
    env,
    skillPath,
    skills,
    retiredSkillA,
    publishedSkillB,
    publishedSkillC,
    practicePathsForB,
  };
}

function retireSkillBInFavorOfC(fixture: ReturnType<typeof makeReplacementFixture>): void {
  const retiredSkillB: SkillRecord = {
    ...fixture.publishedSkillB,
    version: fixture.publishedSkillB.version + 1,
    status: "retired",
    replacedBy: fixture.publishedSkillC.id,
  };
  const currentSkills = readJson<SkillRecord[]>(fixture.skillPath).map((skill) =>
    skill.id === retiredSkillB.id ? retiredSkillB : skill,
  );
  writeJson(fixture.skillPath, currentSkills);
  updateCatalogEntry(fixture.contentDirectory, retiredSkillB);

  for (const exercisePath of fixture.practicePathsForB) {
    const exercise = readJson<ExerciseRecord>(exercisePath);
    const updatedExercise: ExerciseRecord = {
      ...exercise,
      version: exercise.version + 1,
      stages: exercise.stages.map((stage) => ({
        ...stage,
        skillId: fixture.publishedSkillC.id,
      })),
    };
    writeJson(exercisePath, updatedExercise);
    updateCatalogEntry(fixture.contentDirectory, updatedExercise);
  }
}

function retireSkillAndReplacePractices(contentDirectory: string): void {
  const skillPath = path.join(contentDirectory, "skills", "3e-maths.json");
  const skills = readJson<
    Array<Record<string, unknown> & { id: string; version: number; status: string }>
  >(skillPath);
  const existingSkill = skills.find((skill) => skill.id === "thales-recognise");
  if (!existingSkill) throw new Error("Fixture skill is missing.");
  const retiredSkill = {
    ...existingSkill,
    status: "retired",
    version: 2,
    replacedBy: "thales-recognise-revised",
  };
  const replacementSkill = {
    ...existingSkill,
    id: "thales-recognise-revised",
    title: "Reconnaître une configuration de Thalès (variante)",
  };
  writeJson(skillPath, [retiredSkill, replacementSkill]);

  const exercisesDirectory = path.join(contentDirectory, "exercises", "3e-maths");
  for (const name of [
    "thales-missing-alignment-1.json",
    "thales-missing-length-1.json",
    "thales-non-parallel-1.json",
  ]) {
    const exercisePath = path.join(exercisesDirectory, name);
    const exercise = readJson<{
      id: string;
      version: number;
      stages: Array<Record<string, unknown>>;
    }>(exercisePath);
    const revisedExercise = {
      ...exercise,
      version: exercise.version + 1,
      stages: exercise.stages.map((stage) => ({
        ...stage,
        skillId: replacementSkill.id,
      })),
    };
    writeJson(exercisePath, revisedExercise);
  }
}

function retireExercise(contentDirectory: string): void {
  const exercisePath = path.join(
    contentDirectory,
    "exercises/3e-maths/thales-missing-length-1.json",
  );
  const exercise = readJson<Record<string, unknown> & { version: number }>(exercisePath);
  const retiredExercise = {
    ...exercise,
    status: "retired",
    version: exercise.version + 1,
  };
  writeJson(exercisePath, retiredExercise);
}

function validateDirectoryAfterEveryCommit(
  repository: string,
  contentDirectory: string,
  expectedFailure: RegExp,
): void {
  const result = runCli(contentDirectory, {
    cwd: repository,
    env: temporaryGitEnvironment(repository),
  });
  expect(result.status).toBe(1);
  expect(`${result.stdout}\n${result.stderr}`).toMatch(expectedFailure);
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe("content validation CLI", () => {
  it("exposes the specified content:pack authoring command", () => {
    const packageJson = JSON.parse(
      readFileSync(path.join(repositoryRoot, "package.json"), "utf8"),
    ) as { scripts?: Record<string, string> };

    expect(packageJson.scripts).toHaveProperty("content:pack");
  });

  it("validates the committed illustrative fixture through Node", () => {
    const result = runCli(fixturePath);
    const revisedExercise = readJson<{ version: number }>(
      path.join(fixturePath, "exercises/3e-maths/thales-missing-length-1.json"),
    );

    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/Content validation passed/);
    expect(result.stderr).toBe("");
    expect(revisedExercise.version).toBe(2);
  });

  it("rejects parallelMarks in a content file with an actionable CLI error", () => {
    const directory = mkdtempSync(path.join(os.tmpdir(), "mathbff-content-cli-"));
    temporaryDirectories.push(directory);
    const contentDirectory = path.join(directory, "content");
    cpSync(fixturePath, contentDirectory, { recursive: true });

    try {
      const exercisePath = path.join(
        contentDirectory,
        "exercises/3e-maths/thales-figure-all-kinds-draft.json",
      );
      const exercise = readJson<Record<string, unknown>>(exercisePath);
      const figure = exercise.figure as { elements: Array<Record<string, unknown>> };
      figure.elements.push({
        id: "obsolete-parallel",
        kind: "parallelMarks",
        segments: ["DE", "BC"],
      });
      writeJson(exercisePath, exercise);

      const result = runCli(contentDirectory);

      expect(result.status).toBe(1);
      expect(result.stderr).toMatch(
        /thales-figure-all-kinds-draft.*figure\.elements\.obsolete-parallel\.kind/i,
      );
      expect(result.stderr).toMatch(/parallelMarks.*no longer exists/i);
      expect(result.stderr).toMatch(/delete this element/i);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it.each([
    ["a point label", (exercise: Record<string, unknown>) => {
      const figure = exercise.figure as { elements: Array<Record<string, unknown>> };
      const point = figure.elements.find((element) => element.id === "A");
      if (!point) throw new Error("The figure fixture must contain point A.");
      point.label = "$\\alpha$";
    }],
    ["a text element", (exercise: Record<string, unknown>) => {
      const figure = exercise.figure as { elements: Array<Record<string, unknown>> };
      const text = figure.elements.find((element) => element.kind === "text");
      if (!text) throw new Error("The figure fixture must contain a text element.");
      text.text = "$x^2$";
    }],
  ])("rejects LaTeX in %s with an actionable CLI error", (_field, mutate) => {
    const directory = mkdtempSync(path.join(os.tmpdir(), "mathbff-content-cli-"));
    const contentDirectory = path.join(directory, "content");
    cpSync(fixturePath, contentDirectory, { recursive: true });

    try {
      const exercisePath = path.join(
        contentDirectory,
        "exercises/3e-maths/thales-figure-all-kinds-draft.json",
      );
      const exercise = JSON.parse(readFileSync(exercisePath, "utf8")) as Record<string, unknown>;
      mutate(exercise);
      writeJson(exercisePath, exercise);

      const result = runCli(contentDirectory);

      expect(result.status).toBe(1);
      expect(result.stderr).toMatch(/plain text|LaTeX/i);
      expect(result.stderr).toMatch(/figure\.elements\./i);
      expect(result.stderr).toMatch(/Fix:/i);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it("reports a null optional figure at the figure field, not a nonexistent child field", () => {
    const directory = mkdtempSync(path.join(os.tmpdir(), "mathbff-content-cli-"));
    const contentDirectory = path.join(directory, "content");
    cpSync(fixturePath, contentDirectory, { recursive: true });

    try {
      const exercisePath = path.join(
        contentDirectory,
        "exercises/3e-maths/thales-figure-all-kinds-draft.json",
      );
      const exercise = JSON.parse(readFileSync(exercisePath, "utf8")) as Record<string, unknown>;
      exercise.figure = null;
      writeJson(exercisePath, exercise);

      const result = runCli(contentDirectory);

      expect(result.status).toBe(1);
      expect(result.stderr).toMatch(/field "figure":/i);
      expect(result.stderr).not.toMatch(/field "figure\.Content"/i);
      expect(result.stderr).toMatch(/received null/i);
      expect(result.stderr).toMatch(/Fix:/i);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it("reports a self-reference with a fix that does not ask to move the element before itself", () => {
    const directory = mkdtempSync(path.join(os.tmpdir(), "mathbff-content-cli-"));
    const contentDirectory = path.join(directory, "content");
    cpSync(fixturePath, contentDirectory, { recursive: true });

    try {
      const exercisePath = path.join(
        contentDirectory,
        "exercises/3e-maths/thales-figure-all-kinds-draft.json",
      );
      const exercise = JSON.parse(readFileSync(exercisePath, "utf8")) as {
        figure: { elements: Array<Record<string, unknown>> };
      };
      exercise.figure.elements.push({
        id: "self",
        kind: "pointOn",
        on: "self",
        ratio: 0.5,
      });
      writeJson(exercisePath, exercise);

      const result = runCli(contentDirectory);

      expect(result.status).toBe(1);
      expect(result.stderr).toMatch(/figure\.elements\.self\.on/i);
      expect(result.stderr).not.toMatch(/declared later|move "self" before "self"/i);
      expect(result.stderr).toMatch(/Fix:.*earlier.*segment.*line/i);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it("exits non-zero with a clear message for a missing directory", () => {
    const missingDirectory = path.join(os.tmpdir(), "mathbff-content-cli-missing");
    const result = spawnSync(process.execPath, [cliPath, missingDirectory], {
      cwd: repositoryRoot,
      encoding: "utf8",
    });

    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/does not exist.*create it or pass the path/i);
  });

  it("exits non-zero with an actionable error for a broken skill reference", () => {
    const fixture = path.join(repositoryRoot, "packages/content/fixtures/thales");
    const directory = mkdtempSync(path.join(os.tmpdir(), "mathbff-content-cli-"));
    const contentDirectory = path.join(directory, "content");
    cpSync(fixture, contentDirectory, { recursive: true });

    try {
      const sourcePath = path.join(
        contentDirectory,
        "exercises/3e-maths/thales-missing-length-1.json",
      );
      const exercise = JSON.parse(readFileSync(sourcePath, "utf8")) as {
        id: string;
        status: string;
        stages: Array<{ skillId: string }>;
      };
      exercise.id = "draft-broken-reference";
      exercise.status = "draft";
      exercise.stages[0]!.skillId = "missing-skill";
      writeFileSync(
        path.join(contentDirectory, "exercises/3e-maths/draft-broken-reference.json"),
        `${JSON.stringify(exercise, null, 2)}\n`,
      );

      const result = spawnSync(process.execPath, [cliPath, contentDirectory], {
        cwd: repositoryRoot,
        encoding: "utf8",
      });

      expect(result.status).toBe(1);
      expect(result.stderr).toMatch(/exercises\/3e-maths\/draft-broken-reference\.json/i);
      expect(result.stderr).toMatch(/draft-broken-reference.*skillId.*missing-skill/i);
      expect(result.stderr).toMatch(/add the referenced skill|correct skillId/i);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it("exits non-zero with an actionable error for changed published content at the same version", () => {
    const fixture = path.join(repositoryRoot, "packages/content/fixtures/thales");
    const directory = mkdtempSync(path.join(os.tmpdir(), "mathbff-content-cli-"));
    const contentDirectory = path.join(directory, "content");
    cpSync(fixture, contentDirectory, { recursive: true });

    try {
      const sourcePath = path.join(
        contentDirectory,
        "exercises/3e-maths/thales-missing-length-1.json",
      );
      const exercise = JSON.parse(readFileSync(sourcePath, "utf8")) as {
        statement: { title: string };
        id: string;
        version: number;
      };
      const catalogPath = path.join(contentDirectory, "catalog.json");
      const catalog = JSON.parse(readFileSync(catalogPath, "utf8")) as {
        entries: Array<Record<string, unknown>>;
      };
      const entry = catalog.entries.find((item) => item.id === exercise.id)!;
      entry.version = exercise.version;
      entry.contentHash = contentHash(exercise);
      writeJson(catalogPath, catalog);
      exercise.statement.title = "Titre modifié";
      writeFileSync(sourcePath, `${JSON.stringify(exercise, null, 2)}\n`);

      const result = spawnSync(process.execPath, [cliPath, contentDirectory], {
        cwd: repositoryRoot,
        encoding: "utf8",
      });

      expect(result.status).toBe(1);
      expect(result.stderr).toMatch(
        /exercises\/3e-maths\/thales-missing-length-1\.json.*version.*increase/i,
      );
      expect(result.stderr).toMatch(/increase version to 3|bump.*version/i);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it("accepts French segment notation followed by a parenthesized note", () => {
    const directory = mkdtempSync(path.join(os.tmpdir(), "mathbff-content-cli-"));
    const contentDirectory = path.join(directory, "content");
    cpSync(fixturePath, contentDirectory, { recursive: true });

    try {
      const sourcePath = path.join(
        contentDirectory,
        "exercises/3e-maths/thales-missing-length-1.json",
      );
      const exercise = JSON.parse(readFileSync(sourcePath, "utf8")) as {
        id: string;
        status: string;
        statement: { text: string };
      };
      exercise.id = "thales-note-notation";
      exercise.status = "draft";
      exercise.statement.text = "Le segment [AB] (voir figure) est donné.";
      writeFileSync(
        path.join(contentDirectory, "exercises/3e-maths/thales-note-notation.json"),
        `${JSON.stringify(exercise, null, 2)}\n`,
      );

      const result = runCli(contentDirectory);

      expect(result.status).toBe(0);
      expect(result.stderr).toMatch(/Notice: Git deletion history was not checked/i);
      expect(result.stdout).toMatch(/Content validation passed/);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it.each(["uncommitted", "committed"])(
    "rejects deletion of a published item with its catalog entry removed (%s)",
    (deletionState) => {
      const { repository, contentDirectory } = makeGitFixture();
      const env = temporaryGitEnvironment(repository);
      const exercisePath = path.join(
        contentDirectory,
        "exercises/3e-maths/thales-missing-length-1.json",
      );
      rmSync(exercisePath);
      removeCatalogEntry(contentDirectory, "thales-missing-length-1");
      if (deletionState === "committed") {
        commitFixture(repository, env, "Incorrectly delete published content");
      }

      validateDirectoryAfterEveryCommit(
        repository,
        contentDirectory,
        /thales-missing-length-1.*committed catalog ID.*missing|thales-missing-length-1.*committed catalog ID is missing from working content/i,
      );
    },
  );

  it("ignores legacy parallelMarks in committed history through the CLI and still protects deletion", () => {
    const { repository, contentDirectory } = makeGitFixture();
    const env = temporaryGitEnvironment(repository);
    const exercisePath = path.join(
      contentDirectory,
      "exercises/3e-maths/thales-missing-length-1.json",
    );
    const exercise = readJson<
      Record<string, unknown> & { id: string; version: number; status: string }
    >(exercisePath);
    const figure = exercise.figure as { elements: Array<Record<string, unknown>> } | undefined;
    if (!figure) throw new Error("The published exercise fixture must contain a figure.");

    const legacyExercise = {
      ...exercise,
      version: exercise.version + 1,
      figure: {
        ...figure,
        elements: [
          ...figure.elements,
          { id: "old-parallel", kind: "parallelMarks", segments: ["DE", "BC"] },
        ],
      },
    };
    writeJson(exercisePath, legacyExercise);
    updateCatalogEntry(contentDirectory, legacyExercise);
    commitFixture(repository, env, "Commit content with the legacy parallelMarks kind");

    const currentExercise = {
      ...legacyExercise,
      version: legacyExercise.version + 1,
      figure: {
        ...legacyExercise.figure,
        elements: legacyExercise.figure.elements.filter(
          (element) => element.id !== "old-parallel",
        ),
      },
    };
    writeJson(exercisePath, currentExercise);
    updateCatalogEntry(contentDirectory, currentExercise);

    const validResult = runCli(contentDirectory, { cwd: repository, env });

    expect(validResult.status).toBe(0);
    expect(validResult.stdout).toMatch(/Content validation passed/);
    expect(validResult.stderr).toBe("");

    rmSync(exercisePath);
    removeCatalogEntry(contentDirectory, currentExercise.id);
    const deletedResult = runCli(contentDirectory, { cwd: repository, env });
    const deletedOutput = `${deletedResult.stdout}\n${deletedResult.stderr}`;

    expect(deletedResult.status).toBe(1);
    expect(deletedOutput).toMatch(
      /thales-missing-length-1.*committed catalog ID.*missing from working content/i,
    );
    expect(deletedOutput).not.toMatch(/cannot be read using the current format/i);
  });

  it("accepts a pending exercise retirement without changing the catalog", () => {
    const { repository, contentDirectory } = makeGitFixture();
    const catalogPath = path.join(contentDirectory, "catalog.json");
    const originalCatalog = readFileSync(catalogPath, "utf8");
    retireExercise(contentDirectory);

    const result = runCli(contentDirectory, {
      cwd: repository,
      env: temporaryGitEnvironment(repository),
    });

    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/Content validation passed/);
    expect(result.stderr).toBe("");
    expect(readFileSync(catalogPath, "utf8")).toBe(originalCatalog);
  });

  it("accepts a pending skill retirement with replacedBy without changing the catalog", () => {
    const { repository, contentDirectory } = makeGitFixture();
    const catalogPath = path.join(contentDirectory, "catalog.json");
    const originalCatalog = readFileSync(catalogPath, "utf8");
    retireSkillAndReplacePractices(contentDirectory);

    const result = runCli(contentDirectory, {
      cwd: repository,
      env: temporaryGitEnvironment(repository),
    });

    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/Content validation passed/);
    expect(result.stderr).toBe("");
    expect(readFileSync(catalogPath, "utf8")).toBe(originalCatalog);
    expect(
      existsSync(
        path.join(contentDirectory, "skills", "3e-maths.json"),
      ),
    ).toBe(true);
  });

  it("retargets a retired skill past a newly retired replacement without editing its catalog entry", () => {
    const fixture = makeReplacementFixture();
    retireSkillBInFavorOfC(fixture);
    const catalogPath = path.join(fixture.contentDirectory, "catalog.json");
    const catalogAfterRetiringB = readFileSync(catalogPath, "utf8");

    const stillChained = runCli(fixture.contentDirectory, {
    cwd: fixture.repository,
    env: fixture.env,
    });
    expect(stillChained.status).toBe(1);
    expect(`${stillChained.stdout}\n${stillChained.stderr}`).toMatch(
    /retired-skill-a.*replacement "retired-skill-b".*itself retired/i,
    );

    const updatedSkillA: SkillRecord = {
    ...fixture.retiredSkillA,
    version: fixture.retiredSkillA.version + 1,
    replacedBy: fixture.publishedSkillC.id,
    };
    writeJson(
    fixture.skillPath,
    readJson<SkillRecord[]>(fixture.skillPath).map((skill) =>
      skill.id === updatedSkillA.id ? updatedSkillA : skill,
    ),
    );
    expect(readFileSync(catalogPath, "utf8")).toBe(catalogAfterRetiringB);

    const result = runCli(fixture.contentDirectory, {
    cwd: fixture.repository,
    env: fixture.env,
    });

    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/Content validation passed/);
    expect(result.stderr).toBe("");
    expect(readFileSync(catalogPath, "utf8")).toBe(catalogAfterRetiringB);
  });

  it("rejects a changed retired-skill replacement at the catalog version through the CLI", () => {
    const fixture = makeReplacementFixture();
    const changedSkillA: SkillRecord = {
    ...fixture.retiredSkillA,
    replacedBy: fixture.publishedSkillC.id,
    };
    writeJson(
    fixture.skillPath,
    fixture.skills.map((skill) =>
      skill.id === changedSkillA.id ? changedSkillA : skill,
    ),
    );

    const result = runCli(fixture.contentDirectory, {
    cwd: fixture.repository,
    env: fixture.env,
    });

    expect(result.status).toBe(1);
    expect(`${result.stdout}\n${result.stderr}`).toMatch(
    /retired-skill-a.*field "version".*increase/i,
    );
  });

  it("rejects a retired-skill version decrease through the CLI", () => {
    const fixture = makeReplacementFixture();
    const catalogVersionSkillA: SkillRecord = {
    ...fixture.retiredSkillA,
    version: fixture.retiredSkillA.version + 1,
    };
    writeJson(
    fixture.skillPath,
    fixture.skills.map((skill) =>
      skill.id === catalogVersionSkillA.id ? catalogVersionSkillA : skill,
    ),
    );
    updateCatalogEntry(fixture.contentDirectory, catalogVersionSkillA);
    commitFixture(fixture.repository, fixture.env, "Increase retired skill A version");

    writeJson(
    fixture.skillPath,
    fixture.skills.map((skill) =>
      skill.id === fixture.retiredSkillA.id ? fixture.retiredSkillA : skill,
    ),
    );
    const result = runCli(fixture.contentDirectory, {
    cwd: fixture.repository,
    env: fixture.env,
    });

    expect(result.status).toBe(1);
    expect(`${result.stdout}\n${result.stderr}`).toMatch(
    /retired-skill-a.*version cannot decrease below catalog version 2/i,
    );
  });

  it("rejects a pending exercise retirement without increasing its version", () => {
    const { repository, contentDirectory } = makeGitFixture();
    const exercisePath = path.join(
      contentDirectory,
      "exercises/3e-maths/thales-missing-length-1.json",
    );
    const exercise = readJson<Record<string, unknown>>(exercisePath);
    const catalogPath = path.join(contentDirectory, "catalog.json");
    const catalog = readJson<{ entries: Array<Record<string, unknown>> }>(catalogPath);
    const entry = catalog.entries.find((item) => item.id === exercise.id)!;
    entry.version = exercise.version;
    entry.contentHash = contentHash(exercise);
    writeJson(catalogPath, catalog);
    commitFixture(
      repository,
      temporaryGitEnvironment(repository),
      "Synchronize the fixture catalog version",
    );
    writeJson(exercisePath, { ...exercise, status: "retired" });

    const result = runCli(contentDirectory, {
      cwd: repository,
      env: temporaryGitEnvironment(repository),
    });

    expect(result.status).toBe(1);
    expect(`${result.stdout}\n${result.stderr}`).toMatch(
      /thales-missing-length-1.*version.*increase/i,
    );
    expect(`${result.stdout}\n${result.stderr}`).not.toMatch(
      /catalog item is still published but its working file is retired/i,
    );
  });

  it("reports malformed exercise JSON without advising to restore or retire the item", () => {
    const { repository, contentDirectory } = makeGitFixture();
    const exercisePath = path.join(
      contentDirectory,
      "exercises/3e-maths/thales-missing-length-1.json",
    );
    writeFileSync(exercisePath, '{ "id": "thales-missing-length-1", ');

    const result = runCli(contentDirectory, {
      cwd: repository,
      env: temporaryGitEnvironment(repository),
    });
    const output = `${result.stdout}\n${result.stderr}`;

    expect(result.status).toBe(1);
    expect(output).toMatch(
      /exercises\/3e-maths\/thales-missing-length-1\.json.*field "JSON".*cannot parse JSON/i,
    );
    expect(output).not.toMatch(/restore it as published with a higher version or retire it/i);
  });

  it("checks committed history when the content directory is the Git root", () => {
    const { repository, contentDirectory } = makeRootGitFixture();
    const exercisePath = path.join(
      contentDirectory,
      "exercises/3e-maths/thales-missing-length-1.json",
    );
    rmSync(exercisePath);
    removeCatalogEntry(contentDirectory, "thales-missing-length-1");

    const result = runCli(contentDirectory, {
      cwd: repository,
      env: temporaryGitEnvironment(repository),
    });

    expect(result.status).toBe(1);
    expect(`${result.stdout}\n${result.stderr}`).toMatch(
      /thales-missing-length-1.*committed catalog ID.*missing from working content/i,
    );
  });

  it("follows catalog history after the content directory is renamed to a path with spaces", () => {
    const { repository, contentDirectory: originalDirectory } = makeGitFixture();
    const renamedDirectory = path.join(repository, "content folder renamed with spaces");
    const env = temporaryGitEnvironment(repository);
    const rename = spawnSync(
      "git",
      ["mv", "content", "content folder renamed with spaces"],
      { cwd: repository, env, encoding: "utf8" },
    );
    expect(rename.status).toBe(0);
    commitFixture(repository, env, "Rename the content directory");

    const exercisePath = path.join(
      renamedDirectory,
      "exercises/3e-maths/thales-missing-length-1.json",
    );
    rmSync(exercisePath);
    removeCatalogEntry(renamedDirectory, "thales-missing-length-1");
    commitFixture(repository, env, "Incorrectly delete a previously published item");

    validateDirectoryAfterEveryCommit(
      repository,
      renamedDirectory,
      /thales-missing-length-1.*committed catalog ID.*missing|thales-missing-length-1.*committed catalog ID is missing from working content/i,
    );
    expect(originalDirectory).not.toBe(renamedDirectory);
  });

  it("accepts the fixture path containing spaces outside Git and prints the history notice", () => {
    const directory = mkdtempSync(path.join(os.tmpdir(), "mathbff-content-cli-"));
    temporaryDirectories.push(directory);
    const contentDirectory = path.join(directory, "content folder with spaces");
    mkdirSync(contentDirectory);
    cpSync(fixturePath, contentDirectory, { recursive: true });

    const result = runCli(contentDirectory);

    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/Content validation passed/);
    expect(result.stderr).toMatch(/Notice: Git deletion history was not checked/i);
  });

  it("maps root and fixture JSON files to the generated schemas in VS Code", () => {
    const settings = readJson<{
      "json.schemas": Array<{ fileMatch: string[]; url: string }>;
    }>(path.join(repositoryRoot, ".vscode/settings.json"));
    const expectedMappings = [
      {
        patterns: ["/content/courses.json", "/packages/content/fixtures/*/courses.json"],
        schema: "courses.schema.json",
      },
      {
        patterns: [
          "/content/skills/*.json",
          "/packages/content/fixtures/*/skills/*.json",
        ],
        schema: "skills.schema.json",
      },
      {
        patterns: [
          "/content/exercises/*/*.json",
          "/packages/content/fixtures/*/exercises/*/*.json",
        ],
        schema: "guided-slots-exercise.schema.json",
      },
      {
        patterns: ["/content/catalog.json", "/packages/content/fixtures/*/catalog.json"],
        schema: "content-catalog.schema.json",
      },
    ];

    for (const expected of expectedMappings) {
      const mapping = settings["json.schemas"].find((candidate) =>
        candidate.fileMatch.includes(expected.patterns[0]!),
      );
      expect(mapping?.fileMatch).toEqual(expect.arrayContaining(expected.patterns));
      expect(mapping?.url).toBe(`./packages/content/json-schema/${expected.schema}`);
      expect(
        existsSync(path.join(repositoryRoot, "packages/content/json-schema", expected.schema)),
      ).toBe(true);
    }
  });
});
