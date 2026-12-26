// @vitest-environment node

import { describe, expect, it } from "vitest";
import {
  CourseSchema,
  GuidedSlotsExerciseSchema,
  SkillSchema,
} from "../src/schemas.js";
import {
  validateCatalogTransition,
  validateCoursePack,
  validateCoursePackWithDiagnostics,
} from "../src/validator.js";

const coursePack = {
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
    makeExercise("exercise-test", ["2^3 == 8"]),
    makeExercise("exercise-test-2", []),
  ],
  tombstones: [],
};

function makeExercise(id: string, checks: string[]) {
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
        skillId: "skill-test",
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
    ...(checks.length > 0 ? { checks } : {}),
  };
}

describe("numerical exercise checks", () => {
  it("reports a false check with its exercise ID and expression", () => {
    const input = {
      ...coursePack,
      exercises: [makeExercise("exercise-false-check", ["1 == 2"]), coursePack.exercises[1]],
    };

    const result = validateCoursePack(input);

    expect(result.valid).toBe(false);
    expect(result.errors.join("\n")).toMatch(/exercise-false-check.*check.*1 == 2.*false/i);
  });

  it("reports an unparsable check with its exercise ID and expression", () => {
    const input = {
      ...coursePack,
      exercises: [makeExercise("exercise-invalid-check", ["1 + == 2"]), coursePack.exercises[1]],
    };

    const result = validateCoursePack(input);

    expect(result.valid).toBe(false);
    expect(result.errors.join("\n")).toMatch(/exercise-invalid-check.*check.*1 \+ == 2/i);
  });

  it("requires a tombstone version increase when its replacement changes in a previous pack", () => {
    const previousPack = {
      ...coursePack,
      tombstones: [
        {
          schemaVersion: 1,
          id: "retired-skill",
          version: 2,
          status: "retired",
        },
      ],
    };
    const currentPack = {
      ...previousPack,
      version: 2,
      tombstones: [{ ...previousPack.tombstones[0], replacedBy: "skill-test" }],
    };

    const result = validateCoursePack(currentPack, undefined, previousPack);

    expect(result.errors.join("\n")).toMatch(/retired-skill.*increase version/i);
  });

  it("rejects a tombstone version decrease compared with the previous pack", () => {
    const previousPack = {
      ...coursePack,
      tombstones: [
        {
          schemaVersion: 1,
          id: "retired-skill",
          version: 2,
          status: "retired",
        },
      ],
    };
    const currentPack = {
      ...previousPack,
      version: 2,
      tombstones: [{ ...previousPack.tombstones[0], version: 1 }],
    };

    const result = validateCoursePack(currentPack, undefined, previousPack);

    expect(result.errors.join("\n")).toMatch(/retired-skill.*version cannot decrease/i);
  });

  it("requires a tombstone when a previously published exercise is removed from a pack", () => {
    const previousPack = {
      ...coursePack,
      exercises: [...coursePack.exercises, makeExercise("exercise-retired", [])],
    };
    const currentPack = {
      ...previousPack,
      version: previousPack.version + 1,
      exercises: previousPack.exercises.filter((exercise) => exercise.id !== "exercise-retired"),
    };

    const result = validateCoursePack(currentPack, undefined, previousPack);

    expect(result.valid).toBe(false);
    expect(result.errors.join("\n")).toMatch(/exercise-retired.*retired tombstone/i);
  });

  it("requires a tombstone when a previously published skill disappears from a pack", () => {
    const previousPack = coursePack;
    const currentPack = {
      ...previousPack,
      version: previousPack.version + 1,
      skills: [{ ...previousPack.skills[0], id: "skill-current" }],
      exercises: previousPack.exercises.map((exercise) => ({
        ...exercise,
        stages: exercise.stages.map((stage) => ({ ...stage, skillId: "skill-current" })),
      })),
    };

    const result = validateCoursePack(currentPack, undefined, previousPack);

    expect(result.valid).toBe(false);
    expect(result.errors.join("\n")).toMatch(/skill-test.*retired tombstone/i);
  });

  it("requires a tombstone when a previously published course disappears from a pack", () => {
    const previousPack = coursePack;
    const currentPack = {
      ...previousPack,
      version: previousPack.version + 1,
      course: { ...previousPack.course, id: "course-current" },
      skills: previousPack.skills.map((skill) => ({
        ...skill,
        courseIds: ["course-current"],
      })),
    };

    const result = validateCoursePack(currentPack, undefined, previousPack);

    expect(result.valid).toBe(false);
    expect(result.errors.join("\n")).toMatch(/course-test.*retired tombstone/i);
  });
});

