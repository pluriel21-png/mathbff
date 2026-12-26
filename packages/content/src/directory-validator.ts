import { execFileSync } from "node:child_process";
import {
  existsSync,
  lstatSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
} from "node:fs";
import path from "node:path";
import {
  CatalogSchema,
  CoursesSchema,
  CourseSchema,
  SkillsSchema,
  SkillSchema,
  GuidedSlotsExerciseSchema,
  type Course,
  type ContentCatalog,
  type GuidedSlotsExercise,
  type Skill,
} from "./schemas.ts";
import {
  figureSchemaFix,
  hashContent,
  validateCoursePackWithDiagnostics,
  type StructuredValidationError,
  type ValidationResult,
} from "./validator.ts";

export type ValidatedContentDirectory = {
  courses: Course[];
  skills: Skill[];
  exercises: GuidedSlotsExercise[];
};

export type ContentDirectoryValidationResult =
  | {
      valid: true;
      errors: [];
      content: ValidatedContentDirectory;
      notices: string[];
      diagnostics: StructuredValidationError[];
    }
  | {
      valid: false;
      errors: string[];
      notices: string[];
      diagnostics: StructuredValidationError[];
    };

type EntityKind = "course" | "topic" | "skill" | "exercise";
type LocatedEntity = {
  id: string;
  kind: EntityKind;
  file: string;
  value: Record<string, unknown>;
  rawValue?: unknown;
};
type ContentIssue = {
  entityId?: string;
  field: string;
  message: string;
  fix: string;
};
type CatalogHistorySnapshot = { blobId: string; catalog: ContentCatalog };
type HistoricalItemKind = "course" | "skill" | "exercise";
type ContentHistory = {
  catalogs: CatalogHistorySnapshot[];
  catalogIds: Set<string>;
  publishedOrRetiredIds: Set<string>;
  retiredIds: Set<string>;
  itemKinds: Map<string, Set<HistoricalItemKind>>;
};
type HistoricalFileKind = "catalog" | "courses" | "skill" | "exercise";

const emptyContentHistory = (): ContentHistory => ({
  catalogs: [],
  catalogIds: new Set(),
  publishedOrRetiredIds: new Set(),
  retiredIds: new Set(),
  itemKinds: new Map(),
});

const gitNotice =
  "Git deletion history was not checked because this content directory is not in a Git repository or Git is unavailable.";

