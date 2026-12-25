import { createHash } from "node:crypto";
import {
  CatalogSchema,
  CoursePackSchema,
  type ContentCatalog,
  type CoursePack,
} from "./schemas.ts";
import { evaluateCheck } from "@mathbff/domain";

export type ValidationResult = { valid: true; errors: [] } | { valid: false; errors: string[] };

function result(errors: string[]): ValidationResult {
  return errors.length === 0 ? { valid: true, errors: [] } : { valid: false, errors };
}

function pathText(path: PropertyKey[]): string {
  return path.length === 0 ? "Content" : path.map(String).join(".");
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`;
  }
  if (value !== null && typeof value === "object") {
    const members = Object.entries(value).sort(([left], [right]) =>
      left < right ? -1 : left > right ? 1 : 0,
    );
    return `{${members.map(([key, child]) => `${JSON.stringify(key)}:${canonicalJson(child)}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

export function hashContent(value: unknown): string {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}

function addEntityId(
  ids: Map<string, string>,
  id: string,
  location: string,
  errors: string[],
): void {
  const previousLocation = ids.get(id);
  if (previousLocation) {
    errors.push(`Duplicate ID "${id}" in ${location}; it is already used by ${previousLocation}.`);
  } else {
    ids.set(id, location);
  }
}

function validatePackEntityIds(pack: CoursePack, errors: string[]): void {
  const ids = new Map<string, string>();
  addEntityId(ids, pack.course.id, "course", errors);
  pack.course.topics.forEach((topic, index) =>
    addEntityId(ids, topic.id, `course.topics[${index}]`, errors),
  );
  pack.skills.forEach((skill, index) =>
    addEntityId(ids, skill.id, `skills[${index}]`, errors),
  );
  pack.exercises.forEach((exercise, index) =>
    addEntityId(ids, exercise.id, `exercises[${index}]`, errors),
  );
  pack.tombstones.forEach((tombstone, index) =>
    addEntityId(ids, tombstone.id, `tombstones[${index}]`, errors),
  );
}

function validatePrerequisites(pack: CoursePack, errors: string[]): void {
  const skills = new Map(pack.skills.map((skill) => [skill.id, skill]));
  for (const skill of pack.skills) {
    for (const prerequisiteId of skill.prerequisites) {
      if (!skills.has(prerequisiteId)) {
        errors.push(`Skill "${skill.id}" references unknown prerequisite skill "${prerequisiteId}".`);
      }
    }
  }

  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (skillId: string, chain: string[]) => {
    if (visiting.has(skillId)) {
      errors.push(`Prerequisite cycle detected: ${[...chain, skillId].join(" -> ")}.`);
      return;
    }
    if (visited.has(skillId)) {
      return;
    }
    visiting.add(skillId);
    for (const prerequisiteId of skills.get(skillId)?.prerequisites ?? []) {
      if (skills.has(prerequisiteId)) {
        visit(prerequisiteId, [...chain, skillId]);
      }
    }
    visiting.delete(skillId);
    visited.add(skillId);
  };
  for (const skill of pack.skills) {
    visit(skill.id, []);
  }
}

function validateStage(
  stage: CoursePack["exercises"][number]["stages"][number],
  stageIndex: number,
  exerciseId: string,
  courseId: string,
  skills: Map<string, CoursePack["skills"][number]>,
  errors: string[],
): void {
  const stagePath = `Exercise "${exerciseId}" stage "${stage.id}"`;
  if (stageIndex > 0 && stage.given === undefined) {
    errors.push(`${stagePath}: given is required after the first stage so it can be reviewed independently.`);
  }

  const skill = skills.get(stage.skillId);
  if (!skill) {
    errors.push(`${stagePath}: unknown skill "${stage.skillId}".`);
  } else if (!skill.courseIds.includes(courseId)) {
    errors.push(`${stagePath}: skill "${stage.skillId}" must include course "${courseId}".`);
  }

  const slotIds = new Set<string>();
  for (const slot of stage.slots) {
    if (slotIds.has(slot.id)) {
      errors.push(`${stagePath}: duplicate slot ID "${slot.id}".`);
    }
    slotIds.add(slot.id);
  }

  const cardIds = new Set<string>();
  for (const card of stage.cards) {
    if (cardIds.has(card.id)) {
      errors.push(`${stagePath}: duplicate card or distractor ID "${card.id}".`);
    }
    cardIds.add(card.id);
  }
  for (const distractor of stage.distractors) {
    if (cardIds.has(distractor.id)) {
      errors.push(`${stagePath}: duplicate card or distractor ID "${distractor.id}".`);
    }
    cardIds.add(distractor.id);
  }

  let hasValidFixedCard = false;
  const fixedCardOwners = new Map<string, string>();
  for (const slot of stage.slots) {
    for (const acceptedId of slot.accept) {
      if (!stage.cards.some((card) => card.id === acceptedId)) {
        errors.push(`${stagePath} slot "${slot.id}": accepted ID "${acceptedId}" does not reference a card.`);
      }
    }
    if (slot.fixed === undefined) {
      continue;
    }
    if (!slot.accept.includes(slot.fixed)) {
      errors.push(`${stagePath} slot "${slot.id}": fixed card "${slot.fixed}" must be in accept.`);
    } else if (!stage.cards.some((card) => card.id === slot.fixed)) {
      errors.push(`${stagePath} slot "${slot.id}": fixed ID "${slot.fixed}" does not reference a card.`);
    } else {
      hasValidFixedCard = true;
      const previousOwner = fixedCardOwners.get(slot.fixed);
      if (previousOwner) {
        errors.push(
          `${stagePath}: fixed card "${slot.fixed}" is assigned to more than one slot ("${previousOwner}" and "${slot.id}").`,
        );
      } else {
        fixedCardOwners.set(slot.fixed, slot.id);
      }
    }
  }
  if (!hasValidFixedCard) {
    errors.push(`${stagePath}: at least one slot must have a valid fixed card.`);
  }
  if (!canFillEverySlot(stage.slots)) {
    errors.push(`${stagePath}: cannot fill every slot with a distinct accepted card.`);
  }
  if (stage.distractors.length < stage.distractorCount) {
    errors.push(
      `${stagePath}: needs at least ${stage.distractorCount} distractors for distractorCount.`,
    );
  }
  for (const [from, to] of stage.edges ?? []) {
    if (!slotIds.has(from) || !slotIds.has(to)) {
      errors.push(`${stagePath}: edge "${from}" to "${to}" must reference existing slot IDs.`);
    }
  }
}

function canFillEverySlot(slots: CoursePack["exercises"][number]["stages"][number]["slots"]): boolean {
  const orderedSlots = [...slots].sort(
    (left, right) => Number(right.fixed !== undefined) - Number(left.fixed !== undefined),
  );
  const cardOwners = new Map<string, (typeof slots)[number]>();
  const assign = (slot: (typeof slots)[number], visited: Set<string>): boolean => {
    const candidates = slot.fixed === undefined ? slot.accept : [slot.fixed];
    for (const cardId of candidates) {
      if (visited.has(cardId)) {
        continue;
      }
      visited.add(cardId);
      const owner = cardOwners.get(cardId);
      if (!owner || (owner.fixed === undefined && assign(owner, visited))) {
        cardOwners.set(cardId, slot);
        return true;
      }
    }
    return false;
  };
  return orderedSlots.every((slot) => assign(slot, new Set()));
}

function validateExercises(pack: CoursePack, errors: string[]): void {
  const skills = new Map(pack.skills.map((skill) => [skill.id, skill]));
  const practiceCounts = new Map<string, number>();
  for (const exercise of pack.exercises) {
    if (exercise.status !== "published") {
      errors.push(`Exercise "${exercise.id}" in a course pack must be published.`);
    }
    const stageIds = new Set<string>();
    exercise.stages.forEach((stage, index) => {
      if (stageIds.has(stage.id)) {
        errors.push(`Exercise "${exercise.id}" has duplicate stage ID "${stage.id}".`);
      }
      stageIds.add(stage.id);
      validateStage(stage, index, exercise.id, pack.course.id, skills, errors);
      const skill = skills.get(stage.skillId);
      if (exercise.status === "published" && skill?.status !== "published") {
        errors.push(`Published exercise "${exercise.id}" requires published skill "${stage.skillId}".`);
      }
      if (exercise.status === "published") {
        practiceCounts.set(stage.skillId, (practiceCounts.get(stage.skillId) ?? 0) + 1);
      }
    });

    const figureIds = new Set<string>();
    for (const element of exercise.figure?.elements ?? []) {
      if (figureIds.has(element.id)) {
        errors.push(`Exercise "${exercise.id}" figure has duplicate element ID "${element.id}".`);
      }
      figureIds.add(element.id);
    }

    for (const check of exercise.checks ?? []) {
      try {
        if (!evaluateCheck(check)) {
          errors.push(`Exercise "${exercise.id}" check "${check}" evaluates to false.`);
        }
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        errors.push(`Exercise "${exercise.id}" check "${check}" cannot be evaluated: ${reason}`);
      }
    }
  }
  for (const skill of pack.skills) {
    if (skill.status === "published" && (practiceCounts.get(skill.id) ?? 0) < 2) {
      errors.push(`Published skill "${skill.id}" needs at least two published practice items.`);
    }
  }
}

function validatePackReferences(pack: CoursePack, errors: string[]): void {
  const courseId = pack.course.id;
  const topicIds = new Set(pack.course.topics.map((topic) => topic.id));
  if (pack.course.status !== "published") {
    errors.push(`Course "${courseId}" in a course pack must be published.`);
  }

  for (const skill of pack.skills) {
    if (skill.status !== "published") {
      errors.push(`Skill "${skill.id}" in a course pack must be published.`);
    }
    if (!skill.courseIds.includes(courseId)) {
      errors.push(`Skill "${skill.id}" must include course "${courseId}" in courseIds.`);
    }
    const uniqueCourseIds = new Set(skill.courseIds);
    for (const skillCourseId of uniqueCourseIds) {
      if (skill.courseIds.filter((candidate) => candidate === skillCourseId).length > 1) {
        errors.push(`Skill "${skill.id}" has duplicate course ID "${skillCourseId}".`);
      }
    }
    const uniqueTopicIds = new Set(skill.topicIds);
    for (const topicId of uniqueTopicIds) {
      if (skill.topicIds.filter((candidate) => candidate === topicId).length > 1) {
        errors.push(`Skill "${skill.id}" has duplicate topic ID "${topicId}".`);
      }
    }
    if (!skill.topicIds.some((topicId) => topicIds.has(topicId))) {
      errors.push(`Skill "${skill.id}" must reference a topic in course "${courseId}".`);
    }
    if (uniqueCourseIds.size === 1) {
      for (const topicId of skill.topicIds) {
        if (!topicIds.has(topicId)) {
          errors.push(
            `Skill "${skill.id}" references unknown topic "${topicId}" in course "${courseId}".`,
          );
        }
      }
    }
  }
}

function validateCatalogEntries(catalog: ContentCatalog, label: string, errors: string[]): void {
  const ids = new Set<string>();
  for (const entry of catalog.entries) {
    if (ids.has(entry.id)) {
      errors.push(`${label} catalog contains duplicate ID "${entry.id}".`);
    }
    ids.add(entry.id);
  }
}

function validatePackAgainstCatalog(
  pack: CoursePack,
  rawPackInput: unknown,
  catalogInput: unknown,
  errors: string[],
): ContentCatalog | undefined {
  const parsed = CatalogSchema.safeParse(catalogInput);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      errors.push(`Catalog ${pathText(issue.path)}: ${issue.message}`);
    }
    return undefined;
  }
  const catalog = parsed.data;
  validateCatalogEntries(catalog, "Baseline", errors);
  const baseline = new Map(catalog.entries.map((entry) => [entry.id, entry]));
  const rawPack = rawPackInput as { course: unknown; skills: unknown[]; exercises: unknown[] };
  const entities = [
    { entity: pack.course, raw: rawPack.course },
    ...pack.skills.map((entity, index) => ({ entity, raw: rawPack.skills[index] })),
    ...pack.exercises.map((entity, index) => ({ entity, raw: rawPack.exercises[index] })),
  ];
  const currentIds = [
    pack.course.id,
    ...pack.course.topics.map((topic) => topic.id),
    ...pack.skills.map((skill) => skill.id),
    ...pack.exercises.map((exercise) => exercise.id),
  ];
  for (const id of currentIds) {
    if (baseline.get(id)?.status === "retired") {
      errors.push(`Retired ID "${id}" cannot be reused for a content entity or topic.`);
    }
  }

  for (const { entity, raw } of entities) {
    const previous = baseline.get(entity.id);
    if (!previous) {
      continue;
    }
    if (previous.status === "retired") {
      continue;
    }
    if (entity.version < previous.version) {
      errors.push(`Content "${entity.id}" version cannot decrease below ${previous.version}.`);
    } else if (entity.version <= previous.version && hashContent(raw) !== previous.contentHash) {
      errors.push(`Changed content "${entity.id}" must increase version above ${previous.version}.`);
    }
  }
  for (const tombstone of pack.tombstones) {
    const previous = baseline.get(tombstone.id);
    if (previous && tombstone.version < previous.version) {
      errors.push(`Tombstone "${tombstone.id}" version cannot decrease below ${previous.version}.`);
    } else if (previous?.status === "published" && tombstone.version <= previous.version) {
      errors.push(`Retiring "${tombstone.id}" must increase its version above ${previous.version}.`);
    } else if (
      previous?.status === "retired" &&
      previous.replacedBy !== tombstone.replacedBy &&
      tombstone.version <= previous.version
    ) {
      errors.push(`Changed tombstone "${tombstone.id}" must increase version above ${previous.version}.`);
    }
  }
  return catalog;
}

function validateTombstoneReplacements(
  pack: CoursePack,
  baseline: ContentCatalog | undefined,
  errors: string[],
): void {
  const publishedIds = new Set<string>();
  if (pack.course.status === "published") {
    publishedIds.add(pack.course.id);
    for (const topic of pack.course.topics) {
      publishedIds.add(topic.id);
    }
  }
  for (const skill of pack.skills) {
    if (skill.status === "published") {
      publishedIds.add(skill.id);
    }
  }
  for (const exercise of pack.exercises) {
    if (exercise.status === "published") {
      publishedIds.add(exercise.id);
    }
  }
  for (const entry of baseline?.entries ?? []) {
    if (entry.status === "published") {
      publishedIds.add(entry.id);
    }
  }
  for (const tombstone of pack.tombstones) {
    publishedIds.delete(tombstone.id);
  }
  for (const tombstone of pack.tombstones) {
    if (tombstone.replacedBy !== undefined && (
      tombstone.replacedBy === tombstone.id || !publishedIds.has(tombstone.replacedBy)
    )) {
      errors.push(
        `Tombstone "${tombstone.id}" replacement "${tombstone.replacedBy}" must reference a published item in the pack or baseline catalog that is not tombstoned in the current pack, and cannot reference itself.`,
      );
    }
  }
}

function validatePreviousPack(
  current: CoursePack,
  currentInput: unknown,
  previousInput: unknown,
  errors: string[],
): void {
  const parsed = CoursePackSchema.safeParse(previousInput);
  if (!parsed.success) {
    errors.push("Previous course pack is invalid; its version cannot be checked.");
    return;
  }
  const previous = parsed.data;
  const previousTombstones = new Map(previous.tombstones.map((tombstone) => [tombstone.id, tombstone]));
  const currentEntityKinds = new Map<string, string>();
  currentEntityKinds.set(current.course.id, "course");
  current.course.topics.forEach((topic) => currentEntityKinds.set(topic.id, "topic"));
  current.skills.forEach((skill) => currentEntityKinds.set(skill.id, "skill"));
  current.exercises.forEach((exercise) => currentEntityKinds.set(exercise.id, "exercise"));
  const currentTombstoneIds = new Set(current.tombstones.map((tombstone) => tombstone.id));
  const previousPublishedEntities = [
    ...(previous.course.status === "published"
      ? [
          { id: previous.course.id, kind: "course", version: previous.course.version },
          ...previous.course.topics.map((topic) => ({
            id: topic.id,
            kind: "topic",
            version: previous.course.version,
          })),
        ]
      : []),
    ...previous.skills
      .filter((skill) => skill.status === "published")
      .map((skill) => ({ id: skill.id, kind: "skill", version: skill.version })),
    ...previous.exercises
      .filter((exercise) => exercise.status === "published")
      .map((exercise) => ({ id: exercise.id, kind: "exercise", version: exercise.version })),
  ];

  for (const entity of previousPublishedEntities) {
    const currentKind = currentEntityKinds.get(entity.id);
    if (currentKind && currentKind !== entity.kind) {
      errors.push(
        `Previously published ID "${entity.id}" was a ${entity.kind} and cannot be reused as a ${currentKind}; keep it as a retired tombstone and assign a new ID.`,
      );
    } else if (!currentKind && !currentTombstoneIds.has(entity.id)) {
      errors.push(
        `Previously published ID "${entity.id}" is missing; keep it as an entity or add a retired tombstone.`,
      );
    }
  }

  for (const oldTombstone of previous.tombstones) {
    if (currentTombstoneIds.has(oldTombstone.id)) {
      continue;
    }
    if (currentEntityKinds.has(oldTombstone.id)) {
      errors.push(
        `Retired ID "${oldTombstone.id}" cannot return as a published entity; keep it as a retired tombstone.`,
      );
    } else {
      errors.push(
        `Previously retired ID "${oldTombstone.id}" is missing; keep it as a retired tombstone.`,
      );
    }
  }

  for (const tombstone of current.tombstones) {
    const oldTombstone = previousTombstones.get(tombstone.id);
    const oldPublished = previousPublishedEntities.find((entity) => entity.id === tombstone.id);
    if (oldPublished && tombstone.version <= oldPublished.version) {
      errors.push(
        `Retiring "${tombstone.id}" must increase version above ${oldPublished.version}.`,
      );
    }
    if (oldTombstone && tombstone.version < oldTombstone.version) {
      errors.push(
        `Tombstone "${tombstone.id}" version cannot decrease below ${oldTombstone.version}.`,
      );
    } else if (
      oldTombstone &&
      tombstone.version <= oldTombstone.version &&
      tombstone.replacedBy !== oldTombstone.replacedBy
    ) {
      errors.push(
        `Changed tombstone "${tombstone.id}" must increase version above ${oldTombstone.version}.`,
      );
    }
  }
  const currentVersion = current.version;
  const previousVersion = previous.version;
  const currentContent = { ...(currentInput as Record<string, unknown>) };
  const previousContent = { ...(previousInput as Record<string, unknown>) };
  delete currentContent.version;
  delete previousContent.version;
  if (currentVersion < previousVersion) {
    errors.push(`Course pack version ${currentVersion} cannot be lower than ${previousVersion}.`);
  } else if (
    currentVersion <= previousVersion &&
    hashContent(currentContent) !== hashContent(previousContent)
  ) {
    errors.push(`Changed course pack must increase pack version above ${previousVersion}.`);
  }
}

export function validateCoursePack(
  input: unknown,
  previousCatalog?: unknown,
  previousPack?: unknown,
): ValidationResult {
  const parsed = CoursePackSchema.safeParse(input);
  if (!parsed.success) {
    return result(
      parsed.error.issues.map((issue) => `${pathText(issue.path)}: ${issue.message}`),
    );
  }

  const pack = parsed.data;
  const errors: string[] = [];
  validatePackEntityIds(pack, errors);
  validatePrerequisites(pack, errors);
  validatePackReferences(pack, errors);
  validateExercises(pack, errors);
  let baseline: ContentCatalog | undefined;
  if (previousCatalog !== undefined) {
    baseline = validatePackAgainstCatalog(pack, input, previousCatalog, errors);
  }
  validateTombstoneReplacements(pack, baseline, errors);
  if (previousPack !== undefined) {
    validatePreviousPack(pack, input, previousPack, errors);
  }
  return result(errors);
}

export function validateCatalogTransition(
  currentInput: unknown,
  previousInput: unknown,
): ValidationResult {
  const currentParsed = CatalogSchema.safeParse(currentInput);
  const previousParsed = CatalogSchema.safeParse(previousInput);
  const errors: string[] = [];

  if (!currentParsed.success) {
    for (const issue of currentParsed.error.issues) {
      errors.push(`Current catalog ${pathText(issue.path)}: ${issue.message}`);
    }
  } else {
    validateCatalogEntries(currentParsed.data, "Current", errors);
  }
  if (!previousParsed.success) {
    for (const issue of previousParsed.error.issues) {
      errors.push(`Previous catalog ${pathText(issue.path)}: ${issue.message}`);
    }
  } else {
    validateCatalogEntries(previousParsed.data, "Previous", errors);
  }
  if (!currentParsed.success || !previousParsed.success) {
    return result(errors);
  }

  const currentEntries = new Map(currentParsed.data.entries.map((entry) => [entry.id, entry]));
  for (const entry of currentParsed.data.entries) {
    if (entry.status === "retired" && entry.replacedBy !== undefined) {
      const replacement = currentEntries.get(entry.replacedBy);
      if (!replacement || replacement.status !== "published") {
        errors.push(
          `Retired catalog item "${entry.id}" replacement "${entry.replacedBy}" must reference a published item present in the catalog.`,
        );
      }
    }
  }
  for (const previous of previousParsed.data.entries) {
    const current = currentEntries.get(previous.id);
    if (!current) {
      errors.push(
        `Previously cataloged ID "${previous.id}" is missing; keep it published or add a retired tombstone.`,
      );
      continue;
    }
    if (previous.status === "retired" && current.status !== "retired") {
      errors.push(`Retired ID "${previous.id}" cannot return to published status.`);
    }
    const previousReplacement = previous.status === "retired" ? previous.replacedBy : undefined;
    const currentReplacement = current.status === "retired" ? current.replacedBy : undefined;
    if (current.version < previous.version) {
      errors.push(`Catalog ID "${previous.id}" version cannot decrease.`);
    } else {
      const changed =
        current.status !== previous.status ||
        current.contentHash !== previous.contentHash ||
        currentReplacement !== previousReplacement;
      if (changed && current.version <= previous.version) {
        errors.push(
          `Changed catalog item "${previous.id}" must increase version above ${previous.version}.`,
        );
      }
    }
  }
  return result(errors);
}
