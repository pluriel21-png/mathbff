import { createHash } from "node:crypto";
import {
  CatalogSchema,
  CoursePackSchema,
  type ContentCatalog,
  type Course,
  type CoursePack,
  type Figure,
  type GuidedSlotsExercise,
  type Skill,
} from "./schemas.ts";
import { evaluateCheck, validateExpression } from "@mathbff/domain";

export type ValidationResult = { valid: true; errors: [] } | { valid: false; errors: string[] };
export type StructuredValidationError = {
  entityId: string;
  field: string;
  message: string;
  fix: string;
};
export type FailedEntityKinds = ReadonlyMap<
  string,
  ReadonlySet<"course" | "topic" | "skill" | "exercise">
>;

type DetailedValidationResult = {
  result: ValidationResult;
  diagnostics: StructuredValidationError[];
};

function addSemanticError(
  errors: string[],
  diagnostics: StructuredValidationError[],
  entityId: string,
  field: string,
  message: string,
  fix: string,
): void {
  errors.push(message);
  diagnostics.push({ entityId, field, message, fix });
}

function result(errors: string[]): ValidationResult {
  return errors.length === 0 ? { valid: true, errors: [] } : { valid: false, errors };
}

function pathText(path: PropertyKey[]): string {
  return path.length === 0 ? "Content" : path.map(String).join(".");
}

function packIssueText(input: unknown, issuePath: PropertyKey[], message: string): string {
  const root = input as { course?: unknown; skills?: unknown[]; exercises?: unknown[]; tombstones?: unknown[] };
  const section = String(issuePath[0] ?? "");
  const index = Number(issuePath[1]);
  const entity =
    section === "course"
      ? root.course
      : Number.isInteger(index) && Array.isArray(root[section as "skills" | "exercises" | "tombstones"])
        ? root[section as "skills" | "exercises" | "tombstones"]?.[index]
        : undefined;
  const id = entity && typeof entity === "object" && "id" in entity ? String(entity.id) : undefined;
  const kind = section === "exercises" ? "Exercise" : section === "skills" ? "Skill" : section === "course" ? "Course" : "Content";
  const fieldPath = section === "course" ? issuePath.slice(1) : issuePath.slice(2);
  const field = fieldPath.length > 0 ? pathText(fieldPath) : "schema";
  const subject = id ? `${kind} "${id}" ${field}` : `Content ${pathText(issuePath)}`;
  return `${subject}: ${message}`;
}

export function figureSchemaFix(field: string, message: string, elementKind?: string): string {
  if (/plain text without LaTeX/i.test(message)) {
    return "remove dollar signs and backslashes; write the label or text as plain text.";
  }
  if (field === "figure" && /expected object/i.test(message)) {
    return /received null/i.test(message)
      ? "remove the optional figure field or replace null with a figure object."
      : "remove the optional figure field or provide an object matching the figure schema.";
  }
  if (/unrecognized key/i.test(message)) return "remove the undocumented field from this figure element.";
  if (/exactly one of through or radius/i.test(message)) return "set exactly one of through or radius on the circle.";
  if (/radius.*greater than zero/i.test(message)) return "set radius to a positive value greater than zero.";
  if (/bounding box must have positive width/i.test(message)) return "set the maximum x coordinate greater than the minimum x coordinate.";
  if (/bounding box must have positive height/i.test(message)) return "set the maximum y coordinate greater than the minimum y coordinate.";
  if (/slider minimum must be less than its maximum/i.test(message)) return "set the slider maximum greater than its minimum.";
  if (/graph domain minimum must be less than its maximum/i.test(message)) return "set the domain minimum less than its maximum.";
  if (/angle marks must be between one and three/i.test(message)) return "set angle marks to an integer from 1 to 3.";
  if (/parallel mark count must be between one and three/i.test(message)) return "set parallel mark count to an integer from 1 to 3.";
  if (/length label text must not be empty/i.test(message)) return "write a non-empty plain-text length label.";
  if (/slider label must not be empty/i.test(message)) return "write a non-empty plain-text slider label.";
  if (/figure annotation text must not be empty/i.test(message)) return "write a non-empty plain-text figure annotation.";
  if (/slider.*step/i.test(message) || field.endsWith(".step")) return "set step to a number greater than zero.";
  if (/slider.*value/i.test(message) || field.endsWith(".value")) return "set value within the inclusive slider minimum and maximum.";
  if (/slider id/i.test(message) || (field.endsWith(".id") && elementKind === "slider")) {
    return 'the slider ID must start with a letter, then use only letters, digits or underscores; do not use "x" or "sqrt".';
  }
  if (field.endsWith(".kind")) {
    return "choose a supported figure kind: point, pointOn, segment, line, circle, polygon, angle, rightAngle, parallelMarks, lengthLabel, functionGraph, slider or text.";
  }
  if (field.endsWith(".at") || field.includes(".at.")) return "provide the coordinates as a pair of numbers: [x, y].";
  if (field.endsWith(".id")) {
    return "use a local element ID beginning with a letter and containing only letters, digits, _ or -.";
  }
  if (field.endsWith(".expr")) return "correct the expression syntax and use only x or earlier slider IDs.";
  if (field.endsWith(".points")) return "use distinct IDs of earlier point or pointOn elements.";
  if (field.endsWith(".on")) return "set on to the ID of an earlier segment or line.";
  if (field.endsWith(".segments")) return "use distinct IDs of earlier segment elements.";
  return "provide the required field using the figure element table.";
}