describe("catalog and tombstone regression checks", () => {
  it("rejects a retired catalog ID used by a course topic", () => {
    const catalog = {
      schemaVersion: 1,
      packs: [],
      entries: [
        {
          id: "topic-test",
          version: 1,
          contentHash: "a".repeat(64),
          status: "retired",
        },
      ],
    };

    const result = validateCoursePack(coursePack, catalog);

    expect(result.errors.join("\n")).toMatch(/retired ID "topic-test".*cannot be reused/i);
  });

  it.each([
    ["missing", "does-not-exist", undefined],
    ["self-referential", "retired-item", undefined],
    [
      "retired catalog target",
      "retired-target",
      {
        schemaVersion: 1,
        packs: [],
        entries: [
          {
            id: "retired-target",
            version: 1,
            contentHash: "b".repeat(64),
            status: "retired",
          },
        ],
      },
    ],
  ])("rejects a tombstone with a %s replacement", (_description, replacedBy, catalog) => {
    const input = {
      ...coursePack,
      tombstones: [
        {
          schemaVersion: 1,
          id: "retired-item",
          version: 2,
          status: "retired",
          replacedBy,
        },
      ],
    };

    const result = validateCoursePack(input, catalog);

    expect(result.errors.join("\n")).toMatch(/replacement.*must reference a published item/i);
  });

  it("does not cascade a replacedBy error when the replacement skill failed schema validation", () => {
    const retiredSkill = {
      ...coursePack.skills[0],
      id: "retired-skill",
      status: "retired",
      replacedBy: "broken-skill",
    };
    const input = { ...coursePack, skills: [...coursePack.skills, retiredSkill] };
    const failedEntities = new Map<
      string,
      ReadonlySet<"course" | "topic" | "skill" | "exercise">
    >([["broken-skill", new Set(["skill"])]]);

    const validation = validateCoursePackWithDiagnostics(
      input,
      undefined,
      undefined,
      undefined,
      failedEntities,
    );

    expect(validation.result.errors.join("\n")).not.toMatch(/retired-skill.*replacement.*broken-skill/i);
    expect(validation.diagnostics.some((diagnostic) => diagnostic.entityId === "retired-skill" && diagnostic.field === "replacedBy")).toBe(false);
  });

  it("reports a structured diagnostic when one fixed card is assigned to multiple slots", () => {
    const exercise = makeExercise("exercise-duplicate-fixed-card", []);
    const stage = exercise.stages[0]!;
    const input = {
      ...coursePack,
      exercises: [
        {
          ...exercise,
          stages: [
            {
              ...stage,
              slots: [
                ...stage.slots,
                { ...stage.slots[0]!, id: "second-slot" },
              ],
            },
          ],
        },
        coursePack.exercises[1],
      ],
    };

    const validation = validateCoursePackWithDiagnostics(input);

    expect(validation.diagnostics).toContainEqual(
      expect.objectContaining({
        entityId: "exercise-duplicate-fixed-card",
        field: "stages.stage.slots.second-slot.fixed",
        message: expect.stringMatching(/fixed card "answer" is assigned to more than one slot/i),
        fix: expect.stringMatching(/assign each fixed card to only one slot/i),
      }),
    );
  });

  it("accepts a replacement published in the current pack", () => {
    const input = {
      ...coursePack,
      tombstones: [
        {
          schemaVersion: 1,
          id: "retired-item",
          version: 2,
          status: "retired",
          replacedBy: "skill-test",
        },
      ],
    };

    expect(validateCoursePack(input).valid).toBe(true);
  });

  it("accepts a replacement only when its published skill is present in external content", () => {
    const catalog = {
      schemaVersion: 1,
      packs: [],
      entries: [
        {
          id: "catalog-replacement",
          version: 1,
          contentHash: "c".repeat(64),
          status: "published",
        },
      ],
    };
    const input = {
      ...coursePack,
      tombstones: [
        {
          schemaVersion: 1,
          id: "retired-item",
          version: 2,
          status: "retired",
          replacedBy: "catalog-replacement",
        },
      ],
    };

    const replacementSkill = {
      ...coursePack.skills[0],
      id: "catalog-replacement",
    };
    const replacementExercises = ["replacement-practice-1", "replacement-practice-2"].map(
      (id) => ({
        ...makeExercise(id, []),
        stages: makeExercise(id, []).stages.map((stage) => ({
          ...stage,
          skillId: "catalog-replacement",
        })),
      }),
    );

    expect(
      validateCoursePack(input, catalog, undefined, {
        courses: [CourseSchema.parse(coursePack.course)],
        skills: [
          ...coursePack.skills.map((item) => SkillSchema.parse(item)),
          SkillSchema.parse(replacementSkill),
        ],
        exercises: [
          ...coursePack.exercises.map((item) => GuidedSlotsExerciseSchema.parse(item)),
          ...replacementExercises.map((item) => GuidedSlotsExerciseSchema.parse(item)),
        ],
      }).valid,
    ).toBe(true);
  });

  it("accepts a replacement whose published status is known from the baseline catalog", () => {
    const catalog = {
      schemaVersion: 1,
      packs: [],
      entries: [
        {
          id: "catalog-only-replacement",
          version: 1,
          contentHash: "9".repeat(64),
          status: "published",
        },
      ],
    };
    const input = {
      ...coursePack,
      tombstones: [
        {
          schemaVersion: 1,
          id: "retired-item",
          version: 2,
          status: "retired",
          replacedBy: "catalog-only-replacement",
        },
      ],
    };

    expect(validateCoursePack(input, catalog).valid).toBe(true);
  });

  it("requires external content to resolve courses in a cross-course pack", () => {
    const crossCoursePack = {
      ...coursePack,
      skills: [
        {
          ...coursePack.skills[0],
          courseIds: ["course-test", "another-course"],
          topicIds: ["topic-test", "another-topic"],
        },
      ],
    };

    const result = validateCoursePack(crossCoursePack);

    expect(result.valid).toBe(false);
    expect(result.errors.join("\n")).toMatch(
      /unknown course "another-course".*provide the full content context/i,
    );
  });

  it("requires every prerequisite of a published skill to be published", () => {
    const input = {
      ...coursePack,
      skills: [
        ...coursePack.skills,
        {
          ...coursePack.skills[0],
          id: "skill-with-draft-prerequisite",
          prerequisites: ["draft-prerequisite"],
        },
        {
          ...coursePack.skills[0],
          id: "draft-prerequisite",
          status: "draft",
        },
      ],
    };

    const result = validateCoursePack(input);

    expect(result.errors.join("\n")).toMatch(
      /published skill "skill-with-draft-prerequisite".*prerequisite "draft-prerequisite".*published/i,
    );
  });

  it("validates each pack exercise even when external context supplies reference exercises", () => {
    const draftExercise = {
      ...makeExercise("draft-pack-exercise", ["1 == 2"]),
      status: "draft",
      stages: makeExercise("draft-pack-exercise", ["1 == 2"]).stages.map((stage) => ({
        ...stage,
        skillId: "unknown-pack-skill",
      })),
    };
    const context = {
      courses: [CourseSchema.parse(coursePack.course)],
      skills: [SkillSchema.parse(coursePack.skills[0])],
      exercises: coursePack.exercises.map((exercise) =>
        GuidedSlotsExerciseSchema.parse(exercise),
      ),
    };

    const result = validateCoursePack(
      { ...coursePack, exercises: [draftExercise] },
      undefined,
      undefined,
      context,
    );

    expect(result.valid).toBe(false);
    expect(result.errors.join("\n")).toMatch(/draft-pack-exercise.*must be published/i);
    expect(result.errors.join("\n")).toMatch(/draft-pack-exercise.*unknown skill "unknown-pack-skill"/i);
    expect(result.errors.join("\n")).toMatch(/draft-pack-exercise.*1 == 2.*false/i);
  });

  it("rejects a baseline replacement that is tombstoned in the current pack", () => {
    const catalog = {
      schemaVersion: 1,
      packs: [],
      entries: [
        {
          id: "b",
          version: 1,
          contentHash: "d".repeat(64),
          status: "published",
        },
      ],
    };
    const input = {
      ...coursePack,
      tombstones: [
        {
          schemaVersion: 1,
          id: "a",
          version: 1,
          status: "retired",
          replacedBy: "b",
        },
        {
          schemaVersion: 1,
          id: "b",
          version: 2,
          status: "retired",
        },
      ],
    };

    const withBaseline = validateCoursePack(input, catalog);
    const withoutBaseline = validateCoursePack(input);

    expect(withBaseline.valid).toBe(false);
    expect(withBaseline.errors.join("\n")).toMatch(
      /tombstone "a" replacement "b".*published item.*not tombstoned/i,
    );
    expect(withoutBaseline.valid).toBe(false);
  });

  it("rejects a replacement chain when the baseline still calls the intermediate item published", () => {
    const catalog = {
      schemaVersion: 1,
      packs: [],
      entries: [
        {
          id: "b",
          version: 1,
          contentHash: "e".repeat(64),
          status: "published",
        },
        {
          id: "c",
          version: 1,
          contentHash: "f".repeat(64),
          status: "published",
        },
      ],
    };
    const input = {
      ...coursePack,
      tombstones: [
        {
          schemaVersion: 1,
          id: "a",
          version: 2,
          status: "retired",
          replacedBy: "b",
        },
        {
          schemaVersion: 1,
          id: "b",
          version: 2,
          status: "retired",
          replacedBy: "c",
        },
      ],
    };

    const result = validateCoursePack(input, catalog);

    expect(result.valid).toBe(false);
    expect(result.errors.join("\n")).toMatch(
      /tombstone "a" replacement "b".*must reference a published item.*not tombstoned/i,
    );
  });

  it("rejects a catalog replacement chain instead of following the intermediate tombstone", () => {
    const currentCatalog = {
      schemaVersion: 1,
      packs: [],
      entries: [
        {
          id: "a",
          version: 2,
          contentHash: "a".repeat(64),
          status: "retired",
          replacedBy: "b",
        },
        {
          id: "b",
          version: 2,
          contentHash: "b".repeat(64),
          status: "retired",
          replacedBy: "c",
        },
        {
          id: "c",
          version: 1,
          contentHash: "c".repeat(64),
          status: "published",
        },
      ],
    };

    const result = validateCatalogTransition(currentCatalog, { schemaVersion: 1, packs: [], entries: [] });

    expect(result.valid).toBe(false);
    expect(result.errors.join("\n")).toMatch(
      /catalog item "a" replacement "b".*must reference a published item/i,
    );
  });

  it("labels baseline catalog schema errors as catalog errors", () => {
    const result = validateCoursePack(coursePack, {
      schemaVersion: 1,
      packs: [],
      entries: [{ id: "broken", version: 0, contentHash: "bad", status: "published" }],
    });

    expect(result.errors.join("\n")).toMatch(/catalog.*entries.*version/i);
  });

  it.each([2, 3])(
    "requires a tombstone version above the previous entity version (got %i)",
    (tombstoneVersion) => {
      const previous = {
        ...coursePack,
        version: 2,
        exercises: [...coursePack.exercises, { ...makeExercise("exercise-retired", []), version: 3 }],
      };
      const current = {
        ...previous,
        version: 3,
        exercises: previous.exercises.filter((exercise) => exercise.id !== "exercise-retired"),
        tombstones: [
          {
            schemaVersion: 1,
            id: "exercise-retired",
            version: tombstoneVersion,
            status: "retired",
          },
        ],
      };

      const result = validateCoursePack(current, undefined, previous);

      expect(result.errors.join("\n")).toMatch(/exercise-retired.*increase version above 3/i);
    },
  );
});
