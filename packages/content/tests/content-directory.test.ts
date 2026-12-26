// @vitest-environment node

import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import {
  cpSync,
  lstatSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { validateContentDirectory } from "../src/directory-validator.js";

const temporaryDirectories: string[] = [];
const exampleNames = [
  "thales.exercise.json",
  "thales-non-parallel.exercise.json",
  "thales-missing-alignment.exercise.json",
];
const course = {
  schemaVersion: 1,
  id: "3e-maths",
  version: 1,
  status: "published",
  title: "Mathématiques 3e",
  topics: [{ id: "thales", title: "Théorème de Thalès" }],
};
const skill = {
  schemaVersion: 1,
  id: "thales-recognise",
  version: 1,
  status: "published",
  courseIds: ["3e-maths"],
  topicIds: ["thales"],
  title: "Reconnaître une configuration de Thalès",
  prerequisites: [],
};

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value !== null && typeof value === "object") {
    return `{${Object.entries(value)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, child]) => `${JSON.stringify(key)}:${canonical(child)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

function contentHash(value: unknown): string {
  return createHash("sha256").update(canonical(value)).digest("hex");
}

function makeContentDirectory(directory?: string) {
  const root = directory ?? mkdtempSync(path.join(os.tmpdir(), "mathbff-content-"));
  if (directory) {
    mkdirSync(root, { recursive: true });
  } else {
    temporaryDirectories.push(root);
  }
  const exercises: Array<Record<string, unknown>> = exampleNames.map((name) => {
    const exercise = JSON.parse(
      readFileSync(path.join(process.cwd(), "docs/spec/examples", name), "utf8"),
    ) as Record<string, unknown>;
    return { ...exercise, status: "published" } as Record<string, unknown>;
  });
  const entities = [course, skill, ...exercises];
  const catalog = {
    schemaVersion: 1,
    entries: entities.map((entity) => ({
      id: entity.id,
      version: entity.version,
      status: "published",
      contentHash: contentHash(entity),
    })),
    packs: [],
  };

  mkdirSync(path.join(root, "skills"), { recursive: true });
  mkdirSync(path.join(root, "exercises", "3e-maths"), { recursive: true });
  writeFileSync(path.join(root, "catalog.json"), `${JSON.stringify(catalog, null, 2)}\n`);
  writeFileSync(path.join(root, "courses.json"), `${JSON.stringify([course], null, 2)}\n`);
  writeFileSync(
    path.join(root, "skills", "3e-maths.json"),
    `${JSON.stringify([skill], null, 2)}\n`,
  );
  exercises.forEach((exercise) => {
    writeFileSync(
      path.join(root, "exercises", "3e-maths", `${exercise.id}.json`),
      `${JSON.stringify(exercise, null, 2)}\n`,
    );
  });
  return { root, exercises };
}

function initializeGitRepository(repository: string): void {
  execFileSync("git", ["init", "--quiet"], { cwd: repository });
  execFileSync("git", ["config", "user.name", "Content Validator Tests"], {
    cwd: repository,
  });
  execFileSync("git", ["config", "user.email", "content-validator@example.invalid"], {
    cwd: repository,
  });
}

function commitRepository(repository: string, message: string): void {
  execFileSync("git", ["add", "--", "."], { cwd: repository });
  execFileSync("git", ["commit", "--quiet", "-m", message], { cwd: repository });
}

function currentBranch(repository: string): string {
  return execFileSync("git", ["branch", "--show-current"], {
    cwd: repository,
    encoding: "utf8",
  }).trim();
}

function validateFromOutsideRepository(contentDirectory: string) {
  const previousDirectory = process.cwd();
  process.chdir(os.tmpdir());
  try {
    return validateContentDirectory(contentDirectory);
  } finally {
    process.chdir(previousDirectory);
  }
}

function updateCatalog(root: string, entityId: string, updatedEntity: Record<string, unknown>) {
  const catalogPath = path.join(root, "catalog.json");
  const catalog = JSON.parse(readFileSync(catalogPath, "utf8")) as {
    entries: Array<Record<string, unknown>>;
  };
  const entry = catalog.entries.find((item) => item.id === entityId);
  if (!entry) throw new Error(`Missing catalog entry ${entityId}`);
  entry.version = updatedEntity.version;
  if (updatedEntity.status === "retired" || updatedEntity.status === "published") {
    entry.status = updatedEntity.status;
  }
  entry.contentHash = contentHash(updatedEntity);
  writeFileSync(catalogPath, `${JSON.stringify(catalog, null, 2)}\n`);
}

function addRetiredSkill(root: string, id: string, replacedBy: string) {
  const skillPath = path.join(root, "skills", "3e-maths.json");
  const skills = JSON.parse(readFileSync(skillPath, "utf8")) as Array<Record<string, unknown>>;
  const retiredSkill = {
    ...skill,
    id,
    status: "retired",
    version: 2,
    replacedBy,
  };
  skills.push(retiredSkill);
  writeFileSync(skillPath, JSON.stringify(skills));
  return retiredSkill;
}

function makeRetiredReplacementChain(root: string) {
  const skillPath = path.join(root, "skills", "3e-maths.json");
  const skills = JSON.parse(readFileSync(skillPath, "utf8")) as Array<Record<string, unknown>>;
  const retiredA = {
    ...skill,
    id: "retired-a",
    status: "retired",
    version: 2,
    replacedBy: "retired-b",
  };
  const retiredB = {
    ...skill,
    id: "retired-b",
    status: "retired",
    version: 2,
    replacedBy: "thales-recognise",
  };
  skills.push(retiredA, retiredB);
  writeFileSync(skillPath, JSON.stringify(skills));

  const catalogPath = path.join(root, "catalog.json");
  const catalog = JSON.parse(readFileSync(catalogPath, "utf8")) as {
    entries: Array<Record<string, unknown>>;
  };
  catalog.entries.push(
    {
      id: "retired-a",
      version: retiredA.version,
      status: "retired",
      contentHash: contentHash(retiredA),
      replacedBy: retiredA.replacedBy,
    },
    {
      id: "retired-b",
      version: retiredB.version,
      status: "retired",
      contentHash: contentHash(retiredB),
      replacedBy: retiredB.replacedBy,
    },
  );
  writeFileSync(catalogPath, JSON.stringify(catalog));
  return { skillPath, skills, retiredA };
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

it("does not report an invalid published exercise as missing from the catalog", () => {
  const { root, exercises } = makeContentDirectory();
  const brokenExercise: Record<string, unknown> = {
    ...exercises[0]!,
    statement: {
      ...(exercises[0]!.statement as Record<string, unknown>),
      text: "Énoncé avec $\\unknowncommand{x}$.",
    },
  };
  writeFileSync(
    path.join(root, "exercises", "3e-maths", `${String(brokenExercise.id)}.json`),
    JSON.stringify(brokenExercise),
  );

  const errors = validateContentDirectory(root).errors.join("\n");

  expect(errors).toMatch(/thales-missing-length-1.*KaTeX cannot render/i);
  expect(errors).not.toMatch(/catalog\.json.*thales-missing-length-1.*published catalog item is missing/i);
});

it("rejects a content file using parallelMarks with an instruction to delete the element", () => {
  const { root, exercises } = makeContentDirectory();
  const exercise = structuredClone(exercises[0]!) as Record<string, unknown>;
  const figure = exercise.figure as {
    elements: Array<Record<string, unknown>>;
  };
  figure.elements.push({
    id: "obsolete-parallel",
    kind: "parallelMarks",
    segments: ["DE", "BC"],
  });
  writeFileSync(
    path.join(root, "exercises", "3e-maths", `${String(exercise.id)}.json`),
    JSON.stringify(exercise),
  );

  const result = validateContentDirectory(root);
  const errors = result.errors.join("\n");

  expect(result.valid).toBe(false);
  expect(errors).toMatch(/parallelMarks.*no longer exists/i);
  expect(errors).toMatch(/delete this element/i);
});

it("does not report exercises as referencing an invalid skill as unknown", () => {
  const { root } = makeContentDirectory();
  writeFileSync(
    path.join(root, "skills", "3e-maths.json"),
    JSON.stringify([{ ...skill, title: undefined }]),
  );

  const errors = validateContentDirectory(root).errors.join("\n");

  expect(errors).toMatch(/skills\/3e-maths\.json.*thales-recognise.*title/i);
  expect(errors).toMatch(/title.*provide a non-empty string/i);
  expect(errors).not.toMatch(/unknown skill "thales-recognise"/i);
  expect(errors).not.toMatch(/catalog\.json.*thales-recognise.*published catalog item is missing/i);
});

it("reports figure schema failures by exercise, element ID and field with a useful fix", () => {
  const { root, exercises } = makeContentDirectory();
  const exercise = exercises[0]!;
  const figure = exercise.figure as {
    elements: Array<Record<string, unknown>>;
  } & Record<string, unknown>;
  const invalidExercise = {
    ...exercise,
    figure: {
      ...figure,
      elements: [
        ...figure.elements,
        { id: "bad-radius", kind: "circle", center: "A", radius: 0 },
      ],
    },
  };
  writeFileSync(
    path.join(root, "exercises", "3e-maths", `${String(exercise.id)}.json`),
    JSON.stringify(invalidExercise),
  );

  const validation = validateContentDirectory(root);

  expect(validation.diagnostics).toContainEqual(expect.objectContaining({
    entityId: "thales-missing-length-1",
    field: "figure.elements.bad-radius.radius",
    message: expect.stringMatching(/thales-missing-length-1.*bad-radius.*radius/i),
    fix: expect.stringMatching(/positive value greater than zero/i),
  }));
});

it("does not report references to an invalid course as missing", () => {
  const { root } = makeContentDirectory();
  writeFileSync(
    path.join(root, "courses.json"),
    JSON.stringify([{ ...course, title: "" }]),
  );

  const errors = validateContentDirectory(root).errors.join("\n");

  expect(errors).toMatch(/courses\.json.*3e-maths.*title/i);
  expect(errors).not.toMatch(/no course matches this skill-file name/i);
  expect(errors).not.toMatch(/catalog\.json.*3e-maths.*published catalog item is missing/i);
});

it("keeps structured diagnostics one-to-one when a shared-skill issue repeats across course packs", () => {
  const { root } = makeContentDirectory();
  const secondCourse = {
    ...course,
    id: "1re-maths",
    topics: [{ id: "thales-advanced", title: "Thalès approfondi" }],
  };
  const sharedSkill = {
    ...skill,
    version: 2,
    courseIds: ["3e-maths", "1re-maths", "1re-maths"],
    topicIds: ["thales", "thales-advanced"],
  };
  writeFileSync(
    path.join(root, "courses.json"),
    JSON.stringify([course, secondCourse]),
  );
  writeFileSync(
    path.join(root, "skills", "3e-maths.json"),
    JSON.stringify([sharedSkill]),
  );
  writeFileSync(path.join(root, "skills", "1re-maths.json"), JSON.stringify([]));
  updateCatalog(root, sharedSkill.id, sharedSkill);

  const result = validateContentDirectory(root);

  expect(result.errors).toHaveLength(result.diagnostics.length);
  expect(
    result.diagnostics.filter((diagnostic) =>
      diagnostic.message.includes('has duplicate course ID "1re-maths"'),
    ),
  ).toHaveLength(1);
});

it("reports the accept field and card-specific fix for an exercise ID containing version", () => {
  const { root, exercises } = makeContentDirectory();
  const malformed: Record<string, unknown> = {
    ...exercises[0]!,
    id: "unit-conversion-1",
    stages: (exercises[0]!.stages as Array<Record<string, unknown>>).map((stage) => ({
      ...stage,
      slots: (stage.slots as Array<Record<string, unknown>>).map((slot) => ({
        ...slot,
        accept: ["missing-card"],
        fixed: undefined,
      })),
    })),
  };
  writeFileSync(
    path.join(root, "exercises", "3e-maths", "unit-conversion-1.json"),
    JSON.stringify(malformed),
  );

  const errors = validateContentDirectory(root).errors.join("\n");

  expect(errors).toMatch(
    /unit-conversion-1.*field "stages\.[^"]+\.slots\.[^"]+\.accept".*does not reference a card.*add that ID to cards/i,
  );
  expect(errors).not.toMatch(/unit-conversion-1.*field "version".*increase/i);
});

it("does not infer a stage field from an exercise ID containing topic", () => {
  const { root, exercises } = makeContentDirectory();
  const malformed: Record<string, unknown> = {
    ...exercises[0]!,
    id: "topic-practice-1",
    stages: (exercises[0]!.stages as Array<Record<string, unknown>>).map((stage) => ({
      ...stage,
      skillId: "missing-skill",
    })),
  };
  writeFileSync(
    path.join(root, "exercises", "3e-maths", "topic-practice-1.json"),
    JSON.stringify(malformed),
  );

  const errors = validateContentDirectory(root).errors.join("\n");

  expect(errors).toMatch(/topic-practice-1.*field "stages\.[^"]+\.skillId".*unknown skill/i);
  expect(errors).not.toMatch(/topic-practice-1.*field "topicIds"/i);
});

it("labels a published skill variant-count error as practice items even when its ID contains given", () => {
  const { root, exercises } = makeContentDirectory();
  const renamedSkill = { ...skill, id: "points-given" };
  writeFileSync(
    path.join(root, "skills", "3e-maths.json"),
    JSON.stringify([renamedSkill]),
  );
  for (const exercise of exercises) {
    const draft = {
      ...exercise,
      status: "draft",
      stages: (exercise.stages as Array<Record<string, unknown>>).map((stage) => ({
        ...stage,
        skillId: renamedSkill.id,
      })),
    };
    writeFileSync(
      path.join(root, "exercises", "3e-maths", `${String(exercise.id)}.json`),
      JSON.stringify(draft),
    );
  }

  const errors = validateContentDirectory(root).errors.join("\n");

  expect(errors).toMatch(/points-given.*field "practiceItems".*needs at least two published practice items/i);
});

describe("whole-content directory validation", () => {
  it("names the file, item and field for a broken skill reference and explains the fix", () => {
    const { root, exercises } = makeContentDirectory();
    const broken: Record<string, unknown> = {
      ...exercises[0]!,
      stages: exercises[0]!.stages,
    };
    const stages = [...(broken.stages as Array<Record<string, unknown>>)];
    stages[0] = { ...stages[0]!, skillId: "missing-skill" };
    broken.stages = stages;
    writeFileSync(
      path.join(root, "exercises", "3e-maths", `${String(broken.id)}.json`),
      JSON.stringify(broken),
    );
    updateCatalog(root, String(broken.id), broken);

    const errors = validateContentDirectory(root).errors.join("\n");

    expect(errors).toMatch(/exercises\/3e-maths\/thales-missing-length-1\.json/i);
    expect(errors).toMatch(/thales-missing-length-1.*skillId.*missing-skill/i);
    expect(errors).toMatch(/add the referenced skill|correct the skillId/i);
    expect(errors).not.toMatch(/thales-missing-length-1.*field "content"/i);
  });

  describe("committed catalog identity retention", () => {
    it("rejects removing a committed item from both the working files and current catalog", () => {
      const repository = mkdtempSync(path.join(os.tmpdir(), "mathbff-content-history-"));
      temporaryDirectories.push(repository);
      const contentDirectory = path.join(repository, "fixtures with spaces", "thales content");
      const { root } = makeContentDirectory(contentDirectory);
      initializeGitRepository(repository);
      commitRepository(repository, "Add published content");

      rmSync(path.join(root, "exercises", "3e-maths", "thales-missing-length-1.json"));
      const catalogPath = path.join(root, "catalog.json");
      const catalog = JSON.parse(readFileSync(catalogPath, "utf8")) as {
        entries: Array<Record<string, unknown>>;
      };
      catalog.entries = catalog.entries.filter((entry) => entry.id !== "thales-missing-length-1");
      writeFileSync(catalogPath, JSON.stringify(catalog));

      const result = validateFromOutsideRepository(root);

      expect(result.errors.join("\n")).toMatch(/thales-missing-length-1.*restore.*status retired/i);
    });

    it("rejects a deletion committed after the catalog entry and file are removed", () => {
      const repository = mkdtempSync(path.join(os.tmpdir(), "mathbff-content-history-"));
      temporaryDirectories.push(repository);
      const contentDirectory = path.join(repository, "content");
      const { root } = makeContentDirectory(contentDirectory);
      initializeGitRepository(repository);
      commitRepository(repository, "Add published content");

      rmSync(path.join(root, "exercises", "3e-maths", "thales-missing-length-1.json"));
      const catalogPath = path.join(root, "catalog.json");
      const catalog = JSON.parse(readFileSync(catalogPath, "utf8")) as {
        entries: Array<Record<string, unknown>>;
      };
      catalog.entries = catalog.entries.filter((entry) => entry.id !== "thales-missing-length-1");
      writeFileSync(catalogPath, JSON.stringify(catalog));
      commitRepository(repository, "Delete published content");

      const result = validateContentDirectory(root);

      expect(result.errors.join("\n")).toMatch(/thales-missing-length-1.*restore.*status retired/i);
    });

    it("accepts a committed item deletion that keeps a higher-version retired file and catalog entry", () => {
      const repository = mkdtempSync(path.join(os.tmpdir(), "mathbff-content-history-"));
      temporaryDirectories.push(repository);
      const contentDirectory = path.join(repository, "content");
      const { root } = makeContentDirectory(contentDirectory);
      initializeGitRepository(repository);
      commitRepository(repository, "Add published content");

      const exercisePath = path.join(
        root,
        "exercises",
        "3e-maths",
        "thales-missing-length-1.json",
      );
      const exercise = JSON.parse(readFileSync(exercisePath, "utf8")) as Record<string, unknown>;
      exercise.status = "retired";
      exercise.version = 2;
      writeFileSync(exercisePath, JSON.stringify(exercise));
      const catalogPath = path.join(root, "catalog.json");
      const catalog = JSON.parse(readFileSync(catalogPath, "utf8")) as {
        entries: Array<Record<string, unknown>>;
      };
      const entry = catalog.entries.find((item) => item.id === exercise.id)!;
      entry.status = "retired";
      entry.version = 2;
      entry.contentHash = contentHash(exercise);
      writeFileSync(catalogPath, JSON.stringify(catalog));

      expect(validateContentDirectory(root).errors).toEqual([]);
    });

    it("reads legacy parallelMarks history without warnings and still catches item deletion", () => {
      const repository = mkdtempSync(path.join(os.tmpdir(), "mathbff-content-history-"));
      temporaryDirectories.push(repository);
      const { root, exercises } = makeContentDirectory(path.join(repository, "content"));
      const exercise = exercises[0]!;
      const figure = exercise.figure as {
        elements: Array<Record<string, unknown>>;
      };
      figure.elements.push({
        id: "old-parallel",
        kind: "parallelMarks",
        segments: ["DE", "BC"],
      });
      writeFileSync(
        path.join(root, "exercises", "3e-maths", `${String(exercise.id)}.json`),
        JSON.stringify(exercise),
      );
      updateCatalog(root, String(exercise.id), exercise);
      initializeGitRepository(repository);
      commitRepository(repository, "Publish content with legacy figure element");

      const updatedExercise = {
        ...exercise,
        version: Number(exercise.version) + 1,
        figure: {
          ...figure,
          elements: figure.elements.filter((element) => element.id !== "old-parallel"),
        },
      };
      writeFileSync(
        path.join(root, "exercises", "3e-maths", `${String(exercise.id)}.json`),
        JSON.stringify(updatedExercise),
      );

      const updatedResult = validateContentDirectory(root);

      expect(updatedResult.valid, updatedResult.errors.join("\n")).toBe(true);
      expect(updatedResult.notices.join("\n")).not.toMatch(/cannot be read using the current format/i);

      rmSync(path.join(root, "exercises", "3e-maths", `${String(exercise.id)}.json`));
      const catalogPath = path.join(root, "catalog.json");
      const catalog = JSON.parse(readFileSync(catalogPath, "utf8")) as {
        entries: Array<Record<string, unknown>>;
      };
      catalog.entries = catalog.entries.filter((entry) => entry.id !== exercise.id);
      writeFileSync(catalogPath, JSON.stringify(catalog));

      const deletedResult = validateContentDirectory(root);

      expect(deletedResult.errors.join("\n")).toMatch(
        new RegExp(`${String(exercise.id)}.*restore.*status retired`, "i"),
      );
      expect(deletedResult.notices.join("\n")).not.toMatch(/cannot be read using the current format/i);
    });

    it("warns when legacy parallelMarks is not the only historical schema problem", () => {
      const repository = mkdtempSync(path.join(os.tmpdir(), "mathbff-content-history-"));
      temporaryDirectories.push(repository);
      const { root, exercises } = makeContentDirectory(path.join(repository, "content"));
      const exercise = structuredClone(exercises[0]!) as Record<string, unknown>;
      const statement = exercise.statement as Record<string, unknown>;
      statement.title = "";
      const figure = exercise.figure as {
        elements: Array<Record<string, unknown>>;
      };
      figure.elements.push({
        id: "old-parallel",
        kind: "parallelMarks",
        segments: ["DE", "BC"],
      });
      writeFileSync(
        path.join(root, "exercises", "3e-maths", `${String(exercise.id)}.json`),
        JSON.stringify(exercise),
      );
      updateCatalog(root, String(exercise.id), exercise);
      initializeGitRepository(repository);
      commitRepository(repository, "Publish malformed legacy exercise history");

      const correctedExercise = structuredClone(exercises[0]!) as Record<string, unknown>;
      correctedExercise.version = Number(correctedExercise.version) + 1;
      writeFileSync(
        path.join(root, "exercises", "3e-maths", `${String(correctedExercise.id)}.json`),
        JSON.stringify(correctedExercise),
      );
      updateCatalog(root, String(correctedExercise.id), correctedExercise);

      const result = validateContentDirectory(root);

      expect(result.valid, result.errors.join("\n")).toBe(true);
      expect(result.notices.join("\n")).toMatch(
        /committed content file .*cannot be read using the current format/i,
      );
    });

    it("validates a copied content directory without following its catalog into the source path", () => {
      const repository = mkdtempSync(path.join(os.tmpdir(), "mathbff-content-history-"));
      temporaryDirectories.push(repository);
      const { root } = makeContentDirectory(path.join(repository, "content"));
      initializeGitRepository(repository);
      commitRepository(repository, "Add published content");

      const copiedRoot = path.join(repository, "content-copy");
      cpSync(root, copiedRoot, { recursive: true });
      commitRepository(repository, "Copy published content");

      const result = validateContentDirectory(copiedRoot);

      expect(result.valid).toBe(true);
      expect(result.errors.join("\n")).not.toMatch(/cannot read committed catalog\.json/i);
    });

    it("checks a catalog version introduced by a merge resolution", () => {
      const repository = mkdtempSync(path.join(os.tmpdir(), "mathbff-content-history-"));
      temporaryDirectories.push(repository);
      const { root } = makeContentDirectory(path.join(repository, "content"));
      initializeGitRepository(repository);
      commitRepository(repository, "Add published content");
      const baseCommit = execFileSync("git", ["rev-parse", "HEAD"], {
        cwd: repository,
        encoding: "utf8",
      }).trim();
      execFileSync("git", ["branch", "-m", "first-branch"], { cwd: repository });

      const skillPath = path.join(root, "skills", "3e-maths.json");
      const catalogPath = path.join(root, "catalog.json");
      const leftSkill = { ...skill, version: 2, title: "Left branch skill" };
      writeFileSync(skillPath, JSON.stringify([leftSkill]));
      updateCatalog(root, skill.id, leftSkill);
      commitRepository(repository, "Update skill on first branch");
      const leftSkillFile = readFileSync(skillPath, "utf8");
      const leftCatalogFile = readFileSync(catalogPath, "utf8");

      execFileSync("git", ["checkout", "--quiet", "-b", "second-branch", baseCommit], {
        cwd: repository,
      });
      const rightSkill = { ...skill, version: 2, title: "Right branch skill" };
      writeFileSync(skillPath, JSON.stringify([rightSkill]));
      updateCatalog(root, skill.id, rightSkill);
      commitRepository(repository, "Update skill on second branch");

      try {
        execFileSync("git", ["merge", "--no-commit", "--no-ff", "first-branch"], {
          cwd: repository,
          stdio: "ignore",
        });
      } catch {
        execFileSync("git", ["rev-parse", "--verify", "MERGE_HEAD"], {
          cwd: repository,
          stdio: "ignore",
        });
        const mergedSkill = { ...skill, version: 3, title: "Merge resolution skill" };
        writeFileSync(skillPath, JSON.stringify([mergedSkill]));
        const mergedCatalog = JSON.parse(leftCatalogFile) as {
          entries: Array<Record<string, unknown>>;
        };
        const mergedEntry = mergedCatalog.entries.find((entry) => entry.id === skill.id)!;
        mergedEntry.version = mergedSkill.version;
        mergedEntry.contentHash = contentHash(mergedSkill);
        writeFileSync(catalogPath, JSON.stringify(mergedCatalog));
        execFileSync("git", ["add", "--", "."], { cwd: repository });
        execFileSync("git", ["commit", "--quiet", "-m", "Resolve content merge"], {
          cwd: repository,
        });
      }

      writeFileSync(skillPath, leftSkillFile);
      writeFileSync(catalogPath, leftCatalogFile);

      const errors = validateContentDirectory(root).errors.join("\n");

      expect(errors).toMatch(/thales-recognise.*version cannot decrease below committed version 3/i);
    });

    it("does not republish a catalog ID after a committed retirement", () => {
      const repository = mkdtempSync(path.join(os.tmpdir(), "mathbff-content-history-"));
      temporaryDirectories.push(repository);
      const { root } = makeContentDirectory(path.join(repository, "content"));
      initializeGitRepository(repository);

      const skillPath = path.join(root, "skills", "3e-maths.json");
      const retiredSkill = { ...skill, version: 2, status: "retired" };
      writeFileSync(skillPath, JSON.stringify([retiredSkill]));
      updateCatalog(root, skill.id, retiredSkill);
      commitRepository(repository, "Retire published skill");

      const republishedSkill = { ...skill, version: 3 };
      writeFileSync(skillPath, JSON.stringify([republishedSkill]));
      updateCatalog(root, skill.id, republishedSkill);

      const errors = validateContentDirectory(root).errors.join("\n");

      expect(errors).toMatch(/thales-recognise.*retired.*cannot be reused|cannot return.*published/i);
    });

    it("rejects retirement without increasing beyond its last committed catalog version", () => {
      const repository = mkdtempSync(path.join(os.tmpdir(), "mathbff-content-history-"));
      temporaryDirectories.push(repository);
      const { root } = makeContentDirectory(path.join(repository, "content"));
      initializeGitRepository(repository);
      commitRepository(repository, "Add published content");

      const exercisePath = path.join(
        root,
        "exercises",
        "3e-maths",
        "thales-missing-length-1.json",
      );
      const exercise = JSON.parse(readFileSync(exercisePath, "utf8")) as Record<string, unknown>;
      exercise.status = "retired";
      writeFileSync(exercisePath, JSON.stringify(exercise));
      const catalogPath = path.join(root, "catalog.json");
      const catalog = JSON.parse(readFileSync(catalogPath, "utf8")) as {
        entries: Array<Record<string, unknown>>;
      };
      const entry = catalog.entries.find((item) => item.id === exercise.id)!;
      entry.status = "retired";
      entry.contentHash = contentHash(exercise);
      writeFileSync(catalogPath, JSON.stringify(catalog));

      const errors = validateContentDirectory(root).errors.join("\n");

      expect(errors).toMatch(/thales-missing-length-1.*increase version above committed version 1/i);
    });

    it("does not require history for a catalog that has not been committed yet", () => {
      const repository = mkdtempSync(path.join(os.tmpdir(), "mathbff-content-history-"));
      temporaryDirectories.push(repository);
      const { root } = makeContentDirectory(path.join(repository, "content"));
      initializeGitRepository(repository);
      writeFileSync(path.join(repository, "README.md"), "Unrelated committed file.\n");
      commitRepository(repository, "Initialize repository");

      const result = validateContentDirectory(root);

      expect(result.valid).toBe(true);
      expect(result.notices).toEqual([]);
    });

    it("does not fail or warn when a Git repository has no HEAD yet", () => {
      const repository = mkdtempSync(path.join(os.tmpdir(), "mathbff-content-history-"));
      temporaryDirectories.push(repository);
      const { root } = makeContentDirectory(path.join(repository, "content"));
      initializeGitRepository(repository);

      const result = validateContentDirectory(root);

      expect(result.valid).toBe(true);
      expect(result.notices).toEqual([]);
    });

    it("rejects deletion of a committed published exercise even when it was never cataloged", () => {
      const repository = mkdtempSync(path.join(os.tmpdir(), "mathbff-content-history-"));
      temporaryDirectories.push(repository);
      const { root } = makeContentDirectory(path.join(repository, "content"));
      const exerciseId = "thales-missing-length-1";
      const catalogPath = path.join(root, "catalog.json");
      const catalog = JSON.parse(readFileSync(catalogPath, "utf8")) as {
        entries: Array<Record<string, unknown>>;
      };
      catalog.entries = catalog.entries.filter((entry) => entry.id !== exerciseId);
      writeFileSync(catalogPath, JSON.stringify(catalog));
      initializeGitRepository(repository);
      commitRepository(repository, "Publish exercise outside a catalog update");

      rmSync(path.join(root, "exercises", "3e-maths", `${exerciseId}.json`));

      const errors = validateContentDirectory(root).errors.join("\n");

      expect(errors).toMatch(
        /thales-missing-length-1.*committed published or retired item.*missing from working files/i,
      );
    });

    it.each(["course", "skill"] as const)(
      "rejects deletion of a committed published %s even when it was never cataloged",
      (kind) => {
        const repository = mkdtempSync(path.join(os.tmpdir(), "mathbff-content-history-"));
        temporaryDirectories.push(repository);
        const { root } = makeContentDirectory(path.join(repository, "content"));
        const id = kind === "course" ? "3e-maths" : "thales-recognise";
        const catalogPath = path.join(root, "catalog.json");
        const catalog = JSON.parse(readFileSync(catalogPath, "utf8")) as {
          entries: Array<Record<string, unknown>>;
        };
        catalog.entries = catalog.entries.filter((entry) => entry.id !== id);
        writeFileSync(catalogPath, JSON.stringify(catalog));
        initializeGitRepository(repository);
        commitRepository(repository, `Publish ${kind} outside a catalog update`);

        if (kind === "course") {
          writeFileSync(path.join(root, "courses.json"), "[]");
        } else {
          writeFileSync(path.join(root, "skills", "3e-maths.json"), "[]");
        }

        const errors = validateContentDirectory(root).errors.join("\n");

        expect(errors).toMatch(
          new RegExp(`${id}.*committed published or retired item.*missing from working files`, "i"),
        );
      },
    );

    it("allows a never-cataloged committed published item to return to draft while retained", () => {
      const repository = mkdtempSync(path.join(os.tmpdir(), "mathbff-content-history-"));
      temporaryDirectories.push(repository);
      const { root } = makeContentDirectory(path.join(repository, "content"));
      const exerciseId = "thales-missing-length-1";
      const catalogPath = path.join(root, "catalog.json");
      const catalog = JSON.parse(readFileSync(catalogPath, "utf8")) as {
        entries: Array<Record<string, unknown>>;
      };
      catalog.entries = catalog.entries.filter((entry) => entry.id !== exerciseId);
      writeFileSync(catalogPath, JSON.stringify(catalog));
      initializeGitRepository(repository);
      commitRepository(repository, "Publish exercise outside a catalog update");

      const exercisePath = path.join(root, "exercises", "3e-maths", `${exerciseId}.json`);
      const exercise = JSON.parse(readFileSync(exercisePath, "utf8")) as Record<string, unknown>;
      exercise.status = "draft";
      writeFileSync(exercisePath, JSON.stringify(exercise));

      const result = validateContentDirectory(root);

      expect(result.errors.join("\n")).not.toMatch(
        /thales-missing-length-1.*committed published or retired item/i,
      );
    });

    it("requires a committed catalog ID to stay published or retired even after catalog removal", () => {
      const repository = mkdtempSync(path.join(os.tmpdir(), "mathbff-content-history-"));
      temporaryDirectories.push(repository);
      const { root } = makeContentDirectory(path.join(repository, "content"));
      initializeGitRepository(repository);
      commitRepository(repository, "Add published content");

      const exerciseId = "thales-missing-length-1";
      const exercisePath = path.join(root, "exercises", "3e-maths", `${exerciseId}.json`);
      const exercise = JSON.parse(readFileSync(exercisePath, "utf8")) as Record<string, unknown>;
      exercise.status = "draft";
      writeFileSync(exercisePath, JSON.stringify(exercise));
      const catalogPath = path.join(root, "catalog.json");
      const catalog = JSON.parse(readFileSync(catalogPath, "utf8")) as {
        entries: Array<Record<string, unknown>>;
      };
      catalog.entries = catalog.entries.filter((entry) => entry.id !== exerciseId);
      writeFileSync(catalogPath, JSON.stringify(catalog));

      const errors = validateContentDirectory(root).errors.join("\n");

      expect(errors).toMatch(
        /thales-missing-length-1.*committed catalog ID.*must remain published or retired/i,
      );
    });

    it("does not republish an item that was committed as retired without a catalog entry", () => {
      const repository = mkdtempSync(path.join(os.tmpdir(), "mathbff-content-history-"));
      temporaryDirectories.push(repository);
      const { root, exercises } = makeContentDirectory(path.join(repository, "content"));
      const exerciseId = "thales-missing-length-1";
      const exercisePath = path.join(root, "exercises", "3e-maths", `${exerciseId}.json`);
      const exercise = { ...exercises[0]!, status: "retired" };
      writeFileSync(exercisePath, JSON.stringify(exercise));
      const catalogPath = path.join(root, "catalog.json");
      const catalog = JSON.parse(readFileSync(catalogPath, "utf8")) as {
        entries: Array<Record<string, unknown>>;
      };
      catalog.entries = catalog.entries.filter((entry) => entry.id !== exerciseId);
      writeFileSync(catalogPath, JSON.stringify(catalog));
      initializeGitRepository(repository);
      commitRepository(repository, "Retire uncataloged exercise");

      writeFileSync(exercisePath, JSON.stringify(exercises[0]));

      const errors = validateContentDirectory(root).errors.join("\n");

      expect(errors).toMatch(
        /thales-missing-length-1.*committed retired ID.*cannot return to published/i,
      );
    });

    it("accepts moving a committed skill to another valid skills file", () => {
      const repository = mkdtempSync(path.join(os.tmpdir(), "mathbff-content-history-"));
      temporaryDirectories.push(repository);
      const { root } = makeContentDirectory(path.join(repository, "content"));
      const secondCourse = {
        ...course,
        id: "1re-maths",
        topics: [{ id: "thales-advanced", title: "Thalès approfondi" }],
      };
      const sharedSkill = {
        ...skill,
        version: 2,
        courseIds: ["3e-maths", "1re-maths"],
        topicIds: ["thales", "thales-advanced"],
      };
      writeFileSync(
        path.join(root, "courses.json"),
        JSON.stringify([course, secondCourse]),
      );
      writeFileSync(
        path.join(root, "skills", "3e-maths.json"),
        JSON.stringify([sharedSkill]),
      );
      updateCatalog(root, sharedSkill.id, sharedSkill);
      initializeGitRepository(repository);
      commitRepository(repository, "Add shared skill");

      writeFileSync(path.join(root, "skills", "3e-maths.json"), "[]");
      writeFileSync(
        path.join(root, "skills", "1re-maths.json"),
        JSON.stringify([sharedSkill]),
      );

      const result = validateContentDirectory(root);

      expect(result.errors).toEqual([]);
    });

    it("warns about an unreadable historical item file without failing when its ID remains", () => {
      const repository = mkdtempSync(path.join(os.tmpdir(), "mathbff-content-history-"));
      temporaryDirectories.push(repository);
      const { root } = makeContentDirectory(path.join(repository, "content"));
      const exerciseId = "thales-missing-length-1";
      const catalogPath = path.join(root, "catalog.json");
      const catalog = JSON.parse(readFileSync(catalogPath, "utf8")) as {
        entries: Array<Record<string, unknown>>;
      };
      catalog.entries = catalog.entries.filter((entry) => entry.id !== exerciseId);
      writeFileSync(catalogPath, JSON.stringify(catalog));
      initializeGitRepository(repository);
      commitRepository(repository, "Add uncataloged exercise");

      const exercisePath = path.join(root, "exercises", "3e-maths", `${exerciseId}.json`);
      const originalExercise = readFileSync(exercisePath, "utf8");
      writeFileSync(exercisePath, "{ broken JSON");
      commitRepository(repository, "Commit unreadable historical exercise");
      writeFileSync(exercisePath, originalExercise);

      const result = validateContentDirectory(root);

      expect(result.valid).toBe(true);
      expect(result.notices.join("\n")).toMatch(
        /committed content file .*thales-missing-length-1.*cannot be read/i,
      );
    });

    it("extracts an exercise ID from its historical filename when its JSON is broken", () => {
      const repository = mkdtempSync(path.join(os.tmpdir(), "mathbff-content-history-"));
      temporaryDirectories.push(repository);
      const { root } = makeContentDirectory(path.join(repository, "content"));
      const exerciseId = "thales-missing-length-1";
      const catalogPath = path.join(root, "catalog.json");
      const catalog = JSON.parse(readFileSync(catalogPath, "utf8")) as {
        entries: Array<Record<string, unknown>>;
      };
      catalog.entries = catalog.entries.filter((entry) => entry.id !== exerciseId);
      writeFileSync(catalogPath, JSON.stringify(catalog));
      initializeGitRepository(repository);
      commitRepository(repository, "Add uncataloged exercise");

      const exercisePath = path.join(root, "exercises", "3e-maths", `${exerciseId}.json`);
      writeFileSync(exercisePath, "{ broken JSON");
      commitRepository(repository, "Commit unreadable historical exercise");
      rmSync(exercisePath);

      const result = validateContentDirectory(root);

      expect(result.notices.join("\n")).toMatch(
        /committed content file .*thales-missing-length-1.*cannot be read/i,
      );
      expect(result.errors.join("\n")).toMatch(
        /thales-missing-length-1.*committed published or retired item.*missing from working files/i,
      );
    });

    it("warns about an older skill format and still protects its readable ID", () => {
      const repository = mkdtempSync(path.join(os.tmpdir(), "mathbff-content-history-"));
      temporaryDirectories.push(repository);
      const { root } = makeContentDirectory(path.join(repository, "content"));
      const skillId = "thales-recognise";
      const skillsPath = path.join(root, "skills", "3e-maths.json");
      const currentSkills = JSON.parse(readFileSync(skillsPath, "utf8")) as Array<
        Record<string, unknown>
      >;
      const catalogPath = path.join(root, "catalog.json");
      const catalog = JSON.parse(readFileSync(catalogPath, "utf8")) as {
        entries: Array<Record<string, unknown>>;
      };
      catalog.entries = catalog.entries.filter((entry) => entry.id !== skillId);
      writeFileSync(catalogPath, JSON.stringify(catalog));
      writeFileSync(
        skillsPath,
        JSON.stringify([{ ...currentSkills[0], schemaVersion: 0 }]),
      );
      initializeGitRepository(repository);
      commitRepository(repository, "Commit skill in an older format");

      writeFileSync(skillsPath, "[]");

      const result = validateContentDirectory(root);

      expect(result.notices.join("\n")).toMatch(
        /committed content file .*skills\/3e-maths\.json.*cannot be read/i,
      );
      expect(result.errors.join("\n")).toMatch(
        /thales-recognise.*committed published or retired item.*missing from working files/i,
      );
    });

    it("does not enforce item history from a branch that is not reachable from HEAD", () => {
      const repository = mkdtempSync(path.join(os.tmpdir(), "mathbff-content-history-"));
      temporaryDirectories.push(repository);
      const { root, exercises } = makeContentDirectory(path.join(repository, "content"));
      initializeGitRepository(repository);
      commitRepository(repository, "Add published content");
      const baseBranch = currentBranch(repository);
      execFileSync("git", ["checkout", "--quiet", "-b", "unmerged-content"], {
        cwd: repository,
      });

      const branchExercise = {
        ...exercises[0]!,
        id: "unmerged-exercise",
      };
      writeFileSync(
        path.join(root, "exercises", "3e-maths", "unmerged-exercise.json"),
        JSON.stringify(branchExercise),
      );
      commitRepository(repository, "Add published exercise on unmerged branch");
      execFileSync("git", ["checkout", "--quiet", baseBranch], { cwd: repository });

      const result = validateContentDirectory(root);

      expect(result.valid).toBe(true);
      expect(result.errors.join("\n")).not.toMatch(/unmerged-exercise.*committed/i);
    });

    it("checks item IDs from commits reachable through a merge's second parent", () => {
      const repository = mkdtempSync(path.join(os.tmpdir(), "mathbff-content-history-"));
      temporaryDirectories.push(repository);
      const { root, exercises } = makeContentDirectory(path.join(repository, "content"));
      initializeGitRepository(repository);
      commitRepository(repository, "Add published content");
      const baseBranch = currentBranch(repository);
      execFileSync("git", ["checkout", "--quiet", "-b", "merged-content"], {
        cwd: repository,
      });

      const branchExercise = { ...exercises[0]!, id: "merged-exercise" };
      writeFileSync(
        path.join(root, "exercises", "3e-maths", "merged-exercise.json"),
        JSON.stringify(branchExercise),
      );
      commitRepository(repository, "Add published exercise on merge branch");
      execFileSync("git", ["checkout", "--quiet", baseBranch], { cwd: repository });
      execFileSync(
        "git",
        ["merge", "--quiet", "--no-ff", "merged-content", "-m", "Merge content"],
        { cwd: repository },
      );
      rmSync(path.join(root, "exercises", "3e-maths", "merged-exercise.json"));

      const errors = validateContentDirectory(root).errors.join("\n");

      expect(errors).toMatch(
        /merged-exercise.*committed published or retired item.*missing from working files/i,
      );
    });

    it("requires retirement records for courses, skills, and exercises to remain in files and catalog", () => {
      const { root, exercises } = makeContentDirectory();
      const coursePath = path.join(root, "courses.json");
      const retiredCourse = { ...course, status: "retired", version: 2 };
      writeFileSync(coursePath, JSON.stringify([retiredCourse]));
      updateCatalog(root, retiredCourse.id, retiredCourse);

      const retiredSkill = {
        ...skill,
        status: "retired",
        version: 2,
        prerequisites: ["older-retired-skill"],
      };
      writeFileSync(
        path.join(root, "skills", "3e-maths.json"),
        JSON.stringify([retiredSkill]),
      );
      updateCatalog(root, retiredSkill.id, retiredSkill);
      const olderRetiredSkill = {
        ...skill,
        id: "older-retired-skill",
        status: "retired",
        version: 2,
      };
      const skillsPath = path.join(root, "skills", "3e-maths.json");
      writeFileSync(
        skillsPath,
        JSON.stringify([retiredSkill, olderRetiredSkill]),
      );
      const catalogPath = path.join(root, "catalog.json");
      const catalog = JSON.parse(readFileSync(catalogPath, "utf8")) as {
        entries: Array<Record<string, unknown>>;
      };
      catalog.entries.push({
        id: olderRetiredSkill.id,
        version: olderRetiredSkill.version,
        status: "retired",
        contentHash: contentHash(olderRetiredSkill),
      });
      writeFileSync(catalogPath, JSON.stringify(catalog));

      for (const exercise of exercises) {
        const retiredExercise = { ...exercise, status: "retired", version: 2 };
        const exerciseId = String(exercise["id"]);
        const exercisePath = path.join(
          root,
          "exercises",
          "3e-maths",
          `${exerciseId}.json`,
        );
        writeFileSync(exercisePath, JSON.stringify(retiredExercise));
        updateCatalog(root, exerciseId, retiredExercise);
      }

      const result = validateContentDirectory(root);

      expect(result.valid).toBe(true);
      expect(readFileSync(path.join(root, "skills", "3e-maths.json"), "utf8")).toMatch(
        /"status":"retired"/,
      );
    });

    it("requires a retired skill's replacement to match its retired catalog entry", () => {
      const { root } = makeContentDirectory();
      const retiredSkill = {
        ...skill,
        status: "retired",
        version: 2,
        replacedBy: "new-thales-skill",
      };
      writeFileSync(
        path.join(root, "skills", "3e-maths.json"),
        JSON.stringify([retiredSkill]),
      );
      const catalogPath = path.join(root, "catalog.json");
      const catalog = JSON.parse(readFileSync(catalogPath, "utf8")) as {
        entries: Array<Record<string, unknown>>;
      };
      const entry = catalog.entries.find((item) => item.id === retiredSkill.id)!;
      entry.status = "retired";
      entry.version = retiredSkill.version;
      entry.contentHash = contentHash(retiredSkill);
      writeFileSync(catalogPath, JSON.stringify(catalog));

      const errors = validateContentDirectory(root).errors.join("\n");

      expect(errors).toMatch(/thales-recognise.*replacedBy.*match.*catalog/i);
    });

    it("requires the working file to be retired when its current catalog entry is retired", () => {
      const { root, exercises } = makeContentDirectory();
      const catalogPath = path.join(root, "catalog.json");
      const catalog = JSON.parse(readFileSync(catalogPath, "utf8")) as {
        entries: Array<Record<string, unknown>>;
      };
      const exercise = exercises[0]!;
      const entry = catalog.entries.find((item) => item.id === exercise.id)!;
      entry.status = "retired";
      entry.version = 2;
      writeFileSync(catalogPath, JSON.stringify(catalog));

      const errors = validateContentDirectory(root).errors.join("\n");

      expect(errors).toMatch(/thales-missing-length-1.*must remain.*status retired/i);
    });

    it("explains that replacedBy is only valid on retired skills", () => {
      const { root } = makeContentDirectory();
      writeFileSync(
        path.join(root, "skills", "3e-maths.json"),
        JSON.stringify([{ ...skill, replacedBy: "new-thales-skill" }]),
      );

      const errors = validateContentDirectory(root).errors.join("\n");

      expect(errors).toMatch(/replacedBy.*only.*retired skill/i);
    });

    it("does not count retired exercises as published skill practice", () => {
      const { root, exercises } = makeContentDirectory();
      for (const exercise of exercises.slice(0, 2)) {
        const retiredExercise = { ...exercise, status: "retired", version: 2 };
        const exerciseId = String(exercise["id"]);
        const exercisePath = path.join(
          root,
          "exercises",
          "3e-maths",
          `${exerciseId}.json`,
        );
        writeFileSync(exercisePath, JSON.stringify(retiredExercise));
        updateCatalog(root, exerciseId, retiredExercise);
      }

      const errors = validateContentDirectory(root).errors.join("\n");

      expect(errors).toMatch(/thales-recognise.*needs at least two published practice items/i);
    });

    it("requires a published skill to depend only on a published course", () => {
      const { root } = makeContentDirectory();
      const retiredCourse = { ...course, status: "retired", version: 2 };
      writeFileSync(path.join(root, "courses.json"), JSON.stringify([retiredCourse]));
      updateCatalog(root, retiredCourse.id, retiredCourse);

      const errors = validateContentDirectory(root).errors.join("\n");

      expect(errors).toMatch(/thales-recognise.*course.*3e-maths.*published/i);
    });

    it("rejects a published exercise that depends on a retired skill", () => {
      const { root, exercises } = makeContentDirectory();
      const retiredSkill = {
        ...skill,
        id: "retired-thales-skill",
        status: "retired",
        version: 2,
        replacedBy: skill.id,
      };
      writeFileSync(
        path.join(root, "skills", "3e-maths.json"),
        JSON.stringify([skill, retiredSkill]),
      );
      const catalogPath = path.join(root, "catalog.json");
      const catalog = JSON.parse(readFileSync(catalogPath, "utf8")) as {
        entries: Array<Record<string, unknown>>;
      };
      catalog.entries.push({
        id: retiredSkill.id,
        version: retiredSkill.version,
        status: "retired",
        contentHash: contentHash(retiredSkill),
        replacedBy: skill.id,
      });
      writeFileSync(catalogPath, JSON.stringify(catalog));

      const exercise = exercises[0]!;
      const stageList = exercise.stages as Array<Record<string, unknown>>;
      const changedExercise = {
        ...exercise,
        stages: [{ ...stageList[0], skillId: retiredSkill.id }],
      };
      const exerciseId = String(exercise["id"]);
      writeFileSync(
        path.join(root, "exercises", "3e-maths", `${exerciseId}.json`),
        JSON.stringify(changedExercise),
      );
      updateCatalog(root, exerciseId, changedExercise);

      const errors = validateContentDirectory(root).errors.join("\n");

      expect(errors).toMatch(
        /published exercise .*requires published skill "retired-thales-skill"/i,
      );
    });

    it("warns for a broken historical catalog without skipping deletion checks", () => {
      const repository = mkdtempSync(path.join(os.tmpdir(), "mathbff-content-history-"));
      temporaryDirectories.push(repository);
      const contentDirectory = path.join(repository, "content");
      const { root } = makeContentDirectory(contentDirectory);
      initializeGitRepository(repository);
      commitRepository(repository, "Add published content");

      const catalogPath = path.join(root, "catalog.json");
      const originalCatalog = readFileSync(catalogPath, "utf8");
      writeFileSync(catalogPath, "{ invalid json");
      commitRepository(repository, "Corrupt historical catalog");
      writeFileSync(catalogPath, originalCatalog);
      rmSync(path.join(root, "exercises", "3e-maths", "thales-missing-length-1.json"));
      const catalog = JSON.parse(originalCatalog) as {
        entries: Array<Record<string, unknown>>;
      };
      catalog.entries = catalog.entries.filter((entry) => entry.id !== "thales-missing-length-1");
      writeFileSync(catalogPath, JSON.stringify(catalog));

      const result = validateContentDirectory(root);

      expect(result.notices.join("\n")).toMatch(
        /committed content file "content\/catalog\.json".*cannot be read/i,
      );
      expect(result.errors.join("\n")).toMatch(/thales-missing-length-1.*restore.*status retired/i);
    });

    it("prints an incomplete-history notice when validating a shallow clone", () => {
      const repository = mkdtempSync(path.join(os.tmpdir(), "mathbff-content-history-"));
      temporaryDirectories.push(repository);
      const contentDirectory = path.join(repository, "content");
      const { root } = makeContentDirectory(contentDirectory);
      initializeGitRepository(repository);
      commitRepository(repository, "Add published content");
      rmSync(path.join(root, "exercises", "3e-maths", "thales-missing-length-1.json"));
      const catalogPath = path.join(root, "catalog.json");
      const catalog = JSON.parse(readFileSync(catalogPath, "utf8")) as {
        entries: Array<Record<string, unknown>>;
      };
      catalog.entries = catalog.entries.filter((entry) => entry.id !== "thales-missing-length-1");
      writeFileSync(catalogPath, JSON.stringify(catalog));
      commitRepository(repository, "Delete published content");

      const shallowRepository = path.join(repository, "shallow clone");
      execFileSync(
        "git",
        ["clone", "--quiet", "--depth", "1", pathToFileURL(repository).href, shallowRepository],
        { cwd: os.tmpdir() },
      );
      const shallowContentDirectory = path.join(shallowRepository, "content");
      const result = validateContentDirectory(shallowContentDirectory);

      expect(result.valid).toBe(true);
      expect(result.notices.join("\n")).toMatch(/Git.*history.*not fully checked.*shallow/i);
    });

    it("prints a notice when deletion history cannot be checked outside a Git repository", () => {
      const { root } = makeContentDirectory();

      const result = validateContentDirectory(root);

      expect(result.valid).toBe(true);
      expect(result.notices.join("\n")).toMatch(/Git.*history.*not.*checked/i);
    });

    it("rejects an uncommitted file deletion in a temporary Git repository", () => {
      const repository = mkdtempSync(path.join(os.tmpdir(), "mathbff-content-history-"));
      temporaryDirectories.push(repository);
      const { root } = makeContentDirectory(path.join(repository, "content"));
      initializeGitRepository(repository);
      commitRepository(repository, "Add published content");
      rmSync(path.join(root, "exercises", "3e-maths", "thales-missing-length-1.json"));

      const errors = validateContentDirectory(root).errors.join("\n");

      expect(errors).toMatch(/thales-missing-length-1.*published catalog item is missing/i);
    });

    it("rejects a retired catalog entry whose working file is physically deleted", () => {
      const { root, exercises } = makeContentDirectory();
      const retiredExercise = { ...exercises[0]!, status: "retired", version: 2 };
      const exerciseId = String(exercises[0]!["id"]);
      updateCatalog(root, exerciseId, retiredExercise);
      rmSync(
        path.join(root, "exercises", "3e-maths", `${exerciseId}.json`),
      );

      const errors = validateContentDirectory(root).errors.join("\n");

      expect(errors).toMatch(/thales-missing-length-1.*retired catalog item is missing/i);
      expect(errors).toMatch(/restore its file with status retired/i);
    });

  });

  it("reports a skills path that is a file instead of throwing", () => {
    const { root } = makeContentDirectory();
    rmSync(path.join(root, "skills"), { recursive: true, force: true });
    writeFileSync(path.join(root, "skills"), "not a directory");

    const result = validateContentDirectory(root);

    expect(result.valid).toBe(false);
    expect(result.errors.join("\n")).toMatch(/skills.*must be a directory.*fix:/i);
  });

  it("reports a broken skills symlink instead of silently accepting it", () => {
    const { root } = makeContentDirectory();
    const skillsPath = path.join(root, "skills");
    rmSync(skillsPath, { recursive: true, force: true });
    symlinkSync(path.join(root, "missing-skills"), skillsPath, "dir");

    expect(() => lstatSync(skillsPath)).not.toThrow();
    const result = validateContentDirectory(root);

    expect(result.valid).toBe(false);
    expect(result.errors.join("\n")).toMatch(/skills.*broken symbolic link.*fix:/i);
  });

  it("rejects nested skill files with their required location", () => {
    const { root } = makeContentDirectory();
    mkdirSync(path.join(root, "skills", "sub"));
    writeFileSync(path.join(root, "skills", "sub", "x.json"), "[]");

    const errors = validateContentDirectory(root).errors.join("\n");

    expect(errors).toMatch(/skills\/sub\/x\.json.*skills\/<courseId>\.json/i);
  });

  it("rejects changed published content until its working version increases", () => {
    const { root } = makeContentDirectory();
    const exercisePath = path.join(
      root,
      "exercises",
      "3e-maths",
      "thales-missing-length-1.json",
    );
    const changedExercise = JSON.parse(readFileSync(exercisePath, "utf8")) as Record<
      string,
      unknown
    >;
    const statement = changedExercise.statement as Record<string, unknown>;
    statement.title = "Titre modifié";
    writeFileSync(exercisePath, JSON.stringify(changedExercise));

    const errors = validateContentDirectory(root).errors.join("\n");

    expect(errors).toMatch(
      /exercises\/3e-maths\/thales-missing-length-1\.json.*version.*increase/i,
    );
    expect(errors).toMatch(/increase version to 2|bump.*version/i);
  });

  it("hashes published JSON as written, without applying schema defaults", () => {
    const { root } = makeContentDirectory();
    const exercisePath = path.join(
      root,
      "exercises",
      "3e-maths",
      "thales-missing-length-1.json",
    );
    const exercise = JSON.parse(readFileSync(exercisePath, "utf8")) as {
      id: string;
      stages: Array<Record<string, unknown>>;
    };
    delete exercise.stages[0]!.distractorCount;
    writeFileSync(exercisePath, JSON.stringify(exercise));
    updateCatalog(root, exercise.id, exercise);

    const errors = validateContentDirectory(root).errors.join("\n");

    expect(errors).not.toMatch(/thales-missing-length-1.*increase version/i);
  });

  it("requires courses.json to be an array and points to the proposed format", () => {
    const { root } = makeContentDirectory();
    writeFileSync(path.join(root, "courses.json"), JSON.stringify(course));

    const errors = validateContentDirectory(root).errors.join("\n");

    expect(errors).toMatch(/courses\.json.*array/i);
    expect(errors).toMatch(/format proposal/i);
  });

  it("requires each skills file to be an array and labels it as a format proposal", () => {
    const { root } = makeContentDirectory();
    writeFileSync(
      path.join(root, "skills", "3e-maths.json"),
      JSON.stringify(skill),
    );

    const errors = validateContentDirectory(root).errors.join("\n");

    expect(errors).toMatch(/skills\/3e-maths\.json.*expected a JSON array/i);
    expect(errors).toMatch(/format proposal/i);
  });

  it("reports JSON parse errors with the filename and a repair action", () => {
    const { root } = makeContentDirectory();
    writeFileSync(path.join(root, "courses.json"), "[");

    const errors = validateContentDirectory(root).errors.join("\n");

    expect(errors).toMatch(/courses\.json.*field "JSON".*cannot parse JSON/i);
    expect(errors).toMatch(/repair the JSON syntax/i);
  });

  it.each([
    {
      file: "skills/3e-maths.json",
      id: "thales-recognise",
      followOn: /unknown skill "thales-recognise"|requires published skill "thales-recognise"/i,
    },
    {
      file: "courses.json",
      id: "3e-maths",
      followOn: /no course matches this skill-file name|folder course "3e-maths" does not exist|unknown course "3e-maths"/i,
    },
    {
      file: "exercises/3e-maths/thales-missing-length-1.json",
      id: "thales-missing-length-1",
      followOn: /published catalog item is missing/i,
    },
  ])("suppresses missing-item follow-ons when $file is unreadable JSON", ({ file, id, followOn }) => {
    const repository = mkdtempSync(path.join(os.tmpdir(), "mathbff-content-unreadable-section-"));
    temporaryDirectories.push(repository);
    const { root } = makeContentDirectory(path.join(repository, "content"));
    initializeGitRepository(repository);
    commitRepository(repository, "Add published content");
    writeFileSync(path.join(root, file), "[");

    const errors = validateContentDirectory(root).errors.join("\n");

    expect(errors).toContain(`${file} field "JSON": cannot parse JSON`);
    expect(errors).toMatch(/repair the JSON syntax/i);
    expect(errors).not.toMatch(
      new RegExp(`${id}.*(?:catalog item is missing|committed .*missing|restore)`, "i"),
    );
    expect(errors).not.toMatch(followOn);
  });

  it("notifies authors when unsupported content folders are ignored", () => {
    const { root } = makeContentDirectory();
    mkdirSync(path.join(root, "profiles"));

    const result = validateContentDirectory(root);

    expect(result.notices).toContain(
      'Ignoring unsupported content folder "profiles/" in this validator slice.',
    );
  });

  it("explains how to correct a missing content directory", () => {
    const missing = path.join(os.tmpdir(), "mathbff-content-directory-that-does-not-exist");

    const result = validateContentDirectory(missing);

    expect(result.valid).toBe(false);
    expect(result.errors.join("\n")).toMatch(/does not exist.*create it or pass the path/i);
  });

  it("reports a catalog schema error with its entry ID and field", () => {
    const { root } = makeContentDirectory();
    const catalogPath = path.join(root, "catalog.json");
    const catalog = JSON.parse(readFileSync(catalogPath, "utf8")) as {
      entries: Array<Record<string, unknown>>;
    };
    const skillEntry = catalog.entries.find((entry) => entry.id === "thales-recognise")!;
    skillEntry.version = 0;
    writeFileSync(catalogPath, JSON.stringify(catalog));

    const errors = validateContentDirectory(root).errors.join("\n");

    expect(errors).toMatch(/catalog\.json.*thales-recognise.*version.*positive integer/i);
  });

  it("reports duplicate catalog IDs as an item-field error", () => {
    const { root } = makeContentDirectory();
    const catalogPath = path.join(root, "catalog.json");
    const catalog = JSON.parse(readFileSync(catalogPath, "utf8")) as {
      entries: Array<Record<string, unknown>>;
    };
    catalog.entries.push({ ...catalog.entries[0]! });
    writeFileSync(catalogPath, JSON.stringify(catalog));

    const errors = validateContentDirectory(root).errors.join("\n");

    expect(errors).toMatch(/catalog\.json.*3e-maths.*field "id".*duplicate/i);
    expect(errors).toMatch(/assign a unique ID/i);
  });

  it("requires a linked topic in every course associated with a skill", () => {
    const { root } = makeContentDirectory();
    const secondCourse = {
      ...course,
      id: "1re-maths",
      topics: [{ id: "functions", title: "Fonctions" }],
    };
    const crossCourseSkill = {
      ...skill,
      courseIds: ["3e-maths", "1re-maths"],
    };
    writeFileSync(
      path.join(root, "courses.json"),
      JSON.stringify([course, secondCourse]),
    );
    writeFileSync(
      path.join(root, "skills", "3e-maths.json"),
      JSON.stringify([crossCourseSkill]),
    );
    updateCatalog(root, crossCourseSkill.id, crossCourseSkill);

    const errors = validateContentDirectory(root).errors.join("\n");

    expect(errors).toMatch(/thales-recognise.*topicIds.*associated course "1re-maths"/i);
  });

  it("rejects a skill topic that belongs to a course outside its associations", () => {
    const { root } = makeContentDirectory();
    const secondCourse = {
      ...course,
      id: "1re-maths",
      topics: [{ id: "functions", title: "Fonctions" }],
    };
    const invalidSkill = { ...skill, topicIds: ["thales", "functions"] };
    writeFileSync(
      path.join(root, "courses.json"),
      JSON.stringify([course, secondCourse]),
    );
    writeFileSync(
      path.join(root, "skills", "3e-maths.json"),
      JSON.stringify([invalidSkill]),
    );
    updateCatalog(root, invalidSkill.id, invalidSkill);

    const errors = validateContentDirectory(root).errors.join("\n");

    expect(errors).toMatch(/thales-recognise.*topicIds.*functions.*outside its associated courses/i);
    expect(errors).toMatch(/remove the topic from topicIds or add its owning course to courseIds/i);
  });

  it("rejects a retired catalog ID reused by a course topic", () => {
    const { root } = makeContentDirectory();
    const catalogPath = path.join(root, "catalog.json");
    const catalog = JSON.parse(readFileSync(catalogPath, "utf8")) as {
      entries: Array<Record<string, unknown>>;
    };
    catalog.entries.push({
      id: "retired-topic",
      version: 2,
      contentHash: "e".repeat(64),
      status: "retired",
    });
    writeFileSync(catalogPath, JSON.stringify(catalog));
    writeFileSync(
      path.join(root, "courses.json"),
      JSON.stringify([
        {
          ...course,
          topics: [...course.topics, { id: "retired-topic", title: "Retired" }],
        },
      ]),
    );

    const errors = validateContentDirectory(root).errors.join("\n");

    expect(errors).toMatch(/retired-topic.*retired ID.*cannot be reused/i);
  });

  it("rejects a published catalog item that is missing from working content", () => {
    const { root } = makeContentDirectory();
    writeFileSync(path.join(root, "skills", "3e-maths.json"), "[]");

    const errors = validateContentDirectory(root).errors.join("\n");

    expect(errors).toMatch(/catalog\.json.*thales-recognise.*published catalog item is missing/i);
    expect(errors).toMatch(/restore it as published with a higher version or retire it/i);
  });

  it("rejects a published exercise ID reused by a new course topic", () => {
    const { root } = makeContentDirectory();
    const exerciseId = "thales-missing-length-1";
    rmSync(path.join(root, "exercises", "3e-maths", `${exerciseId}.json`));
    const updatedCourse = { ...course, version: 2, topics: [...course.topics, { id: exerciseId, title: "Nouvelle leçon" }] };
    writeFileSync(
      path.join(root, "courses.json"),
      JSON.stringify([updatedCourse]),
    );
    updateCatalog(root, course.id, updatedCourse);

    const errors = validateContentDirectory(root).errors.join("\n");

    expect(errors).toMatch(/thales-missing-length-1.*catalog.*cannot be reused as a course topic/i);
  });

  it("does not report a practice-count cascade when published exercises fail schema validation", () => {
    const { root, exercises } = makeContentDirectory();
    for (const exercise of exercises.slice(0, 2)) {
      const invalid = {
        ...exercise,
        statement: {
          ...(exercise.statement as Record<string, unknown>),
          text: "$\\unknowncommand{x}$",
        },
      };
      writeFileSync(
        path.join(root, "exercises", "3e-maths", `${String(exercise.id)}.json`),
        JSON.stringify(invalid),
      );
    }

    const errors = validateContentDirectory(root).errors.join("\n");

    expect(errors).toMatch(/KaTeX cannot render/i);
    expect(errors).not.toMatch(/needs at least two published practice items/i);
  });

  it("does not report a practice-count cascade when the exercises directory is unreadable", () => {
    const { root } = makeContentDirectory();
    rmSync(path.join(root, "exercises"), { recursive: true, force: true });
    writeFileSync(path.join(root, "exercises"), "not a directory");

    const errors = validateContentDirectory(root).errors.join("\n");

    expect(errors).toMatch(/exercises must be a directory/i);
    expect(errors).not.toMatch(/needs at least two published practice items/i);
  });

  it("rejects a published catalog item reverted to draft and explains publication recovery", () => {
    const { root } = makeContentDirectory();
    writeFileSync(
      path.join(root, "skills", "3e-maths.json"),
      JSON.stringify([{ ...skill, status: "draft" }]),
    );

    const errors = validateContentDirectory(root).errors.join("\n");

    expect(errors).toMatch(/skills\/3e-maths\.json.*thales-recognise.*back to draft/i);
    expect(errors).toMatch(/keep it published with a higher version or retire it/i);
  });

  it("resolves prerequisites across course files and detects cross-course cycles", () => {
    const { root } = makeContentDirectory();
    const secondCourse = {
      ...course,
      id: "1re-maths",
      topics: [{ id: "functions", title: "Fonctions" }],
    };
    writeFileSync(
      path.join(root, "courses.json"),
      JSON.stringify([course, secondCourse]),
    );
    mkdirSync(path.join(root, "skills"), { recursive: true });
    const secondSkill = {
      ...skill,
      id: "functions-basics",
      courseIds: ["1re-maths"],
      topicIds: ["functions"],
      prerequisites: ["thales-recognise"],
    };
    writeFileSync(
      path.join(root, "skills", "1re-maths.json"),
      JSON.stringify([secondSkill]),
    );
    const firstSkill = { ...skill, prerequisites: ["functions-basics"] };
    writeFileSync(
      path.join(root, "skills", "3e-maths.json"),
      JSON.stringify([firstSkill]),
    );
    updateCatalog(root, "thales-recognise", firstSkill);

    const errors = validateContentDirectory(root).errors.join("\n");

    expect(errors).toMatch(/prerequisite cycle/i);
    expect(errors).toMatch(/skills\/3e-maths\.json|skills\/1re-maths\.json/);
  });

  it("still checks draft playability without enforcing published variant counts", () => {
    const { root, exercises } = makeContentDirectory();
    const catalogPath = path.join(root, "catalog.json");
    const catalog = JSON.parse(readFileSync(catalogPath, "utf8")) as {
      entries: Array<Record<string, unknown>>;
    };
    const rewritten: Array<Record<string, unknown>> = exercises.map((exercise) => ({
      ...exercise,
      status: "draft",
    }));
    const firstStage = rewritten[0]!.stages as Array<Record<string, unknown>>;
    const slots = firstStage[0]!.slots as Array<Record<string, unknown>>;
    slots[0] = { ...slots[0]!, accept: [] };
    firstStage[0] = { ...firstStage[0], slots };
    rewritten[0]!.stages = firstStage;
    rewritten.forEach((exercise) =>
      writeFileSync(
        path.join(root, "exercises", "3e-maths", `${exercise.id}.json`),
        JSON.stringify(exercise),
      ),
    );
    const currentSkill = { ...skill, status: "draft" };
    writeFileSync(
      path.join(root, "skills", "3e-maths.json"),
      JSON.stringify([currentSkill]),
    );
    catalog.entries = catalog.entries.filter((entry) => entry.id === "3e-maths");
    writeFileSync(catalogPath, JSON.stringify(catalog));

    const errors = validateContentDirectory(root).errors.join("\n");

    expect(errors).not.toMatch(/needs at least two published practice items/i);
    expect(errors).toMatch(/thales-missing-length-1.*accept.*at least one/i);
  });

  it("counts practice across folders and resolves a stage skill from another course", () => {
    const { root, exercises } = makeContentDirectory();
    const secondCourse = {
      ...course,
      id: "1re-maths",
      topics: [{ id: "functions", title: "Fonctions" }],
    };
    const sharedSkill = {
      ...skill,
      id: "shared-skill",
      courseIds: ["1re-maths"],
      topicIds: ["functions"],
    };
    const firstSharedPractice: Record<string, unknown> = {
      ...exercises[0]!,
      stages: (exercises[0]!.stages as Array<Record<string, unknown>>).map((stage) => ({
        ...stage,
        skillId: "shared-skill",
      })),
    };
    const secondSharedPractice: Record<string, unknown> = {
      ...exercises[1]!,
      id: "shared-practice-2",
      stages: (exercises[1]!.stages as Array<Record<string, unknown>>).map((stage) => ({
        ...stage,
        skillId: "shared-skill",
      })),
    };
    writeFileSync(
      path.join(root, "courses.json"),
      JSON.stringify([course, secondCourse]),
    );
    writeFileSync(
      path.join(root, "skills", "3e-maths.json"),
      JSON.stringify([skill]),
    );
    writeFileSync(
      path.join(root, "skills", "1re-maths.json"),
      JSON.stringify([sharedSkill]),
    );
    mkdirSync(path.join(root, "exercises", "1re-maths"), { recursive: true });
    writeFileSync(
      path.join(root, "exercises", "3e-maths", `${String(firstSharedPractice.id)}.json`),
      JSON.stringify(firstSharedPractice),
    );
    writeFileSync(
      path.join(root, "exercises", "1re-maths", "shared-practice-2.json"),
      JSON.stringify(secondSharedPractice),
    );

    const catalogPath = path.join(root, "catalog.json");
    const catalog = JSON.parse(readFileSync(catalogPath, "utf8")) as {
      entries: Array<Record<string, unknown>>;
    };
    const firstEntry = catalog.entries.find(
      (entry) => entry.id === firstSharedPractice.id,
    )!;
    firstEntry.contentHash = contentHash(firstSharedPractice);
    catalog.entries.push(
      {
        id: secondCourse.id,
        version: secondCourse.version,
        status: "published",
        contentHash: contentHash(secondCourse),
      },
      {
        id: sharedSkill.id,
        version: sharedSkill.version,
        status: "published",
        contentHash: contentHash(sharedSkill),
      },
      {
        id: secondSharedPractice.id,
        version: secondSharedPractice.version,
        status: "published",
        contentHash: contentHash(secondSharedPractice),
      },
    );
    writeFileSync(catalogPath, JSON.stringify(catalog));

    expect(validateContentDirectory(root).errors).toEqual([]);
  });

  it("requires a retired skill replacement to be a published skill, not another entity", () => {
    const { root } = makeContentDirectory();
    const retiredSkill = addRetiredSkill(root, "retired-skill", "3e-maths");
    const catalogPath = path.join(root, "catalog.json");
    const catalog = JSON.parse(readFileSync(catalogPath, "utf8")) as {
      entries: Array<Record<string, unknown>>;
    };
    const entry = catalog.entries.find((item) => item.id === "retired-skill");
    catalog.entries.push({
      id: "retired-skill",
      version: retiredSkill.version,
      status: "retired",
      contentHash: contentHash(retiredSkill),
      replacedBy: "3e-maths",
    });
    writeFileSync(catalogPath, JSON.stringify(catalog));

    const errors = validateContentDirectory(root).errors.join("\n");

    expect(entry).toBeUndefined();
    expect(errors).toMatch(/retired-skill.*replacedBy.*published skill/i);
  });

  it("accepts a replacement that is a currently published skill in another course", () => {
    const { root } = makeContentDirectory();
    const retiredSkill = addRetiredSkill(root, "retired-skill", "thales-recognise");
    const catalogPath = path.join(root, "catalog.json");
    const catalog = JSON.parse(readFileSync(catalogPath, "utf8")) as {
      entries: Array<Record<string, unknown>>;
    };
    catalog.entries.push({
      id: "retired-skill",
      version: retiredSkill.version,
      status: "retired",
      contentHash: contentHash(retiredSkill),
      replacedBy: "thales-recognise",
    });
    writeFileSync(catalogPath, JSON.stringify(catalog));

    expect(validateContentDirectory(root).errors).toEqual([]);
  });

  it("rejects a pending-retired catalog skill as a replacement target", () => {
    const { root } = makeContentDirectory();
    const pendingTarget = { ...skill, status: "retired", version: 2 };
    const retiredSkill = {
      ...skill,
      id: "retired-skill",
      status: "retired",
      version: 2,
      replacedBy: pendingTarget.id,
    };
    writeFileSync(
      path.join(root, "skills", "3e-maths.json"),
      JSON.stringify([pendingTarget, retiredSkill]),
    );

    const errors = validateContentDirectory(root).errors.join("\n");

    expect(errors).toMatch(
      /retired-skill.*replacedBy.*thales-recognise.*must name a different published skill/i,
    );
    expect(errors).not.toMatch(
      /catalog item is still published but its working file is retired/i,
    );
  });

  it("accepts a pending higher-version retired skill update that points past its retired replacement", () => {
    const { root } = makeContentDirectory();
    const { skillPath, skills, retiredA } = makeRetiredReplacementChain(root);
    const updatedA = { ...retiredA, version: 3, replacedBy: "thales-recognise" };
    writeFileSync(
      skillPath,
      JSON.stringify(skills.map((current) => current.id === "retired-a" ? updatedA : current)),
    );

    expect(validateContentDirectory(root).errors).toEqual([]);
  });

  it("still rejects a pending retired skill update whose file points to a retired skill", () => {
    const { root } = makeContentDirectory();
    const { skillPath, skills, retiredA } = makeRetiredReplacementChain(root);
    const updatedA = { ...retiredA, version: 3 };
    writeFileSync(
      skillPath,
      JSON.stringify(skills.map((current) => current.id === "retired-a" ? updatedA : current)),
    );

    expect(validateContentDirectory(root).errors.join("\n")).toMatch(
      /skills\/3e-maths\.json.*retired-a.*replacement "retired-b".*published skill/i,
    );
  });

  it.each([
    {
      label: "content changes at the catalog version",
      version: 2,
      title: "Retired skill with changed content",
      expected: /retired-a.*retired file version and content hash must match/i,
    },
    {
      label: "the file version decreases",
      version: 1,
      title: skill.title,
      expected: /retired-a.*version cannot decrease below catalog version 2/i,
    },
  ])("rejects a retired skill update when $label", ({ version, title, expected }) => {
    const { root } = makeContentDirectory();
    const { skillPath, skills, retiredA } = makeRetiredReplacementChain(root);
    const invalidA = { ...retiredA, version, title };
    writeFileSync(
      skillPath,
      JSON.stringify(skills.map((current) => current.id === "retired-a" ? invalidA : current)),
    );

    expect(validateContentDirectory(root).errors.join("\n")).toMatch(expected);
  });

  it("rejects an unchanged retired skill file that still forms a replacement chain", () => {
    const { root } = makeContentDirectory();
    const retiredSkill = addRetiredSkill(root, "retired-skill", "intermediate-skill");
    const intermediateSkill = addRetiredSkill(root, "intermediate-skill", "thales-recognise");
    const catalogPath = path.join(root, "catalog.json");
    const catalog = JSON.parse(readFileSync(catalogPath, "utf8")) as {
      entries: Array<Record<string, unknown>>;
    };
    catalog.entries.push(
      {
        id: "retired-skill",
        version: retiredSkill.version,
        status: "retired",
        contentHash: contentHash(retiredSkill),
        replacedBy: "intermediate-skill",
      },
      {
        id: "intermediate-skill",
        version: intermediateSkill.version,
        status: "retired",
        contentHash: contentHash(intermediateSkill),
        replacedBy: "thales-recognise",
      },
    );
    writeFileSync(catalogPath, JSON.stringify(catalog));

    const errors = validateContentDirectory(root).errors.join("\n");

    expect(errors).toMatch(/retired-skill.*replacedBy.*published skill/i);
    expect(errors).toMatch(/intermediate-skill.*replacement chains are not allowed/i);
  });
});
