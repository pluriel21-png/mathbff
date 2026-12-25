// @vitest-environment node

import { describe, expect, it } from "vitest";
import { validateCoursePack } from "../src/validator.js";

function makeExercise(id: string, skillId = "skill-test") {
  return {
    schemaVersion: 1,
    type: "guided-slots",
    id,
    version: 1,
    status: "published",
    statement: { title: "Title", text: "Text", known: [], goal: "Goal" },
    stages: [
      {
        id: "stage",
        skillId,
        title: "Question",
        description: "Description",
        solution: ["Solution"],
        slots: [
          {
            id: "slot",
            label: "Answer",
            accept: ["answer"],
            fixed: "answer",
            hints: ["First", "Second", "Third"],
          },
        ],
        cards: [{ id: "answer", text: "Answer" }],
        distractors: [
          { id: "wrong-1", text: "Wrong", diagnostic: "Try again." },
          { id: "wrong-2", text: "Wrong", diagnostic: "Try again." },
          { id: "wrong-3", text: "Wrong", diagnostic: "Try again." },
        ],
      },
    ],
    solution: ["Solution"],
  };
}

function makePack() {
  return {
    schemaVersion: 1,
    version: 1,
    course: {
      schemaVersion: 1,
      id: "course-test",
      version: 1,
      status: "published",
      title: "Course",
      topics: [{ id: "topic-test", title: "Topic" }],
    },
    skills: [
      {
        schemaVersion: 1,
        id: "skill-test",
        version: 1,
        status: "published",
        courseIds: ["course-test"],
        topicIds: ["topic-test"],
        title: "Skill",
        prerequisites: [],
      },
    ],
    exercises: [
      makeExercise("exercise-test"),
      makeExercise("exercise-test-2"),
      makeExercise("exercise-test-3"),
    ],
    tombstones: [] as Array<{
      schemaVersion: number;
      id: string;
      version: number;
      status: "retired";
    }>,
  };
}

describe("previous pack identity retention", () => {
  it.each([
    ["course", (pack: ReturnType<typeof makePack>) => ({
      ...pack,
      course: { ...pack.course, id: "course-next" },
      skills: pack.skills.map((skill) => ({
        ...skill,
        courseIds: ["course-next"],
      })),
    })],
    ["topic", (pack: ReturnType<typeof makePack>) => ({
      ...pack,
      course: {
        ...pack.course,
        topics: [{ id: "topic-next", title: "New topic" }],
      },
      skills: pack.skills.map((skill) => ({
        ...skill,
        topicIds: ["topic-next"],
      })),
    })],
    ["skill", (pack: ReturnType<typeof makePack>) => ({
      ...pack,
      skills: [{ ...pack.skills[0], id: "skill-next" }],
      exercises: pack.exercises.map((exercise) => ({
        ...exercise,
        stages: exercise.stages.map((stage) => ({
          ...stage,
          skillId: "skill-next",
        })),
      })),
    })],
  ])("requires the previous %s to remain as an entity or tombstone", (_kind, revise) => {
    const previous = makePack();
    const current = { ...revise(previous), version: previous.version + 1 };

    const result = validateCoursePack(current, undefined, previous);

    expect(result.errors.join("\n")).toMatch(/previously published ID .*missing.*retired tombstone/i);
  });

  it("rejects dropping a tombstone from the next pack", () => {
    const previous = {
      ...makePack(),
      tombstones: [
        {
          schemaVersion: 1,
          id: "retired-item",
          version: 2,
          status: "retired" as const,
        },
      ],
    };
    const current = { ...previous, version: previous.version + 1, tombstones: [] };

    const result = validateCoursePack(current, undefined, previous);

    expect(result.errors.join("\n")).toMatch(/previously retired ID "retired-item".*retired tombstone/i);
  });

  it("does not allow a previously retired ID to return as a published entity", () => {
    const previous = {
      ...makePack(),
      tombstones: [
        {
          schemaVersion: 1,
          id: "retired-item",
          version: 2,
          status: "retired" as const,
        },
      ],
    };
    const current = {
      ...previous,
      version: previous.version + 1,
      exercises: [...previous.exercises, makeExercise("retired-item")],
      tombstones: [],
    };

    const result = validateCoursePack(current, undefined, previous);

    expect(result.errors.join("\n")).toMatch(/retired ID "retired-item".*cannot return as a published entity/i);
  });

  it("does not allow a published ID to be reused for a different entity type", () => {
    const previous = makePack();
    const current = {
      ...previous,
      version: previous.version + 1,
      skills: [{ ...previous.skills[0], id: "skill-next" }],
      exercises: [
        ...previous.exercises.map((exercise) => ({
          ...exercise,
          stages: exercise.stages.map((stage) => ({
            ...stage,
            skillId: "skill-next",
          })),
        })),
        makeExercise("skill-test", "skill-next"),
      ],
    };

    const result = validateCoursePack(current, undefined, previous);

    expect(result.errors.join("\n")).toMatch(/previously published ID "skill-test".*skill.*exercise/i);
  });

  it("allows a previous published entity to be retained as a tombstone", () => {
    const previous = makePack();
    const current = {
      ...previous,
      version: previous.version + 1,
      exercises: previous.exercises.slice(0, 2),
      tombstones: [
        {
          schemaVersion: 1,
          id: "exercise-test-3",
          version: 2,
          status: "retired" as const,
        },
      ],
    };

    const result = validateCoursePack(current, undefined, previous);

    expect(result.valid).toBe(true);
  });
});
