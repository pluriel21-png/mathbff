import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CatalogSchema } from "../src/schemas.ts";
import { validateContentDirectory } from "../src/directory-validator.ts";
import { hashContent, validateCatalogTransition, validateCoursePack } from "../src/validator.ts";

const repositoryRoot = fileURLToPath(new URL("../../../", import.meta.url));

function parseArguments(args) {
  let contentDirectory;
  let outputDirectory;
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === "--out") {
      if (outputDirectory !== undefined || !args[index + 1] || args[index + 1].startsWith("--")) {
        throw new Error("Usage: content:pack [content-directory] [--out <directory>].");
      }
      outputDirectory = path.resolve(process.cwd(), args[index + 1]);
      index += 1;
    } else if (argument.startsWith("--") || contentDirectory !== undefined) {
      throw new Error("Usage: content:pack [content-directory] [--out <directory>].");
    } else {
      contentDirectory = path.resolve(process.cwd(), argument);
    }
  }
  return {
    contentDirectory: contentDirectory ?? path.join(repositoryRoot, "content"),
    outputDirectory: outputDirectory ?? path.join(repositoryRoot, "dist/packs"),
  };
}

function readJson(file) {
  return JSON.parse(readFileSync(file, "utf8"));
}

function listJsonFiles(directory) {
  if (!existsSync(directory)) return [];
  return readdirSync(directory, { withFileTypes: true })
    .sort((left, right) => left.name < right.name ? -1 : left.name > right.name ? 1 : 0)
    .flatMap((entry) => {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) return listJsonFiles(file);
      return entry.isFile() && entry.name.endsWith(".json") ? [file] : [];
    });
}

function readAuthoredContent(directory) {
  const courses = readJson(path.join(directory, "courses.json"));
  const skills = listJsonFiles(path.join(directory, "skills"))
    .flatMap((file) => readJson(file));
  const exerciseFiles = listJsonFiles(path.join(directory, "exercises"));
  const exercises = exerciseFiles.map((file) => ({
    courseId: path.relative(directory, file).split(path.sep)[1],
    value: readJson(file),
  }));
  return { courses, skills, exercises };
}

function itemCatalogEntry(item) {
  const entry = {
    id: item.id,
    version: item.version,
    status: item.status,
    contentHash: hashContent(item),
  };
  if (item.status === "retired" && typeof item.replacedBy === "string") {
    entry.replacedBy = item.replacedBy;
  }
  return entry;
}

function tombstoneFor(item) {
  return {
    schemaVersion: 1,
    id: item.id,
    version: item.version,
    status: "retired",
    ...(typeof item.replacedBy === "string" ? { replacedBy: item.replacedBy } : {}),
  };
}

function packContent(pack) {
  const content = { ...pack };
  delete content.version;
  return content;
}

function containsParallelMarks(value) {
  if (Array.isArray(value)) return value.some(containsParallelMarks);
  if (value === null || typeof value !== "object") return false;
  return value.kind === "parallelMarks" || Object.values(value).some(containsParallelMarks);
}

function temporaryFile(destination) {
  return `${destination}.${randomUUID()}.tmp`;
}