function schemaDiagnostic(input: unknown, issuePath: PropertyKey[], issueMessage: string): StructuredValidationError {
  const root = input as { exercises?: unknown[]; skills?: unknown[]; course?: unknown };
  const section = String(issuePath[0] ?? "");
  const entityIndex = Number(issuePath[1]);
  const entity = section === "course"
    ? root.course
    : Number.isInteger(entityIndex) && Array.isArray(root[section as "skills" | "exercises"])
      ? root[section as "skills" | "exercises"]?.[entityIndex]
      : undefined;
  const entityId = entity && typeof entity === "object" && "id" in entity ? String(entity.id) : "";

  if (
    section === "exercises" &&
    issuePath[2] === "figure" &&
    issuePath[3] === "elements" &&
    typeof issuePath[4] === "number"
  ) {
    const figure = entity && typeof entity === "object" && "figure" in entity
      ? entity.figure
      : undefined;
    const elements = figure && typeof figure === "object" && "elements" in figure
      ? figure.elements
      : undefined;
    const element = Array.isArray(elements) ? elements[issuePath[4]] : undefined;
    const elementId = element && typeof element === "object" && "id" in element
      ? String(element.id)
      : String(issuePath[4]);
    const suffix = issuePath.slice(5).map(String);
    const field = `figure.elements.${elementId}${suffix.length > 0 ? `.${suffix.join(".")}` : ""}`;
    const fieldName = suffix.at(-1) ?? "element";
    return {
      entityId,
      field,
      message: `Exercise "${entityId}" figure element "${elementId}" field "${fieldName}": ${issueMessage}`,
      fix: figureSchemaFix(
        field,
        issueMessage,
        element && typeof element === "object" && "kind" in element
          ? String(element.kind)
          : undefined,
      ),
    };
  }

  if (section === "exercises" && issuePath[2] === "figure") {
    const suffix = issuePath.slice(3).map(String);
    const field = `figure${suffix.length > 0 ? `.${suffix.join(".")}` : ""}`;
    return {
      entityId,
      field,
      message: `Exercise "${entityId}" figure field "${field}": ${issueMessage}`,
      fix: figureSchemaFix(field, issueMessage),
    };
  }

  const display = packIssueText(input, issuePath, issueMessage);
  return {
    entityId,
    field: pathText(issuePath),
    message: display,
    fix: "correct this field to match its schema.",
  };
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

function validatePackEntityIds(
  pack: CoursePack,
  errors: string[],
  diagnostics: StructuredValidationError[],
): void {
  const ids = new Map<string, string>();
  const register = (id: string, location: string, entityId: string) => {
    const previousLocation = ids.get(id);
    if (previousLocation) {
      addSemanticError(
        errors,
        diagnostics,
        entityId,
        "id",
        `Duplicate ID "${id}" in ${location}; it is already used by ${previousLocation}.`,
        "assign a unique ID in the shared content namespace.",
      );
    } else {
      ids.set(id, location);
    }
  };
  register(pack.course.id, "course", pack.course.id);
  pack.course.topics.forEach((topic, index) =>
    register(topic.id, `course.topics[${index}]`, topic.id),
  );
  pack.skills.forEach((skill, index) =>
    register(skill.id, `skills[${index}]`, skill.id),
  );
  pack.exercises.forEach((exercise, index) =>
    register(exercise.id, `exercises[${index}]`, exercise.id),
  );
  pack.tombstones.forEach((tombstone, index) =>
    register(tombstone.id, `tombstones[${index}]`, tombstone.id),
  );
}

function validatePrerequisites(
  skillsList: readonly Skill[],
  errors: string[],
  diagnostics: StructuredValidationError[],
  failedEntities: FailedEntityKinds = new Map(),
): void {
  const skills = new Map(skillsList.map((skill) => [skill.id, skill]));
  for (const skill of skillsList) {
    for (const prerequisiteId of skill.prerequisites) {
      if (!skills.has(prerequisiteId) && !failedEntities.get(prerequisiteId)?.has("skill")) {
        addSemanticError(
          errors,
          diagnostics,
          skill.id,
          "prerequisites",
          `Skill "${skill.id}" references unknown prerequisite skill "${prerequisiteId}".`,
          "correct the prerequisite ID or add that skill.",
        );
      } else if (
        skills.has(prerequisiteId) &&
        skill.status === "published" &&
        skills.get(prerequisiteId)?.status !== "published"
      ) {
        addSemanticError(
          errors,
          diagnostics,
          skill.id,
          "prerequisites",
          `Published skill "${skill.id}" requires prerequisite "${prerequisiteId}" to be published.`,
          "publish the prerequisite skill or keep this skill in draft.",
        );
      }
    }
  }

  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (skillId: string, chain: string[]) => {
    if (visiting.has(skillId)) {
      addSemanticError(
        errors,
        diagnostics,
        skillId,
        "prerequisites",
        `Prerequisite cycle detected: ${[...chain, skillId].join(" -> ")}.`,
        "remove a prerequisite edge to break the cycle.",
      );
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
  for (const skill of skillsList) {
    visit(skill.id, []);
  }
}

function validateStage(
  stage: CoursePack["exercises"][number]["stages"][number],
  stageIndex: number,
  exerciseId: string,
  skills: Map<string, CoursePack["skills"][number]>,
  errors: string[],
  diagnostics: StructuredValidationError[],
  failedEntities: FailedEntityKinds = new Map(),
): void {
  const stagePath = `Exercise "${exerciseId}" stage "${stage.id}"`;
  if (stageIndex > 0 && stage.given === undefined) {
    addSemanticError(
      errors,
      diagnostics,
      exerciseId,
      `stages.${stage.id}.given`,
      `${stagePath}: given is required after the first stage so it can be reviewed independently.`,
      "add the earlier result as given on every stage after the first.",
    );
  }

  const skill = skills.get(stage.skillId);
  if (!skill && !failedEntities.get(stage.skillId)?.has("skill")) {
    addSemanticError(
      errors,
      diagnostics,
      exerciseId,
      `stages.${stage.id}.skillId`,
      `${stagePath}: unknown skill "${stage.skillId}".`,
      "add the referenced skill or correct skillId.",
    );
  }

  const slotIds = new Set<string>();
  for (const slot of stage.slots) {
    if (slotIds.has(slot.id)) {
      addSemanticError(
        errors,
        diagnostics,
        exerciseId,
        `stages.${stage.id}.slots.${slot.id}.id`,
        `${stagePath}: duplicate slot ID "${slot.id}".`,
        "assign a unique slot ID within the stage.",
      );
    }
    slotIds.add(slot.id);
  }

  const cardIds = new Set<string>();
  for (const card of stage.cards) {
    if (cardIds.has(card.id)) {
      addSemanticError(
        errors,
        diagnostics,
        exerciseId,
        `stages.${stage.id}.cards[].id`,
        `${stagePath}: duplicate card or distractor ID "${card.id}".`,
        "assign a unique card or distractor ID within the stage.",
      );
    }
    cardIds.add(card.id);
  }
  for (const distractor of stage.distractors) {
    if (cardIds.has(distractor.id)) {
      addSemanticError(
        errors,
        diagnostics,
        exerciseId,
        `stages.${stage.id}.distractors[].id`,
        `${stagePath}: duplicate card or distractor ID "${distractor.id}".`,
        "assign a unique card or distractor ID within the stage.",
      );
    }
    cardIds.add(distractor.id);
  }

  let hasValidFixedCard = false;
  const fixedCardOwners = new Map<string, string>();
  for (const slot of stage.slots) {
    for (const acceptedId of slot.accept) {
      if (!stage.cards.some((card) => card.id === acceptedId)) {
        addSemanticError(
          errors,
          diagnostics,
          exerciseId,
          `stages.${stage.id}.slots.${slot.id}.accept`,
          `${stagePath} slot "${slot.id}": accepted ID "${acceptedId}" does not reference a card.`,
          "add that ID to cards or remove it from the slot's accept list.",
        );
      }
    }
    if (slot.fixed === undefined) {
      continue;
    }
    if (!slot.accept.includes(slot.fixed)) {
      addSemanticError(
        errors,
        diagnostics,
        exerciseId,
        `stages.${stage.id}.slots.${slot.id}.fixed`,
        `${stagePath} slot "${slot.id}": fixed card "${slot.fixed}" must be in accept.`,
        "set a fixed card that is accepted by its slot.",
      );
    } else if (!stage.cards.some((card) => card.id === slot.fixed)) {
      addSemanticError(
        errors,
        diagnostics,
        exerciseId,
        `stages.${stage.id}.slots.${slot.id}.fixed`,
        `${stagePath} slot "${slot.id}": fixed ID "${slot.fixed}" does not reference a card.`,
        "add the fixed card to cards or choose an existing card.",
      );
    } else {
      hasValidFixedCard = true;
      const previousOwner = fixedCardOwners.get(slot.fixed);
      if (previousOwner) {
        addSemanticError(
          errors,
          diagnostics,
          exerciseId,
          `stages.${stage.id}.slots.${slot.id}.fixed`,
          `${stagePath}: fixed card "${slot.fixed}" is assigned to more than one slot ("${previousOwner}" and "${slot.id}").`,
          "assign each fixed card to only one slot.",
        );
      } else {
        fixedCardOwners.set(slot.fixed, slot.id);
      }
    }
  }
  if (!hasValidFixedCard) {
    addSemanticError(
      errors,
      diagnostics,
      exerciseId,
      `stages.${stage.id}.slots[].fixed`,
      `${stagePath}: at least one slot must have a valid fixed card.`,
      "set at least one slot's fixed value to a card that exists and is accepted.",
    );
  }
  if (!canFillEverySlot(stage.slots)) {
    addSemanticError(
      errors,
      diagnostics,
      exerciseId,
      `stages.${stage.id}.slots[].accept`,
      `${stagePath}: cannot fill every slot with a distinct accepted card.`,
      "make sure every slot accepts a distinct available card.",
    );
  }
  if (stage.distractors.length < stage.distractorCount) {
    addSemanticError(
      errors,
      diagnostics,
      exerciseId,
      `stages.${stage.id}.distractors`,
      `${stagePath}: needs at least ${stage.distractorCount} distractors for distractorCount.`,
      "add enough distinct distractors for distractorCount.",
    );
  }
  for (const [from, to] of stage.edges ?? []) {
    if (!slotIds.has(from) || !slotIds.has(to)) {
      addSemanticError(
        errors,
        diagnostics,
        exerciseId,
        `stages.${stage.id}.edges`,
        `${stagePath}: edge "${from}" to "${to}" must reference existing slot IDs.`,
        "change both edge endpoints to IDs of existing slots.",
      );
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

function validateFigure(
  exercise: GuidedSlotsExercise,
  errors: string[],
  diagnostics: StructuredValidationError[],
): void {
  const figure = exercise.figure;
  if (!figure) return;

  const laterElements = new Map<string, number>();
  figure.elements.forEach((element, index) => {
    if (!laterElements.has(element.id)) laterElements.set(element.id, index);
  });
  const earlierKinds = new Map<string, string>();
  const report = (field: string, message: string, fix: string) =>
    addSemanticError(
      errors,
      diagnostics,
      exercise.id,
      `figure.elements.${field}`,
      `Exercise "${exercise.id}" figure element ${message}`,
      fix,
    );
  const reference = (
    element: Figure["elements"][number],
    field: string,
    id: string,
    allowedKinds: readonly string[],
  ) => {
    const fullField = `${element.id}.${field}`;
    const kind = earlierKinds.get(id);
    if (id === element.id) {
      report(
        fullField,
        `"${element.id}" field "${field}" cannot reference itself; it must reference an earlier ${allowedKinds.join(" or ")} element.`,
        `change "${field}" to the ID of an earlier ${allowedKinds.join(" or ")} element.`,
      );
    } else if (kind === undefined) {
      if (laterElements.has(id)) {
        report(
          fullField,
          `"${element.id}" field "${field}" must reference an earlier element; "${id}" is declared later.`,
          `move "${id}" before "${element.id}" or change the reference to an earlier element ID.`,
        );
      } else {
        report(
          fullField,
          `"${element.id}" field "${field}" references unknown element ID "${id}".`,
          `add "${id}" earlier with an allowed kind, or correct the reference.`,
        );
      }
    } else if (!allowedKinds.includes(kind)) {
      report(
        fullField,
        `"${element.id}" field "${field}" references "${id}" of kind "${kind}"; expected ${allowedKinds.join(" or ")}.`,
        `reference an earlier ${allowedKinds.join(" or ")} element instead.`,
      );
    }
  };
  const referenceList = (
    element: Figure["elements"][number],
    field: string,
    ids: readonly string[],
    allowedKinds: readonly string[],
  ) => {
    const seen = new Set<string>();
    let hasDuplicates = false;
    for (const id of ids) {
      if (seen.has(id)) hasDuplicates = true;
      seen.add(id);
    }
    if (hasDuplicates) {
      report(
        `${element.id}.${field}`,
        `"${element.id}" field "${field}" repeats an element ID in its reference list.`,
        "remove repeated IDs and use distinct references.",
      );
    }
    for (const id of ids) reference(element, field, id, allowedKinds);
  };

  figure.elements.forEach((element) => {
    switch (element.kind) {
      case "pointOn":
        reference(element, "on", element.on, ["segment", "line"]);
        if (
          earlierKinds.get(element.on) === "segment" &&
          (element.ratio < 0 || element.ratio > 1)
        ) {
          report(
            `${element.id}.ratio`,
            `"${element.id}" field "ratio" must be between 0 and 1 inclusive when it references a segment.`,
            "set ratio to a value from 0 to 1 inclusive to keep the point on the segment.",
          );
        }
        break;
      case "segment":
      case "line":
      case "polygon":
      case "angle":
      case "rightAngle":
      case "lengthLabel":
        referenceList(element, "points", element.points, ["point", "pointOn"]);
        break;
      case "circle":
        reference(element, "center", element.center, ["point", "pointOn"]);
        if (element.through !== undefined) {
          reference(element, "through", element.through, ["point", "pointOn"]);
        }
        break;
      case "parallelMarks":
        referenceList(element, "segments", element.segments, ["segment"]);
        break;
      case "functionGraph": {
        const allowed = ["x", ...[...earlierKinds].filter(([, kind]) => kind === "slider").map(([id]) => id)];
        try {
          validateExpression(element.expr, allowed);
        } catch (error) {
          const reason = error instanceof Error ? error.message : String(error);
          const variable = reason.match(/Variable "([^"]+)"/)?.[1];
          const laterSlider = variable !== undefined &&
            figure.elements.some((candidate) =>
              candidate.kind === "slider" &&
              candidate.id === variable &&
              laterElements.get(candidate.id)! > figure.elements.indexOf(element),
            );
          const message = laterSlider
            ? `Exercise "${exercise.id}" figure element "${element.id}" field "expr": variable "${variable}" refers to a slider declared later; use x or an earlier slider ID.`
            : `Exercise "${exercise.id}" figure element "${element.id}" field "expr": ${reason}`;
          addSemanticError(
            errors,
            diagnostics,
            exercise.id,
            `figure.elements.${element.id}.expr`,
            message,
            laterSlider
              ? `move slider "${variable}" before "${element.id}" or change the expression.`
              : "correct the expression syntax and use only x or earlier slider IDs.",
          );
        }
        break;
      }
    }
    if (!earlierKinds.has(element.id)) earlierKinds.set(element.id, element.kind);
  });
}

function validateExercises(
  pack: CoursePack,
  errors: string[],
  allSkills: readonly Skill[] = pack.skills,
  allExercises: readonly GuidedSlotsExercise[] = pack.exercises,
  allowDrafts = false,
  diagnostics: StructuredValidationError[] = [],
  failedEntities: FailedEntityKinds = new Map(),
  incompleteExerciseFiles = false,
): void {
  const skills = new Map(allSkills.map((skill) => [skill.id, skill]));
  const incompletePracticeContext =
    incompleteExerciseFiles ||
    [...failedEntities.values()].some((kinds) => kinds.has("exercise"));
  const practiceCounts = new Map<string, number>();
  for (const exercise of pack.exercises) {
    if (!allowDrafts && exercise.status !== "published") {
      addSemanticError(
        errors,
        diagnostics,
        exercise.id,
        "status",
        `Exercise "${exercise.id}" in a course pack must be published.`,
        "publish the exercise or remove it from the course pack.",
      );
    }
  }
  for (const exercise of pack.exercises) {
    const stageIds = new Set<string>();
    exercise.stages.forEach((stage, index) => {
      if (stageIds.has(stage.id)) {
        addSemanticError(
          errors,
          diagnostics,
          exercise.id,
          `stages.${stage.id}.id`,
          `Exercise "${exercise.id}" has duplicate stage ID "${stage.id}".`,
          "assign a unique stage ID within the exercise.",
        );
      }
      stageIds.add(stage.id);
      validateStage(stage, index, exercise.id, skills, errors, diagnostics, failedEntities);
      const skill = skills.get(stage.skillId);
      if (
        exercise.status === "published" &&
        skill?.status !== "published" &&
        !failedEntities.get(stage.skillId)?.has("skill")
      ) {
        addSemanticError(
          errors,
          diagnostics,
          exercise.id,
          `stages.${stage.id}.skillId`,
          `Published exercise "${exercise.id}" requires published skill "${stage.skillId}".`,
          "publish the referenced skill or keep this exercise in draft.",
        );
      }
    });

    const figureIds = new Set<string>();
    for (const element of exercise.figure?.elements ?? []) {
      if (figureIds.has(element.id)) {
        addSemanticError(
          errors,
          diagnostics,
          exercise.id,
          `figure.elements.${element.id}.id`,
          `Exercise "${exercise.id}" figure has duplicate element ID "${element.id}".`,
          "assign a unique element ID within the figure.",
        );
      }
      figureIds.add(element.id);
    }
    validateFigure(exercise, errors, diagnostics);

    for (const check of exercise.checks ?? []) {
      try {
        if (!evaluateCheck(check)) {
          addSemanticError(
            errors,
            diagnostics,
            exercise.id,
            "checks",
            `Exercise "${exercise.id}" check "${check}" evaluates to false.`,
            "correct the check or the stated mathematical result.",
          );
        }
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        addSemanticError(
          errors,
          diagnostics,
          exercise.id,
          "checks",
          `Exercise "${exercise.id}" check "${check}" cannot be evaluated: ${reason}`,
          "correct the check syntax to use two valid expressions separated by ==.",
        );
      }
    }
  }
  for (const exercise of allExercises) {
    if (exercise.status !== "published") continue;
    for (const stage of exercise.stages) {
      practiceCounts.set(stage.skillId, (practiceCounts.get(stage.skillId) ?? 0) + 1);
    }
  }
  for (const skill of allSkills) {
    if (
      !incompletePracticeContext &&
      skill.status === "published" &&
      (practiceCounts.get(skill.id) ?? 0) < 2
    ) {
      addSemanticError(
        errors,
        diagnostics,
        skill.id,
        "practiceItems",
        `Published skill "${skill.id}" needs at least two published practice items.`,
        "add a second published practice stage or keep the skill in draft.",
      );
    }
  }
}

function validatePackReferences(
  pack: CoursePack,
  errors: string[],
  allCourses: readonly Course[] = [pack.course],
  allowDrafts = false,
  diagnostics: StructuredValidationError[] = [],
  failedEntities: FailedEntityKinds = new Map(),
): void {
  const courseId = pack.course.id;
  const courses = new Map(allCourses.map((course) => [course.id, course]));
  const topicCourses = new Map(
    allCourses.flatMap((course) => course.topics.map((topic) => [topic.id, course.id] as const)),
  );
  if (!allowDrafts && pack.course.status !== "published") {
    addSemanticError(
      errors,
      diagnostics,
      courseId,
      "status",
      `Course "${courseId}" in a course pack must be published.`,
      "publish the course or remove it from the course pack.",
    );
  }

  for (const skill of pack.skills) {
    if (!allowDrafts && skill.status !== "published") {
      addSemanticError(
        errors,
        diagnostics,
        skill.id,
        "status",
        `Skill "${skill.id}" in a course pack must be published.`,
        "publish the skill or remove it from the course pack.",
      );
    }
    if (!skill.courseIds.includes(courseId)) {
      addSemanticError(
        errors,
        diagnostics,
        skill.id,
        "courseIds",
        `Skill "${skill.id}" must include course "${courseId}" in courseIds.`,
        "add the course ID to courseIds or move the skill to its associated course pack.",
      );
    }
    const uniqueCourseIds = new Set(skill.courseIds);
    for (const skillCourseId of uniqueCourseIds) {
      if (skill.courseIds.filter((candidate) => candidate === skillCourseId).length > 1) {
        addSemanticError(
          errors,
          diagnostics,
          skill.id,
          "courseIds",
          `Skill "${skill.id}" has duplicate course ID "${skillCourseId}".`,
          "remove duplicate course IDs from courseIds.",
        );
      }
    }
    const uniqueTopicIds = new Set(skill.topicIds);
    for (const topicId of uniqueTopicIds) {
      if (skill.topicIds.filter((candidate) => candidate === topicId).length > 1) {
        addSemanticError(
          errors,
          diagnostics,
          skill.id,
          "topicIds",
          `Skill "${skill.id}" has duplicate topic ID "${topicId}".`,
          "remove duplicate topic IDs from topicIds.",
        );
      }
    }
    for (const skillCourseId of uniqueCourseIds) {
      if (!courses.has(skillCourseId) && !failedEntities.get(skillCourseId)?.has("course")) {
        addSemanticError(
          errors,
          diagnostics,
          skill.id,
          "courseIds",
          `Skill "${skill.id}" references unknown course "${skillCourseId}"; provide the full content context to resolve cross-course references.`,
          "correct courseIds or provide the full content context containing that course.",
        );
        continue;
      }
      const associatedCourse = courses.get(skillCourseId);
      if (
        skill.status === "published" &&
        associatedCourse &&
        associatedCourse.status !== "published"
      ) {
        addSemanticError(
          errors,
          diagnostics,
          skill.id,
          "courseIds",
          `Published skill "${skill.id}" requires associated course "${skillCourseId}" to be published.`,
          "publish the associated course or retire this skill.",
        );
      }
      if (
        !failedEntities.get(skillCourseId)?.has("course") &&
        !skill.topicIds.some((topicId) => topicCourses.get(topicId) === skillCourseId)
      ) {
        addSemanticError(
          errors,
          diagnostics,
          skill.id,
          "topicIds",
          `Skill "${skill.id}" must reference at least one topic in associated course "${skillCourseId}".`,
          "add a topic from this associated course to topicIds.",
        );
      }
    }
    for (const topicId of uniqueTopicIds) {
      const topicCourseId = topicCourses.get(topicId);
      if (
        !topicCourseId &&
        !failedEntities.get(topicId)?.has("topic") &&
        !failedEntities.get(topicId)?.has("course")
      ) {
        addSemanticError(
          errors,
          diagnostics,
          skill.id,
          "topicIds",
          `Skill "${skill.id}" references unknown topic "${topicId}" in its associated courses; correct topicIds or add that topic.`,
          "correct topicIds or add the referenced topic to an associated course.",
        );
      } else if (topicCourseId && !uniqueCourseIds.has(topicCourseId)) {
        addSemanticError(
          errors,
          diagnostics,
          skill.id,
          "topicIds",
          `Skill "${skill.id}" topicIds references topic "${topicId}" outside its associated courses; correct topicIds.`,
          "remove the topic from topicIds or add its owning course to courseIds.",
        );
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

function validateCatalogPacks(catalog: ContentCatalog, label: string, errors: string[]): void {
  const courseIds = new Set<string>();
  for (const pack of catalog.packs) {
    if (courseIds.has(pack.courseId)) {
      errors.push(`${label} catalog contains duplicate pack entries for course "${pack.courseId}".`);
    }
    courseIds.add(pack.courseId);
  }
}

function validatePackAgainstCatalog(
  pack: CoursePack,
  rawPackInput: unknown,
  catalogInput: unknown,
  errors: string[],
): void {
  const parsed = CatalogSchema.safeParse(catalogInput);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      errors.push(`Catalog ${pathText(issue.path)}: ${issue.message}`);
    }
    return;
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
}

function validateTombstoneReplacements(
  pack: CoursePack,
  errors: string[],
  allSkills: readonly Skill[] = pack.skills,
  previousCatalog?: unknown,
  diagnostics: StructuredValidationError[] = [],
): void {
  const publishedIds = new Set<string>();
  for (const skill of allSkills) {
    if (skill.status === "published") {
      publishedIds.add(skill.id);
    }
  }
  const catalog = previousCatalog === undefined ? undefined : CatalogSchema.safeParse(previousCatalog);
  if (catalog?.success) {
    for (const entry of catalog.data.entries) {
      if (entry.status === "published") {
        publishedIds.add(entry.id);
      }
    }
  }
  for (const tombstone of pack.tombstones) {
    publishedIds.delete(tombstone.id);
  }
  for (const tombstone of pack.tombstones) {
    if (tombstone.replacedBy !== undefined && (
      tombstone.replacedBy === tombstone.id || !publishedIds.has(tombstone.replacedBy)
    )) {
      addSemanticError(
        errors,
        diagnostics,
        tombstone.id,
        "replacedBy",
        `Tombstone "${tombstone.id}" replacement "${tombstone.replacedBy}" must reference a published item that is different and not tombstoned in the current all-content set.`,
        "set replacedBy to a different published item that is not tombstoned.",
      );
    }
  }
}

function validateSkillReplacements(
  skills: readonly Skill[],
  errors: string[],
  diagnostics: StructuredValidationError[],
  failedEntities: FailedEntityKinds,
): void {
  const byId = new Map(skills.map((skill) => [skill.id, skill]));
  for (const skill of skills) {
    if (skill.status !== "retired" || skill.replacedBy === undefined) continue;
    const replacement = byId.get(skill.replacedBy);
    if (
      skill.replacedBy === skill.id ||
      (replacement?.status !== "published" && !failedEntities.get(skill.replacedBy)?.has("skill"))
    ) {
      addSemanticError(
        errors,
        diagnostics,
        skill.id,
        "replacedBy",
        `Retired skill "${skill.id}" replacement "${skill.replacedBy}" must name a different published skill; replacement chains are not allowed.`,
        "set replacedBy to a different currently published skill, not a retired skill.",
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

export function validateCoursePackWithDiagnostics(
  input: unknown,
  previousCatalog?: unknown,
  previousPack?: unknown,
  externalContext?: {
    courses: readonly Course[];
    skills: readonly Skill[];
    exercises: readonly GuidedSlotsExercise[];
    allowDrafts?: boolean;
    incompleteExerciseFiles?: boolean;
  },
  failedEntities: FailedEntityKinds = new Map(),
): DetailedValidationResult {
  const parsed = CoursePackSchema.safeParse(input);
  if (!parsed.success) {
    const diagnostics = parsed.error.issues.map((issue) =>
      schemaDiagnostic(input, issue.path, issue.message),
    );
    return {
      result: result(diagnostics.map(({ message }) => message)),
      diagnostics,
    };
  }

  const pack = parsed.data;
  const errors: string[] = [];
  const diagnostics: StructuredValidationError[] = [];
  const allCourses = externalContext?.courses ?? [pack.course];
  const allSkills = externalContext?.skills ?? pack.skills;
  const allExercises = externalContext?.exercises ?? pack.exercises;
  validatePackEntityIds(pack, errors, diagnostics);
  validatePrerequisites(allSkills, errors, diagnostics, failedEntities);
  validateSkillReplacements(allSkills, errors, diagnostics, failedEntities);
  const allowDrafts = externalContext?.allowDrafts ?? false;
  validatePackReferences(pack, errors, allCourses, allowDrafts, diagnostics, failedEntities);
  validateExercises(
    pack,
    errors,
    allSkills,
    allExercises,
    allowDrafts,
    diagnostics,
    failedEntities,
    externalContext?.incompleteExerciseFiles,
  );
  if (previousCatalog !== undefined) {
    validatePackAgainstCatalog(pack, input, previousCatalog, errors);
  }
  validateTombstoneReplacements(pack, errors, allSkills, previousCatalog, diagnostics);
  if (previousPack !== undefined) {
    validatePreviousPack(pack, input, previousPack, errors);
  }
  return { result: result(errors), diagnostics };
}

export function validateCoursePack(
  input: unknown,
  previousCatalog?: unknown,
  previousPack?: unknown,
  externalContext?: {
    courses: readonly Course[];
    skills: readonly Skill[];
    exercises: readonly GuidedSlotsExercise[];
    allowDrafts?: boolean;
    incompleteExerciseFiles?: boolean;
  },
): ValidationResult {
  return validateCoursePackWithDiagnostics(input, previousCatalog, previousPack, externalContext).result;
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
    validateCatalogPacks(currentParsed.data, "Current", errors);
  }
  if (!previousParsed.success) {
    for (const issue of previousParsed.error.issues) {
      errors.push(`Previous catalog ${pathText(issue.path)}: ${issue.message}`);
    }
  } else {
    validateCatalogEntries(previousParsed.data, "Previous", errors);
    validateCatalogPacks(previousParsed.data, "Previous", errors);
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

  const currentPacks = new Map(currentParsed.data.packs.map((pack) => [pack.courseId, pack]));
  for (const previous of previousParsed.data.packs) {
    const current = currentPacks.get(previous.courseId);
    if (!current) {
      errors.push(
        `Previously cataloged pack for course "${previous.courseId}" is missing; keep its last version entry.`,
      );
      continue;
    }
    if (current.version < previous.version) {
      errors.push(
        `Course pack "${previous.courseId}" version cannot decrease below ${previous.version}.`,
      );
    } else if (current.contentHash === previous.contentHash && current.version !== previous.version) {
      errors.push(
        `Course pack "${previous.courseId}" version may increase only when pack content changes.`,
      );
    } else if (current.contentHash !== previous.contentHash && current.version <= previous.version) {
      errors.push(
        `Changed course pack "${previous.courseId}" must increase version above ${previous.version}.`,
      );
    }
  }
  return result(errors);
}
