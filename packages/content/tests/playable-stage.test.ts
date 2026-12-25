// @vitest-environment node

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { GuidedSlotsExercise } from "../src/schemas.ts";
import { validateCoursePack } from "../src/validator.js";

const hints: [string, string, string] = ["First", "Second", "Third"];

const thalesExamples = [
  "thales.exercise.json",
  "thales-non-parallel.exercise.json",
  "thales-missing-alignment.exercise.json",
].map((fileName) => {
  const filePath = path.join(process.cwd(), "docs/spec/examples", fileName);
  return {
    ...(JSON.parse(readFileSync(filePath, "utf8")) as GuidedSlotsExercise),
    status: "published" as const,
  };
});

function makePack(exercises: GuidedSlotsExercise[]) {
  return {
    schemaVersion: 1,
    version: 1,
    course: {
      schemaVersion: 1,
      id: "3e-maths",
      version: 1,
      status: "published",
      title: "Mathématiques 3e",
      topics: [{ id: "thales", title: "Théorème de Thalès" }],
    },
    skills: [
      {
        schemaVersion: 1,
        id: "thales-recognise",
        version: 1,
        status: "published",
        courseIds: ["3e-maths"],
        topicIds: ["thales"],
        title: "Reconnaître une configuration de Thalès",
        prerequisites: [],
      },
    ],
    exercises,
    tombstones: [],
  };
}

describe("playable guided stages", () => {
  it("accepts all three Thales examples, including the two acceptable ratio cards", () => {
    const ratioSlot = thalesExamples[0]?.stages[0]?.slots.find((slot) => slot.id === "ratio");
    expect(ratioSlot?.accept).toEqual(["ratio", "inverse"]);

    expect(validateCoursePack(makePack(thalesExamples))).toEqual({ valid: true, errors: [] });
  });

  it("validates a large dense stage with enough distinct accepted cards", () => {
    const cardIds = Array.from({ length: 600 }, (_, index) => `card-${index}`);
    const largeStage = {
      id: "large-stage",
      skillId: "thales-recognise",
      title: "Question",
      description: "Description",
      solution: ["Solution"],
      distractorCount: 3,
      slots: cardIds.map((cardId, index) => ({
        id: `slot-${index}`,
        label: `Slot ${index}`,
        accept: cardIds,
        ...(index === 0 ? { fixed: cardId } : {}),
        hints,
      })),
      cards: cardIds.map((id) => ({ id, text: id })),
      distractors: [
        { id: "wrong-1", text: "Wrong", diagnostic: "Try again." },
        { id: "wrong-2", text: "Wrong", diagnostic: "Try again." },
        { id: "wrong-3", text: "Wrong", diagnostic: "Try again." },
      ],
    };
    const smallStage = {
      id: "second-stage",
      skillId: "thales-recognise",
      title: "Question",
      description: "Description",
      given: "Earlier result.",
      solution: ["Solution"],
      distractorCount: 3,
      slots: [
        {
          id: "answer-slot",
          label: "Answer",
          accept: ["answer"],
          fixed: "answer",
          hints,
        },
      ],
      cards: [{ id: "answer", text: "Answer" }],
      distractors: [
        { id: "small-wrong-1", text: "Wrong", diagnostic: "Try again." },
        { id: "small-wrong-2", text: "Wrong", diagnostic: "Try again." },
        { id: "small-wrong-3", text: "Wrong", diagnostic: "Try again." },
      ],
    };
    const exercise: GuidedSlotsExercise = {
      schemaVersion: 1,
      type: "guided-slots",
      id: "large-stage-exercise",
      version: 1,
      status: "published",
      statement: { title: "Title", text: "Text", known: [], goal: "Goal" },
      stages: [largeStage, smallStage],
      solution: ["Solution"],
    };

    expect(validateCoursePack(makePack([exercise]))).toEqual({ valid: true, errors: [] });
  });
});