function stageFile(destination, text) {
  const temporary = temporaryFile(destination);
  try {
    writeFileSync(temporary, text, { flag: "wx" });
    return { destination, temporary };
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
}

function commitStagedFiles(staged, newPackDestinations) {
  const installedPacks = [];
  try {
    for (const file of staged) {
      if (newPackDestinations.has(file.destination) && existsSync(file.destination)) {
        throw new Error(`Pack file "${file.destination}" appeared during the build; refusing to overwrite it.`);
      }
      renameSync(file.temporary, file.destination);
      if (newPackDestinations.has(file.destination)) installedPacks.push(file.destination);
    }
  } catch (error) {
    for (const file of installedPacks) rmSync(file, { force: true });
    throw error;
  } finally {
    for (const file of staged) rmSync(file.temporary, { force: true });
  }
}

function previousPackFor(outputDirectory, courseId, entry) {
  if (!entry) return undefined;
  const file = path.join(outputDirectory, `course-${courseId}-${entry.version}.json`);
  if (!existsSync(file)) return undefined;
  const previous = readJson(file);
  if (containsParallelMarks(previous)) {
    throw new Error(
      `Previous local test pack "${file}" was built with the removed figure kind "parallelMarks"; delete that file and run content:pack again.`,
    );
  }
  const actualHash = hashContent(packContent(previous));
  if (actualHash !== entry.contentHash) {
    throw new Error(
      `Previous pack "${file}" does not match its catalog contentHash; restore the matching local pack before rebuilding.`,
    );
  }
  return previous;
}

function validatePack(pack, oldCatalog, previousPack, content) {
  const validation = validateCoursePack(pack, oldCatalog, previousPack, {
    courses: content.courses,
    skills: content.skills,
    exercises: content.exercises,
  });
  if (!validation.valid) {
    throw new Error(validation.errors.join("\n"));
  }
}

function build() {
  const { contentDirectory, outputDirectory } = parseArguments(process.argv.slice(2));
  const directoryValidation = validateContentDirectory(contentDirectory);
  for (const notice of directoryValidation.notices) {
    console.warn(`Notice: ${notice}`);
  }
  if (!directoryValidation.valid) {
    for (const error of directoryValidation.errors) console.error(error);
    process.exitCode = 1;
    return;
  }

  const catalogPath = path.join(contentDirectory, "catalog.json");
  const originalCatalogText = readFileSync(catalogPath, "utf8");
  const catalogResult = CatalogSchema.safeParse(JSON.parse(originalCatalogText));
  if (!catalogResult.success) {
    for (const issue of catalogResult.error.issues) {
      console.error(`catalog.json ${issue.path.map(String).join(".")}: ${issue.message}`);
    }
    process.exitCode = 1;
    return;
  }

  const oldCatalog = catalogResult.data;
  const content = readAuthoredContent(contentDirectory);
  const entityById = new Map(oldCatalog.entries.map((entry) => [entry.id, entry]));
  const authoredEntities = [
    ...content.courses,
    ...content.skills,
    ...content.exercises.map(({ value }) => value),
  ];
  for (const item of authoredEntities) {
    if (item.status === "published" || item.status === "retired") {
      entityById.set(item.id, itemCatalogEntry(item));
    }
  }

  const packCatalogByCourse = new Map(oldCatalog.packs.map((entry) => [entry.courseId, entry]));
  const nextPacks = new Map(oldCatalog.packs.map((entry) => [entry.courseId, entry]));
  const outputFiles = [];
  const newPackDestinations = new Set();
  for (const course of content.courses.filter((item) => item.status === "published")) {
    const skills = content.skills
      .filter((skill) => skill.status === "published" && skill.courseIds.includes(course.id))
      .sort((left, right) => left.id < right.id ? -1 : left.id > right.id ? 1 : 0);
    const exercises = content.exercises
      .filter(({ courseId, value }) => courseId === course.id && value.status === "published")
      .map(({ value }) => value)
      .sort((left, right) => left.id < right.id ? -1 : left.id > right.id ? 1 : 0);
    const tombstones = [
      ...content.skills
        .filter((skill) => skill.status === "retired" && skill.courseIds.includes(course.id))
        .map(tombstoneFor),
      ...content.exercises
        .filter(({ courseId, value }) => courseId === course.id && value.status === "retired")
        .map(({ value }) => tombstoneFor(value)),
    ].sort((left, right) => left.id < right.id ? -1 : left.id > right.id ? 1 : 0);
    const base = { schemaVersion: 1, course, skills, exercises, tombstones };
    const contentHash = hashContent(base);
    const previousCatalogPack = packCatalogByCourse.get(course.id);
    const version = previousCatalogPack
      ? previousCatalogPack.version + (previousCatalogPack.contentHash === contentHash ? 0 : 1)
      : 1;
    const pack = { ...base, version };
    const previousPack = previousPackFor(outputDirectory, course.id, previousCatalogPack);
    validatePack(pack, oldCatalog, previousPack, directoryValidation.content);

    const outputFile = path.join(outputDirectory, `course-${course.id}-${version}.json`);
    if (existsSync(outputFile)) {
      const existing = readJson(outputFile);
      if (
        existing.version !== version ||
        hashContent(packContent(existing)) !== contentHash
      ) {
        throw new Error(
          `Pack file "${outputFile}" already exists with different content; the builder will not overwrite it.`,
        );
      }
    } else {
      outputFiles.push({
        destination: outputFile,
        text: `${JSON.stringify(pack, null, 2)}\n`,
      });
      newPackDestinations.add(outputFile);
    }
    nextPacks.set(course.id, { courseId: course.id, version, contentHash });
  }

  const nextCatalog = {
    schemaVersion: 1,
    entries: [...entityById.values()],
    packs: [...nextPacks.values()],
  };
  const catalogTransition = validateCatalogTransition(nextCatalog, oldCatalog);
  if (!catalogTransition.valid) {
    throw new Error(catalogTransition.errors.join("\n"));
  }

  const nextCatalogText = `${JSON.stringify(nextCatalog, null, 2)}\n`;
  const catalogChanged = nextCatalogText !== originalCatalogText;
  const outputDirectoryExisted = existsSync(outputDirectory);
  mkdirSync(outputDirectory, { recursive: true });
  const staged = [];
  try {
    for (const file of outputFiles) {
      staged.push(stageFile(file.destination, file.text));
    }
    if (catalogChanged) {
      staged.push(stageFile(catalogPath, nextCatalogText));
    }
    commitStagedFiles(staged, newPackDestinations);
  } catch (error) {
    for (const file of staged) rmSync(file.temporary, { force: true });
    if (!outputDirectoryExisted) rmSync(outputDirectory, { recursive: true, force: true });
    throw error;
  }

  for (const file of outputFiles) console.log(`Wrote ${file.destination}`);
  if (catalogChanged) console.log(`Updated ${catalogPath}`);
  if (outputFiles.length === 0 && !catalogChanged) {
    console.log("No files changed; the catalog and local pack are up to date.");
  }
  console.log("Local test pack only — not a production release.");
}

try {
  build();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