function gitText(repository: string, args: string[]): string {
  return execFileSync("git", ["-C", repository, ...args], {
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function gitBuffer(repository: string, args: string[], input?: Buffer): Buffer {
  return execFileSync("git", ["-C", repository, ...args], {
    ...(input ? { input } : {}),
    maxBuffer: 128 * 1024 * 1024,
    stdio: ["pipe", "pipe", "pipe"],
  });
}

function historicalPathKind(file: string, contentPath: string): HistoricalFileKind | undefined {
  const prefix = contentPath === "." ? "" : `${contentPath}/`;
  if (!file.startsWith(prefix)) return undefined;
  const relative = file.slice(prefix.length);
  if (relative === "catalog.json") return "catalog";
  if (relative === "courses.json") return "courses";
  if (/^skills\/[^/]+\.json$/.test(relative)) return "skill";
  if (/^exercises\/.+\.json$/.test(relative)) return "exercise";
  return undefined;
}

function addHistoricalBlob(
  blobs: Map<string, Set<string>>,
  blobId: string,
  file: string,
): void {
  if (/^0+$/.test(blobId)) return;
  const files = blobs.get(blobId) ?? new Set<string>();
  files.add(file);
  blobs.set(blobId, files);
}

function readHistoricalBlobs(
  repository: string,
  contentPath: string,
  notices: string[],
): Map<string, Set<string>> | undefined {
  const prefix = contentPath === "." ? "" : `${contentPath}/`;
  let rawLog: Buffer;
  try {
    rawLog = gitBuffer(repository, [
      "log",
      "--full-history",
      "--root",
      "-m",
      "--raw",
      "--no-abbrev",
      "-z",
      "--format=%x1e%H",
      "HEAD",
      "--",
      `:(glob)${prefix}catalog.json`,
      `:(glob)${prefix}courses.json`,
      `:(glob)${prefix}skills/*.json`,
      `:(glob)${prefix}exercises/**/*.json`,
    ]);
  } catch {
    notices.push("Git deletion history was not fully checked because committed content history could not be read.");
    return undefined;
  }

  const blobs = new Map<string, Set<string>>();
  const sections = rawLog.toString("utf8").split("\x1e");
  for (const section of sections) {
    if (!section) continue;
    const fields = section.split("\0");
    for (let index = 1; index + 1 < fields.length; ) {
      const metadata = fields[index]?.trim();
      const match = metadata?.match(
        /^:([0-7]{6}) ([0-7]{6}) ([a-f0-9]{40,64}) ([a-f0-9]{40,64}) ([A-Z]\d*)$/,
      );
      if (!match) {
        index += 1;
        continue;
      }

      const status = match[5]!;
      const pathCount = status.startsWith("R") || status.startsWith("C") ? 2 : 1;
      const changedPaths = fields.slice(index + 1, index + 1 + pathCount);
      if (changedPaths.length < pathCount) break;

      const mappedPaths = changedPaths.map((file) => ({
        file,
        kind: historicalPathKind(file, contentPath),
      }));
      const relevantPath = mappedPaths.find((entry) => entry.kind !== undefined);
      const paths = mappedPaths.map((entry) => ({
        file: entry.kind !== undefined ? entry.file : relevantPath?.file,
        kind: entry.kind ?? relevantPath?.kind,
      }));
      const oldBlob = match[3]!;
      const newBlob = match[4]!;
      if (status.startsWith("A")) {
        if (paths[0]?.kind) addHistoricalBlob(blobs, newBlob, paths[0].file!);
      } else if (status.startsWith("D")) {
        if (paths[0]?.kind) addHistoricalBlob(blobs, oldBlob, paths[0].file!);
      } else if (pathCount === 2) {
        if (paths[0]?.kind) addHistoricalBlob(blobs, oldBlob, paths[0].file!);
        if (paths[1]?.kind) addHistoricalBlob(blobs, newBlob, paths[1].file!);
      } else if (paths[0]?.kind) {
        addHistoricalBlob(blobs, oldBlob, paths[0].file!);
        addHistoricalBlob(blobs, newBlob, paths[0].file!);
      }
      index += pathCount + 1;
    }
  }
  return blobs;
}

function readBlobBatch(
  repository: string,
  blobIds: readonly string[],
  notices: string[],
): Map<string, string> | undefined {
  if (blobIds.length === 0) return new Map();
  let output: Buffer;
  try {
    output = gitBuffer(
      repository,
      ["cat-file", "--batch"],
      Buffer.from(`${blobIds.join("\n")}\n`, "utf8"),
    );
  } catch {
    notices.push("Git deletion history was not fully checked because committed content blobs could not be read.");
    return undefined;
  }

  const contents = new Map<string, string>();
  let offset = 0;
  while (offset < output.length) {
    const headerEnd = output.indexOf(10, offset);
    if (headerEnd < 0) break;
    const header = output.toString("utf8", offset, headerEnd);
    offset = headerEnd + 1;
    const parts = header.split(" ");
    const blobId = parts[0]!;
    if (parts[1] === "missing") {
      continue;
    }
    const size = Number(parts[2]);
    if (parts[1] !== "blob" || !Number.isSafeInteger(size) || size < 0 || offset + size >= output.length) {
      notices.push("Git deletion history was not fully checked because a committed content blob was malformed.");
      return undefined;
    }
    contents.set(blobId, output.toString("utf8", offset, offset + size));
    offset += size + 1;
  }
  return contents;
}

function topLevelObjectSources(source: string): string[] {
  const objects: string[] = [];
  let depth = 0;
  let start = -1;
  let cursor = 0;
  while (cursor < source.length) {
    const character = source[cursor]!;
    if (character === '"') {
      cursor += 1;
      while (cursor < source.length) {
        if (source[cursor] === "\\") {
          cursor += 2;
        } else if (source[cursor] === '"') {
          cursor += 1;
          break;
        } else {
          cursor += 1;
        }
      }
      continue;
    }
    if (character === "{") {
      if (depth === 0) start = cursor;
      depth += 1;
    } else if (character === "}" && depth > 0) {
      depth -= 1;
      if (depth === 0 && start >= 0) {
        objects.push(source.slice(start, cursor + 1));
        start = -1;
      }
    }
    cursor += 1;
  }
  if (start >= 0) objects.push(source.slice(start));
  return objects;
}

function directStringField(objectSource: string, fieldName: string): string | undefined {
  let depth = 0;
  let cursor = 0;
  while (cursor < objectSource.length) {
    if (objectSource[cursor] === '"') {
      const keyStart = cursor;
      cursor += 1;
      while (cursor < objectSource.length) {
        if (objectSource[cursor] === "\\") {
          cursor += 2;
        } else if (objectSource[cursor] === '"') {
          cursor += 1;
          break;
        } else {
          cursor += 1;
        }
      }
      if (depth !== 1) continue;
      let key: unknown;
      try {
        key = JSON.parse(objectSource.slice(keyStart, cursor)) as unknown;
      } catch {
        continue;
      }
      let valueStart = cursor;
      while (/\s/.test(objectSource[valueStart] ?? "")) valueStart += 1;
      if (objectSource[valueStart] !== ":") continue;
      valueStart += 1;
      while (/\s/.test(objectSource[valueStart] ?? "")) valueStart += 1;
      if (key !== fieldName || objectSource[valueStart] !== '"') continue;
      let valueEnd = valueStart + 1;
      while (valueEnd < objectSource.length) {
        if (objectSource[valueEnd] === "\\") {
          valueEnd += 2;
        } else if (objectSource[valueEnd] === '"') {
          valueEnd += 1;
          break;
        } else {
          valueEnd += 1;
        }
      }
      try {
        const value: unknown = JSON.parse(objectSource.slice(valueStart, valueEnd));
        return typeof value === "string" ? value : undefined;
      } catch {
        return undefined;
      }
    }
    if (objectSource[cursor] === "{") depth += 1;
    else if (objectSource[cursor] === "}") depth -= 1;
    cursor += 1;
  }
  return undefined;
}

function historicalRecords(source: string, parsed: unknown): unknown[] {
  if (Array.isArray(parsed)) return parsed;
  if (parsed !== null && typeof parsed === "object") return [parsed];
  return topLevelObjectSources(source).map((record) => {
    try {
      return JSON.parse(record) as unknown;
    } catch {
      return record;
    }
  });
}

function historicalRecordField(record: unknown, source: string, field: string): string | undefined {
  if (record !== null && typeof record === "object" && field in record) {
    const value: unknown = record[field as keyof typeof record];
    return typeof value === "string" ? value : undefined;
  }
  return directStringField(source, field);
}

function withoutLegacyParallelMarks(input: unknown): unknown {
  if (
    input === null ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    !("figure" in input)
  ) return input;
  const figure = input.figure;
  if (
    figure === null ||
    typeof figure !== "object" ||
    Array.isArray(figure) ||
    !("elements" in figure)
  ) return input;
  const elements = figure.elements;
  if (!Array.isArray(elements) || !elements.some(
    (element: unknown) =>
      element !== null &&
      typeof element === "object" &&
      "kind" in element &&
      element.kind === "parallelMarks",
  )) return input;
  return {
    ...input,
    figure: {
      ...figure,
      elements: elements.filter(
        (element: unknown) =>
          element === null ||
          typeof element !== "object" ||
          !("kind" in element) ||
          element.kind !== "parallelMarks",
      ),
    },
  };
}

function warnUnreadableHistoryFile(notices: string[], file: string, blobId: string): void {
  notices.push(
    `Committed content file "${file}" at blob ${blobId.slice(0, 12)} cannot be read using the current format; IDs found in it are still checked.`,
  );
}

function recordHistoricalItem(
  history: ContentHistory,
  id: string,
  kind: HistoricalItemKind,
  status: string | undefined,
): void {
  const kinds = history.itemKinds.get(id) ?? new Set<HistoricalItemKind>();
  kinds.add(kind);
  history.itemKinds.set(id, kinds);
  if (status === "draft") return;
  history.publishedOrRetiredIds.add(id);
  if (status === "retired") history.retiredIds.add(id);
}

function readContentHistory(
  contentDirectory: string,
  notices: string[],
): ContentHistory {
  const history = emptyContentHistory();
  let repository: string;
  try {
    repository = gitText(contentDirectory, ["rev-parse", "--show-toplevel"]);
  } catch {
    notices.push(gitNotice);
    return history;
  }
  repository = realpathSync(repository);

  try {
    gitText(repository, ["rev-parse", "--verify", "HEAD"]);
  } catch {
    return history;
  }

  try {
    if (gitText(repository, ["rev-parse", "--is-shallow-repository"]) === "true") {
      notices.push("Git deletion history was not fully checked because the repository is shallow.");
    }
  } catch {
    notices.push("Git deletion history was not fully checked because repository metadata could not be read.");
    return history;
  }

  const contentPath =
    path.relative(repository, realpathSync(contentDirectory)).split(path.sep).join("/") || ".";
  if (contentPath === ".." || contentPath.startsWith("../")) {
    notices.push("Git deletion history was not checked because the content directory is outside its Git repository.");
    return history;
  }
  const blobs = readHistoricalBlobs(repository, contentPath, notices);
  if (!blobs) return history;
  const blobContents = readBlobBatch(repository, [...blobs.keys()], notices);
  if (!blobContents) return history;

  const warned = new Set<string>();
  for (const [blobId, files] of blobs) {
    const source = blobContents.get(blobId);
    for (const file of files) {
      const kind = historicalPathKind(file, contentPath);
      if (!kind) continue;
      if (source === undefined) {
        warnUnreadableHistoryFile(notices, file, blobId);
        if (kind === "exercise") {
          const exerciseId = path.posix.basename(file, ".json");
          if (exerciseId) history.publishedOrRetiredIds.add(exerciseId);
        }
        continue;
      }

      let input: unknown;
      let readableJson = true;
      try {
        input = JSON.parse(source) as unknown;
      } catch {
        readableJson = false;
      }

      if (kind === "catalog") {
        const historicalCatalog =
          readableJson &&
          input !== null &&
          typeof input === "object" &&
          "schemaVersion" in input &&
          "entries" in input &&
          !("packs" in input)
            ? { ...input, packs: [] }
            : input;
        const parsedCatalog = readableJson
          ? CatalogSchema.safeParse(historicalCatalog)
          : undefined;
        if (parsedCatalog?.success) {
          history.catalogs.push({ blobId, catalog: parsedCatalog.data });
        } else {
          const warningKey = `${file}:${blobId}`;
          if (!warned.has(warningKey)) {
            warned.add(warningKey);
            warnUnreadableHistoryFile(notices, file, blobId);
          }
        }
        const entries =
          input !== null && typeof input === "object" && "entries" in input &&
          Array.isArray(input.entries)
            ? input.entries
            : undefined;
        for (const entry of entries ?? []) {
          const id = objectId(entry);
          if (!id) continue;
          history.catalogIds.add(id);
          if (
            entry !== null &&
            typeof entry === "object" &&
            "status" in entry &&
            entry.status === "retired"
          ) {
            history.retiredIds.add(id);
          }
        }
        if (!readableJson || entries === undefined) {
          for (const id of source.matchAll(/"id"\s*:\s*"([^"]+)"/g)) {
            if (id[1]) history.catalogIds.add(id[1]);
          }
        }
        continue;
      }

      const records = historicalRecords(source, readableJson ? input : undefined);
      let fileSchemaValid = readableJson;
      if (kind === "courses" && (!Array.isArray(input) || !CoursesSchema.safeParse(input).success)) {
        fileSchemaValid = false;
      }
      if (kind === "skill" && (!Array.isArray(input) || !SkillsSchema.safeParse(input).success)) {
        fileSchemaValid = false;
      }
      if (kind === "exercise" && !GuidedSlotsExerciseSchema.safeParse(input).success) {
        fileSchemaValid = false;
      }
      if (!fileSchemaValid && readableJson && kind === "exercise") {
        const compatibleInput = withoutLegacyParallelMarks(input);
        if (compatibleInput !== input) {
          fileSchemaValid = GuidedSlotsExerciseSchema.safeParse(compatibleInput).success;
        }
      }
      if (
        !fileSchemaValid
      ) {
        const warningKey = `${file}:${blobId}`;
        if (!warned.has(warningKey)) {
          warned.add(warningKey);
          warnUnreadableHistoryFile(notices, file, blobId);
        }
      }

      if (kind === "exercise") {
        const id = path.posix.basename(file, ".json");
        const status = historicalRecordField(records[0], typeof records[0] === "string" ? records[0] : source, "status");
        if (id) recordHistoricalItem(history, id, "exercise", status);
        continue;
      }

      for (const record of records) {
        const recordSource = typeof record === "string" ? record : source;
        const id = historicalRecordField(record, recordSource, "id");
        if (!id) continue;
        const status = historicalRecordField(record, recordSource, "status");
        recordHistoricalItem(history, id, kind === "courses" ? "course" : "skill", status);
      }
    }
  }
  for (const id of history.catalogIds) history.publishedOrRetiredIds.add(id);
  return history;
}

function validateCatalogHistory(
  history: readonly CatalogHistorySnapshot[],
  currentCatalog: ContentCatalog | undefined,
  errors: string[],
  diagnostics: StructuredValidationError[],
): void {
  if (!currentCatalog || history.length === 0) return;

  const historicalEntries = new Map<string, ContentCatalog["entries"]>();
  for (const snapshot of history) {
    for (const entry of snapshot.catalog.entries) {
      const entries = historicalEntries.get(entry.id) ?? [];
      entries.push(entry);
      historicalEntries.set(entry.id, entries);
    }
  }
  const currentEntries = new Map(currentCatalog.entries.map((entry) => [entry.id, entry]));

  for (const [id, previousEntries] of historicalEntries) {
    if (!currentEntries.has(id)) {
      addIssue(
        errors,
        diagnostics,
        {
          entityId: id,
          field: "id",
          message: "a committed catalog ID is missing from the current catalog.",
          fix: "restore its catalog entry and working file with status retired and a higher version.",
        },
        "catalog.json",
      );
    }
    const current = currentEntries.get(id);
    if (!current) continue;
    if (current.status === "published" && previousEntries.some((entry) => entry.status === "retired")) {
      addIssue(
        errors,
        diagnostics,
        {
          entityId: id,
          field: "status",
          message: "a committed retired ID cannot return to published status.",
          fix: "keep this ID retired and assign a new ID to different or replacement content.",
        },
        "catalog.json",
      );
    }
    const highestVersion = Math.max(...previousEntries.map((entry) => entry.version));
    if (current.version < highestVersion) {
      addIssue(
        errors,
        diagnostics,
        {
          entityId: id,
          field: "version",
          message: `catalog version cannot decrease below committed version ${highestVersion}.`,
          fix: `restore the committed state or increase the version above ${highestVersion}.`,
        },
        "catalog.json",
      );
    } else if (
      current.version === highestVersion &&
      !previousEntries.some(
        (entry) =>
          entry.version === current.version &&
          entry.status === current.status &&
          entry.contentHash === current.contentHash &&
          (entry.status === "retired" ? entry.replacedBy : undefined) ===
            (current.status === "retired" ? current.replacedBy : undefined),
      )
    ) {
      addIssue(
        errors,
        diagnostics,
        {
          entityId: id,
          field: "version",
          message: `changed catalog item must increase version above committed version ${highestVersion}.`,
          fix: `increase the item and catalog version to ${highestVersion + 1} or higher.`,
        },
        "catalog.json",
      );
    }
  }

  const historicalPacks = new Map<string, ContentCatalog["packs"]>();
  for (const snapshot of history) {
    for (const pack of snapshot.catalog.packs) {
      const versions = historicalPacks.get(pack.courseId) ?? [];
      versions.push(pack);
      historicalPacks.set(pack.courseId, versions);
    }
  }
  const currentPacks = new Map(currentCatalog.packs.map((pack) => [pack.courseId, pack]));
  for (const [courseId, previousPacks] of historicalPacks) {
    const current = currentPacks.get(courseId);
    if (!current) {
      addIssue(
        errors,
        diagnostics,
        {
          entityId: courseId,
          field: "packs",
          message: "a committed course pack catalog entry is missing.",
          fix: "restore its last courseId, version and contentHash entry.",
        },
        "catalog.json",
      );
      continue;
    }
    const highestVersion = Math.max(...previousPacks.map((pack) => pack.version));
    const latestVersions = previousPacks.filter((pack) => pack.version === highestVersion);
    if (current.version < highestVersion) {
      addIssue(
        errors,
        diagnostics,
        {
          entityId: courseId,
          field: "packs.version",
          message: `course pack version cannot decrease below committed version ${highestVersion}.`,
          fix: "restore the committed pack version or build from a newer content state.",
        },
        "catalog.json",
      );
    } else if (
      current.version === highestVersion &&
      !latestVersions.some((pack) => pack.contentHash === current.contentHash)
    ) {
      addIssue(
        errors,
        diagnostics,
        {
          entityId: courseId,
          field: "packs.contentHash",
          message: `changed course pack must increase version above committed version ${highestVersion}.`,
          fix: `increase the pack version to ${highestVersion + 1} or restore its committed content hash.`,
        },
        "catalog.json",
      );
    } else if (
      current.version > highestVersion &&
      latestVersions.some((pack) => pack.contentHash === current.contentHash)
    ) {
      addIssue(
        errors,
        diagnostics,
        {
          entityId: courseId,
          field: "packs.version",
          message: "course pack version may increase only when pack content changes.",
          fix: "restore the highest version for unchanged content or change pack content before increasing it.",
        },
        "catalog.json",
      );
    }
  }
}

function validateCommittedContentHistory(
  history: ContentHistory,
  allIds: Map<string, LocatedEntity>,
  currentExerciseFileIds: ReadonlySet<string>,
  failedEntities: Map<string, Set<EntityKind>>,
  unreadableSections: Set<string>,
  errors: string[],
  diagnostics: StructuredValidationError[],
): void {
  for (const id of history.publishedOrRetiredIds) {
    const current = allIds.get(id);
    const itemKinds = history.itemKinds.get(id);
    const unreadableKind =
      itemKinds === undefined
        ? unreadableSections.size > 0
        : [...itemKinds].some((kind) =>
            unreadableSections.has(
              kind === "course" ? "courses" : kind === "skill" ? "skills" : "exercises",
            ),
          );
    const fileExists =
      current !== undefined ||
      failedEntities.has(id) ||
      currentExerciseFileIds.has(id);
    if (!fileExists && !unreadableKind) {
      const wasCataloged = history.catalogIds.has(id);
      addIssue(
        errors,
        diagnostics,
        {
          entityId: id,
          field: "id",
          message: wasCataloged
            ? "a committed catalog ID is missing from working content."
            : `committed published or retired item "${id}" is missing from working files.`,
          fix: wasCataloged
            ? "restore the item and its catalog entry with status retired and a higher version."
            : "restore it with its original ID as published or retired; moving it to another content file is allowed.",
        },
        "Git history",
      );
    }

    if (history.catalogIds.has(id) && current?.value.status === "draft") {
      addIssue(
        errors,
        diagnostics,
        {
          entityId: id,
          field: "status",
          message: `committed catalog ID "${id}" must remain published or retired, not draft.`,
          fix: "keep the cataloged item published with a higher version or retire it with a higher version.",
        },
        current.file,
      );
    }
    if (history.retiredIds.has(id) && current?.value.status === "published") {
      addIssue(
        errors,
        diagnostics,
        {
          entityId: id,
          field: "status",
          message: `committed retired ID "${id}" cannot return to published status.`,
          fix: "keep this ID retired and assign a new ID to different or replacement content.",
        },
        current.file,
      );
    }
  }
}

function pathText(parts: PropertyKey[]): string {
  return parts.length === 0 ? "Content" : parts.map(String).join(".");
}

function objectId(value: unknown): string | undefined {
  if (value !== null && typeof value === "object" && "id" in value && typeof value.id === "string") {
    return value.id;
  }
  return undefined;
}

function addIssue(
  errors: string[],
  diagnostics: StructuredValidationError[],
  issue: ContentIssue,
  file = "content",
): void {
  const entityId = issue.entityId ?? "";
  diagnostics.push({ entityId, field: issue.field, message: issue.message, fix: issue.fix });
  errors.push(
    `${file}${entityId ? ` item "${entityId}"` : ""} field "${issue.field}": ${issue.message} Fix: ${issue.fix}`,
  );
}

function schemaFix(message: string): string {
  if (/unrecognized key.*replacedBy/i.test(message)) {
    return "remove replacedBy; it is allowed only on a retired skill.";
  }
  if (/unrecognized key/i.test(message)) return "remove the undocumented field.";
  if (/lowercase kebab-case entity ID/i.test(message)) {
    return "use a lowercase kebab-case course ID such as 3e-maths.";
  }
  if (/pack version must be a positive integer/i.test(message)) {
    return "set the pack version to a positive integer greater than zero.";
  }
  if (/expected array/i.test(message)) return "provide an array with the required items.";
  if (/expected number/i.test(message)) return "use a positive integer.";
  if (/expected string/i.test(message)) return "provide a non-empty string.";
  if (/sha-256 hex digest/i.test(message)) return "use the lowercase 64-character SHA-256 hash of the pack content.";
  return "correct this field to match its schema.";
}

function reportSchemaIssues(
  errors: string[],
  diagnostics: StructuredValidationError[],
  file: string,
  id: string | undefined,
  issues: readonly { path: PropertyKey[]; message: string }[],
  rawValue?: unknown,
): void {
  for (const issue of issues) {
    const figure = rawValue !== null && typeof rawValue === "object" && "figure" in rawValue
      ? rawValue.figure
      : undefined;
    const elements = figure !== null && typeof figure === "object" && "elements" in figure
      ? figure.elements
      : undefined;
    const elementIndex = issue.path[0] === "figure" &&
      issue.path[1] === "elements" &&
      typeof issue.path[2] === "number"
      ? issue.path[2]
      : undefined;
    const element = elementIndex !== undefined && Array.isArray(elements)
      ? elements[elementIndex]
      : undefined;
    const elementId = objectId(element);
    const elementFieldPath = elementIndex === undefined
      ? undefined
      : `figure.elements.${elementId ?? elementIndex}${issue.path.length > 3 ? `.${issue.path.slice(3).map(String).join(".")}` : ""}`;
    const field = elementFieldPath ??
      (issue.path[0] === "figure"
        ? issue.path.length === 1 ? "figure" : `figure.${pathText(issue.path.slice(1))}` :
        issue.path.length === 0 ? "schema" : pathText(issue.path));
    const fieldName = elementFieldPath ? String(issue.path.at(-1) ?? "element") : field;
    const message = elementId && id
      ? `Exercise "${id}" figure element "${elementId}" field "${fieldName}": ${issue.message}`
      : issue.message;
    addIssue(
      errors,
      diagnostics,
      {
        ...(id ? { entityId: id } : {}),
        field,
        message,
        fix: issue.path[0] === "figure"
          ? figureSchemaFix(
              field,
              issue.message,
              element && typeof element === "object" && "kind" in element
                ? String(element.kind)
                : undefined,
            )
          : schemaFix(issue.message),
      },
      file,
    );
  }
}

function markFailed(
  failed: Map<string, Set<EntityKind>>,
  id: string | undefined,
  kind: EntityKind,
): void {
  if (!id) return;
  const kinds = failed.get(id) ?? new Set<EntityKind>();
  kinds.add(kind);
  failed.set(id, kinds);
}

function loadJsonFile(
  root: string,
  relativeFile: string,
  errors: string[],
  diagnostics: StructuredValidationError[],
  required: boolean,
): unknown {
  const absoluteFile = path.join(root, relativeFile);
  try {
    return JSON.parse(readFileSync(absoluteFile, "utf8")) as unknown;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    const reason = error instanceof Error ? error.message : String(error);
    if (code === "ENOENT" && !required) return undefined;
    if (code === "ENOENT") {
      addIssue(
        errors,
        diagnostics,
        {
          field: "file",
          message: "required content file is missing.",
          fix: "create this JSON file.",
        },
        relativeFile,
      );
    } else if (error instanceof SyntaxError) {
      addIssue(
        errors,
        diagnostics,
        { field: "JSON", message: `cannot parse JSON (${reason}).`, fix: "repair the JSON syntax." },
        relativeFile,
      );
    } else {
      addIssue(
        errors,
        diagnostics,
        { field: "file", message: `cannot read this content file (${reason}).`, fix: "check the file and its permissions." },
        relativeFile,
      );
    }
    return undefined;
  }
}

function relativeName(root: string, absolute: string): string {
  return path.relative(root, absolute).split(path.sep).join("/");
}

function jsonFiles(
  root: string,
  relativeDirectory: string,
  errors: string[],
  diagnostics: StructuredValidationError[],
  unreadableSections: Set<string>,
): string[] {
  const directory = path.join(root, relativeDirectory);
  let directoryInfo;
  try {
    directoryInfo = lstatSync(directory);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    unreadableSections.add(relativeDirectory);
    addIssue(
      errors,
      diagnostics,
      {
        field: "file",
        message: `cannot inspect ${relativeDirectory} (${String(error)}).`,
        fix: "check the content folder and its permissions.",
      },
    );
    return [];
  }

  if (directoryInfo.isSymbolicLink()) {
    unreadableSections.add(relativeDirectory);
    let targetExists = false;
    try {
      statSync(directory);
      targetExists = true;
    } catch {
      // A dangling link is reported below as a filesystem validation error.
    }
    addIssue(
      errors,
      diagnostics,
      {
        field: "file",
        message: targetExists
          ? `${relativeDirectory} must not be a symbolic link.`
          : `${relativeDirectory} is a broken symbolic link.`,
        fix: `replace it with a real ${relativeDirectory} directory.`,
      },
    );
    return [];
  }
  if (!directoryInfo.isDirectory()) {
    unreadableSections.add(relativeDirectory);
    addIssue(
      errors,
      diagnostics,
      {
        field: "file",
        message: `${relativeDirectory} must be a directory.`,
        fix: `replace it with a ${relativeDirectory} directory.`,
      },
    );
    return [];
  }

  const files: string[] = [];
  const walk = (current: string) => {
    let entries;
    try {
      entries = readdirSync(current, { withFileTypes: true }).sort((left, right) =>
        left.name.localeCompare(right.name),
      );
    } catch (error) {
      unreadableSections.add(relativeDirectory);
      addIssue(
        errors,
        diagnostics,
        {
          field: "file",
          message: `cannot read ${relativeName(root, current)} (${String(error)}).`,
          fix: "check the content folder and its permissions.",
        },
      );
      return;
    }
    for (const entry of entries) {
      const absolute = path.join(current, entry.name);
      if (entry.isSymbolicLink()) {
        unreadableSections.add(relativeDirectory);
        let targetExists = false;
        try {
          statSync(absolute);
          targetExists = true;
        } catch {
          // A dangling link is reported below as a filesystem validation error.
        }
        addIssue(
          errors,
          diagnostics,
          {
            field: "file",
            message: targetExists
              ? `${relativeName(root, absolute)} is a symbolic link.`
              : `${relativeName(root, absolute)} is a broken symbolic link.`,
            fix: "replace the symbolic link with a regular content file or directory.",
          },
        );
      } else if (entry.isDirectory()) {
        walk(absolute);
      } else if (entry.isFile() && entry.name.endsWith(".json")) {
        files.push(absolute);
      }
    }
  };
  walk(directory);
  return files;
}

function formatSemanticError(
  issue: StructuredValidationError,
  entities: Map<string, LocatedEntity>,
): string {
  const entity = entities.get(issue.entityId);
  return `${entity?.file ?? "content"}${issue.entityId ? ` item "${issue.entityId}"` : ""} field "${issue.field}": ${issue.message} Fix: ${issue.fix}`;
}

function addDuplicateId(
  errors: string[],
  diagnostics: StructuredValidationError[],
  entity: LocatedEntity,
  previous: LocatedEntity,
): void {
  addIssue(
    errors,
    diagnostics,
    {
      entityId: entity.id,
      field: "id",
      message: `duplicate ID already used in ${previous.file}.`,
      fix: "assign a unique lowercase kebab-case ID.",
    },
    entity.file,
  );
}

export function validateContentDirectory(directory: string): ContentDirectoryValidationResult {
  const root = path.resolve(directory);
  const errors: string[] = [];
  const notices: string[] = [];
  const diagnostics: StructuredValidationError[] = [];
  let rootStats;
  try {
    rootStats = statSync(root);
  } catch (error) {
    addIssue(
      errors,
      diagnostics,
      {
        field: "directory",
        message: `Content directory "${root}" does not exist or cannot be read (${String(error)}).`,
        fix: "create it or pass the path to a readable content directory.",
      },
    );
    return { valid: false, errors, notices, diagnostics };
  }
  if (!rootStats.isDirectory()) {
    addIssue(
      errors,
      diagnostics,
      {
        field: "directory",
        message: `Content path "${root}" is not a directory.`,
        fix: "pass the path to a content directory.",
      },
    );
    return { valid: false, errors, notices, diagnostics };
  }

  for (const unsupported of ["flashcards", "dedicated", "profiles"]) {
    if (existsSync(path.join(root, unsupported))) {
      notices.push(`Ignoring unsupported content folder "${unsupported}/" in this validator slice.`);
    }
  }

  const unreadableSections = new Set<string>();
  const catalogRaw = loadJsonFile(root, "catalog.json", errors, diagnostics, true);
  const coursesRaw = loadJsonFile(root, "courses.json", errors, diagnostics, true);
  if (coursesRaw === undefined) unreadableSections.add("courses");
  const catalogParsed = catalogRaw === undefined ? undefined : CatalogSchema.safeParse(catalogRaw);
  if (catalogParsed && !catalogParsed.success) {
    for (const issue of catalogParsed.error.issues) {
      const section = issue.path[0];
      const entryIndex = typeof issue.path[1] === "number" ? issue.path[1] : -1;
      const catalogRecord =
        catalogRaw !== null && typeof catalogRaw === "object"
          ? catalogRaw as Record<string, unknown>
          : undefined;
      const rawCollection = typeof section === "string" ? catalogRecord?.[section] : undefined;
      const rawEntry = Array.isArray(rawCollection) && entryIndex >= 0
        ? rawCollection[entryIndex]
        : undefined;
      const rawEntryRecord = rawEntry !== null && typeof rawEntry === "object"
        ? rawEntry as Record<string, unknown>
        : undefined;
      const courseId = typeof rawEntryRecord?.courseId === "string"
        ? rawEntryRecord.courseId
        : undefined;
      if (section === "packs") {
        const fieldPath = issue.path.slice(entryIndex >= 0 ? 2 : 1);
        addIssue(
          errors,
          diagnostics,
          {
            ...(courseId ? { entityId: courseId } : {}),
            field: `packs${entryIndex >= 0 ? `.${entryIndex}` : ""}${fieldPath.length > 0 ? `.${pathText(fieldPath)}` : ""}`,
            message: issue.message,
            fix: schemaFix(issue.message),
          },
          "catalog.json",
        );
        continue;
      }
      reportSchemaIssues(errors, diagnostics, "catalog.json", objectId(rawEntry), [
        { path: entryIndex >= 0 ? issue.path.slice(2) : issue.path, message: issue.message },
      ]);
    }
  }
  const catalog = catalogParsed?.success ? catalogParsed.data : undefined;
  const contentHistory = readContentHistory(root, notices);

  const failedEntities = new Map<string, Set<EntityKind>>();
  const courses: Course[] = [];
  const courseFile = "courses.json";
  if (coursesRaw !== undefined) {
    if (!Array.isArray(coursesRaw)) {
      unreadableSections.add("courses");
      addIssue(
        errors,
        diagnostics,
        {
          field: "root",
          message: "expected a JSON array (format proposal).",
          fix: "wrap course records in an array.",
        },
        courseFile,
      );
    } else {
      const parsedArray = CoursesSchema.safeParse(coursesRaw);
      if (!parsedArray.success) {
        for (const issue of parsedArray.error.issues) {
          const row = coursesRaw[Number(issue.path[0])];
          reportSchemaIssues(errors, diagnostics, courseFile, objectId(row), [
            { path: issue.path.slice(1), message: issue.message },
          ]);
        }
      }
      coursesRaw.forEach((rawCourse, index) => {
        const parsed = CourseSchema.safeParse(rawCourse);
        if (parsed.success) {
          courses.push(parsed.data);
        } else {
          const id = objectId(rawCourse);
          markFailed(failedEntities, id, "course");
          if (rawCourse !== null && typeof rawCourse === "object" && "topics" in rawCourse && Array.isArray(rawCourse.topics)) {
            for (const topic of rawCourse.topics) markFailed(failedEntities, objectId(topic), "topic");
          }
          if (parsedArray?.success) {
            reportSchemaIssues(errors, diagnostics, courseFile, id, parsed.error.issues);
          }
          if (!id) {
            addIssue(
              errors,
              diagnostics,
              {
                field: "id",
                message: `course at index ${index} must include an ID.`,
                fix: "add a lowercase kebab-case id.",
              },
              courseFile,
            );
          }
        }
      });
    }
  }

  type LocatedSkill = { skill: Skill; file: string; sourceCourseId: string; rawValue: unknown };
  const locatedSkills: LocatedSkill[] = [];
  const skillFiles = jsonFiles(root, "skills", errors, diagnostics, unreadableSections);
  for (const absolute of skillFiles) {
    const file = relativeName(root, absolute);
    if (file.split("/").length !== 2) {
      addIssue(
        errors,
        diagnostics,
        {
          field: "file",
          message: "skill files must be directly under skills/<courseId>.json.",
          fix: "move this file to skills/<courseId>.json.",
        },
        file,
      );
      continue;
    }
    const sourceCourseId = path.basename(file, ".json");
    const rawSkills = loadJsonFile(root, file, errors, diagnostics, true);
    if (rawSkills === undefined) {
      unreadableSections.add("skills");
      continue;
    }
    if (!Array.isArray(rawSkills)) {
      unreadableSections.add("skills");
      addIssue(
        errors,
        diagnostics,
        {
          field: "root",
          message: "expected a JSON array (format proposal).",
          fix: "wrap skill records in an array.",
        },
        file,
      );
      continue;
    }
    const parsedArray = SkillsSchema.safeParse(rawSkills);
    if (!parsedArray.success) {
      for (const issue of parsedArray.error.issues) {
        const row = rawSkills[Number(issue.path[0])];
        reportSchemaIssues(errors, diagnostics, file, objectId(row), [
          { path: issue.path.slice(1), message: issue.message },
        ]);
      }
    }
    rawSkills.forEach((rawSkill, index) => {
      const parsed = SkillSchema.safeParse(rawSkill);
      if (parsed.success) {
        locatedSkills.push({ skill: parsed.data, file, sourceCourseId, rawValue: rawSkill });
      } else {
        const id = objectId(rawSkill);
        markFailed(failedEntities, id, "skill");
        if (parsedArray?.success) {
          reportSchemaIssues(errors, diagnostics, file, id, parsed.error.issues);
        }
        if (!id) {
          addIssue(
            errors,
            diagnostics,
            {
              field: "id",
              message: `skill at index ${index} must include an ID.`,
              fix: "add a lowercase kebab-case id.",
            },
            file,
          );
        }
      }
    });
  }
  type LocatedExercise = {
    exercise: GuidedSlotsExercise;
    file: string;
    sourceCourseId: string;
    rawValue: unknown;
  };
  const locatedExercises: LocatedExercise[] = [];
  const exerciseFiles = jsonFiles(root, "exercises", errors, diagnostics, unreadableSections);
  let incompleteExerciseFiles = unreadableSections.has("exercises");
  for (const absolute of exerciseFiles) {
    const file = relativeName(root, absolute);
    const sourceCourseId = file.split("/")[1];
    const rawExercise = loadJsonFile(root, file, errors, diagnostics, true);
    if (rawExercise === undefined) {
      incompleteExerciseFiles = true;
      markFailed(failedEntities, path.basename(file, ".json"), "exercise");
      continue;
    }
    const parsed = GuidedSlotsExerciseSchema.safeParse(rawExercise);
    if (!parsed.success) {
      incompleteExerciseFiles = true;
      const id = objectId(rawExercise);
      markFailed(failedEntities, id, "exercise");
      reportSchemaIssues(errors, diagnostics, file, id, parsed.error.issues, rawExercise);
      continue;
    }
    if (!sourceCourseId || file.split("/").length !== 3) {
      incompleteExerciseFiles = true;
      addIssue(
        errors,
        diagnostics,
        {
          entityId: parsed.data.id,
          field: "file",
          message: "exercise must be under exercises/<courseId>/<exerciseId>.json.",
          fix: "move it to the course exercise folder.",
        },
        file,
      );
      continue;
    }
    const expectedName = `${parsed.data.id}.json`;
    if (path.basename(file) !== expectedName) {
      addIssue(
        errors,
        diagnostics,
        {
          entityId: parsed.data.id,
          field: "id",
          message: "filename must match the exercise ID.",
          fix: `rename the file to ${expectedName}.`,
        },
        file,
      );
    }
    locatedExercises.push({ exercise: parsed.data, file, sourceCourseId, rawValue: rawExercise });
  }

  if (unreadableSections.has("courses")) {
    for (const located of locatedSkills) {
      markFailed(failedEntities, located.sourceCourseId, "course");
      for (const courseId of located.skill.courseIds) {
        markFailed(failedEntities, courseId, "course");
      }
      for (const topicId of located.skill.topicIds) {
        markFailed(failedEntities, topicId, "topic");
      }
    }
    for (const located of locatedExercises) {
      markFailed(failedEntities, located.sourceCourseId, "course");
    }
  }
  if (unreadableSections.has("skills")) {
    for (const located of locatedSkills) {
      for (const prerequisiteId of located.skill.prerequisites) {
        markFailed(failedEntities, prerequisiteId, "skill");
      }
    }
    for (const located of locatedExercises) {
      for (const stage of located.exercise.stages) {
        markFailed(failedEntities, stage.skillId, "skill");
      }
    }
  }

  const entities = new Map<string, LocatedEntity>();
  const allIds = new Map<string, LocatedEntity>();
  const register = (entity: LocatedEntity) => {
    const previous = allIds.get(entity.id);
    if (previous) {
      addDuplicateId(errors, diagnostics, entity, previous);
    } else {
      allIds.set(entity.id, entity);
    }
    if (entity.kind !== "topic") entities.set(entity.id, entity);
  };
  const courseById = new Map(courses.map((course) => [course.id, course]));
  for (const course of courses) {
    const rawCourse = Array.isArray(coursesRaw)
      ? coursesRaw.find((candidate) => objectId(candidate) === course.id)
      : undefined;
    register({
      id: course.id,
      kind: "course",
      file: courseFile,
      value: course as unknown as Record<string, unknown>,
      rawValue: rawCourse,
    });
    for (const topic of course.topics) {
      register({
        id: topic.id,
        kind: "topic",
        file: courseFile,
        value: topic as unknown as Record<string, unknown>,
      });
    }
  }
  for (const located of locatedSkills) {
    register({
      id: located.skill.id,
      kind: "skill",
      file: located.file,
      value: located.skill as unknown as Record<string, unknown>,
      rawValue: located.rawValue,
    });
    if (failedEntities.get(located.sourceCourseId)?.has("course")) {
      continue;
    }
    if (!courseById.has(located.sourceCourseId)) {
      addIssue(
        errors,
        diagnostics,
        {
          entityId: located.skill.id,
          field: "courseIds",
          message: "no course matches this skill-file name.",
          fix: "use a course ID in skills/<courseId>.json.",
        },
        located.file,
      );
    } else if (!located.skill.courseIds.includes(located.sourceCourseId)) {
      addIssue(
        errors,
        diagnostics,
        {
          entityId: located.skill.id,
          field: "courseIds",
          message: `skill file course "${located.sourceCourseId}" is not listed.`,
          fix: "add it to courseIds or move the skill file.",
        },
        located.file,
      );
    }
  }
  for (const located of locatedExercises) {
    register({
      id: located.exercise.id,
      kind: "exercise",
      file: located.file,
      value: located.exercise as unknown as Record<string, unknown>,
      rawValue: located.rawValue,
    });
    if (
      !courseById.has(located.sourceCourseId) &&
      !failedEntities.get(located.sourceCourseId)?.has("course")
    ) {
      addIssue(
        errors,
        diagnostics,
        {
          entityId: located.exercise.id,
          field: "file",
          message: `folder course "${located.sourceCourseId}" does not exist.`,
          fix: "use an existing course ID.",
        },
        located.file,
      );
    }
  }

  const skills = locatedSkills.map(({ skill }) => skill);
  const exercises = locatedExercises.map(({ exercise }) => exercise);
  if (courses.length > 0) {
    for (const course of courses) {
      const courseSkills = skills.filter((skill) => skill.courseIds.includes(course.id));
      const courseExercises = locatedExercises
        .filter((located) => located.sourceCourseId === course.id)
        .map(({ exercise }) => exercise);
      const pack = {
        schemaVersion: 1,
        version: 1,
        course,
        skills: courseSkills,
        exercises: courseExercises,
        tombstones: [],
      };
      const validation = validateCoursePackWithDiagnostics(
        pack,
        undefined,
        undefined,
        { courses, skills, exercises, allowDrafts: true, incompleteExerciseFiles },
        failedEntities,
      );
      for (const issue of validation.diagnostics) {
        errors.push(formatSemanticError(issue, entities));
        diagnostics.push(issue);
      }
    }
  }

  if (catalog) {
    const seenCatalogIds = new Set<string>();
    for (const entry of catalog.entries) {
      if (seenCatalogIds.has(entry.id)) {
        addIssue(
          errors,
          diagnostics,
          { entityId: entry.id, field: "id", message: "duplicate catalog ID.", fix: "assign a unique ID." },
          "catalog.json",
        );
      }
      seenCatalogIds.add(entry.id);
    }
    const seenPackCourseIds = new Set<string>();
    for (const pack of catalog.packs) {
      if (seenPackCourseIds.has(pack.courseId)) {
        addIssue(
          errors,
          diagnostics,
          {
            entityId: pack.courseId,
            field: "packs.courseId",
            message: "duplicate course pack catalog entry.",
            fix: "keep exactly one last-version entry per course.",
          },
          "catalog.json",
        );
      }
      seenPackCourseIds.add(pack.courseId);
    }
    for (const entry of catalog.entries) {
      const working = entities.get(entry.id);
      const topic = allIds.get(entry.id)?.kind === "topic";
      if (topic) {
        addIssue(
          errors,
          diagnostics,
          {
            entityId: entry.id,
            field: "id",
            message:
              entry.status === "retired"
                ? `retired ID "${entry.id}" cannot be reused as a course topic because it inherits its course status.`
                : `catalog ID "${entry.id}" cannot be reused as a course topic.`,
            fix: "keep catalog entity IDs and course topic IDs distinct; restore the catalog entity or assign the topic a new ID.",
          },
          courseFile,
        );
      }
      if (!working && !topic && !failedEntities.has(entry.id) && unreadableSections.size === 0) {
        addIssue(
          errors,
          diagnostics,
          {
            entityId: entry.id,
            field: "id",
            message: `${entry.status} catalog item is missing from working files.`,
            fix:
              entry.status === "published"
                ? "restore it as published with a higher version or retire it."
                : "restore its file with status retired and keep its catalog entry.",
          },
          "catalog.json",
        );
      }
      const pendingRetirement =
        entry.status === "published" && working?.value.status === "retired";
      const pendingRetiredUpdate =
        entry.status === "retired" &&
        working?.value.status === "retired" &&
        Number(working.value.version) > entry.version;
      if (entry.status === "published") {
        if (working?.value.status === "draft") {
          addIssue(
            errors,
            diagnostics,
            {
              entityId: entry.id,
              field: "status",
              message: "item is published in catalog.json but is back to draft.",
              fix: "keep it published with a higher version or retire it.",
            },
            working.file,
          );
        }
      } else if (working && working.value.status !== "retired") {
        addIssue(
          errors,
          diagnostics,
          {
            entityId: entry.id,
            field: "status",
            message: "retired catalog item must remain in its working file with status retired.",
            fix: "restore the item as status retired with a higher version.",
          },
          working.file,
        );
      }

      if (working) {
        const version = Number(working.value.version);
        const workingHash = hashContent(working.rawValue ?? working.value);
        if (
          entry.status === "retired" &&
          !pendingRetiredUpdate &&
          (version !== entry.version || workingHash !== entry.contentHash)
        ) {
          addIssue(
            errors,
            diagnostics,
            {
              entityId: entry.id,
              field: "version",
              message: "retired file version and content hash must match its catalog entry.",
              fix: "update the retired catalog entry to the file's higher version and current content hash.",
            },
            working.file,
          );
        }
        if (version < entry.version) {
          addIssue(
            errors,
            diagnostics,
            {
              entityId: entry.id,
              field: "version",
              message: `version cannot decrease below catalog version ${entry.version}.`,
              fix: "restore the catalog version or increase the item's version.",
            },
            working.file,
          );
        } else if (
          version <= entry.version &&
          (pendingRetirement || workingHash !== entry.contentHash)
        ) {
          addIssue(
            errors,
            diagnostics,
            {
              entityId: entry.id,
              field: "version",
              message: pendingRetirement
                ? `retirement must increase version above catalog version ${entry.version}.`
                : `changed published content must increase version above ${entry.version}.`,
              fix: `bump the version to ${entry.version + 1} or higher.`,
            },
            working.file,
          );
        }

        if (entry.status === "retired") {
          const fileReplacement =
            working.kind === "skill" && typeof working.value.replacedBy === "string"
              ? working.value.replacedBy
              : undefined;
          const catalogReplacement = entry.replacedBy;
          if (!pendingRetiredUpdate && fileReplacement !== catalogReplacement) {
            addIssue(
              errors,
              diagnostics,
              {
                entityId: entry.id,
                field: "replacedBy",
                message: "retired skill replacement must match its catalog entry.",
                fix: "set the same published skill ID in the retired skill file and catalog, or remove replacedBy from both.",
              },
              working.file,
            );
          }
          if (working.kind !== "skill" && catalogReplacement !== undefined) {
            addIssue(
              errors,
              diagnostics,
              {
                entityId: entry.id,
                field: "replacedBy",
                message: "only a retired skill may name a replacement.",
                fix: "remove replacedBy from this course or exercise catalog entry.",
              },
              "catalog.json",
            );
          }
        }
      }

      if (
        entry.status === "retired" &&
        entry.replacedBy !== undefined &&
        !pendingRetiredUpdate
      ) {
        const replacement = entities.get(entry.replacedBy);
        if (
          entry.replacedBy === entry.id ||
          (replacement?.kind !== "skill" || replacement.value.status !== "published") &&
            !failedEntities.get(entry.replacedBy)?.has("skill")
        ) {
          addIssue(
            errors,
            diagnostics,
            {
              entityId: entry.id,
              field: "replacedBy",
              message: `replacement "${entry.replacedBy}" must name a different currently published skill, not a course or exercise.`,
              fix: "choose a different published skill and avoid replacement chains.",
            },
            "catalog.json",
          );
        }
      }
    }

    for (const entry of catalog.entries) {
      const working = entities.get(entry.id);
      const pendingRetiredUpdate =
        entry.status === "retired" &&
        working?.value.status === "retired" &&
        Number(working.value.version) > entry.version;
      if (
        entry.status !== "retired" ||
        entry.replacedBy === undefined ||
        pendingRetiredUpdate
      ) continue;
      const replacement = catalog.entries.find((candidate) => candidate.id === entry.replacedBy);
      if (replacement?.status === "retired") {
        addIssue(
          errors,
          diagnostics,
          {
            entityId: entry.id,
            field: "replacedBy",
            message: `replacement "${entry.replacedBy}" is itself retired.`,
            fix: "point directly to a currently published skill; replacement chains are not allowed.",
          },
          "catalog.json",
        );
      }
    }
  }

  validateCatalogHistory(
    contentHistory.catalogs,
    catalog,
    errors,
    diagnostics,
  );
  validateCommittedContentHistory(
    contentHistory,
    allIds,
    new Set(
      exerciseFiles.map((file) => path.basename(file, ".json")),
    ),
    failedEntities,
    unreadableSections,
    errors,
    diagnostics,
  );

  const uniqueErrors: string[] = [];
  const uniqueDiagnostics: StructuredValidationError[] = [];
  const seenErrors = new Set<string>();
  errors.forEach((error, index) => {
    if (seenErrors.has(error)) return;
    seenErrors.add(error);
    uniqueErrors.push(error);
    uniqueDiagnostics.push(diagnostics[index]!);
  });
  const validation = result(uniqueErrors);
  if (!validation.valid) return { ...validation, notices, diagnostics: uniqueDiagnostics };

  return {
    ...validation,
    notices,
    diagnostics: uniqueDiagnostics,
    content: {
      courses,
      skills: locatedSkills.map(({ skill }) => skill),
      exercises: locatedExercises.map(({ exercise }) => exercise),
    },
  };
}

function result(errors: string[]): ValidationResult {
  return errors.length === 0 ? { valid: true, errors: [] } : { valid: false, errors };
}
