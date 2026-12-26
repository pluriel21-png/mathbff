// @vitest-environment node

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  CatalogSchema,
  CoursesSchema,
  CourseSchema,
  CoursePackSchema,
  FigureSchema,
  GuidedSlotsExerciseSchema,
  SkillSchema,
  SkillsSchema,
} from "../src/index.js";
import { GuidedStageSchema } from "../src/schemas.js";
import { hashContent, validateCatalogTransition, validateCoursePack } from "../src/validator.js";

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

const exercise = {
  schemaVersion: 1,
  type: "guided-slots",
  id: "thales-missing-length-1",
  version: 1,
  status: "published",
  statement: { title: "Une longueur", text: "Énoncé.", known: [], goal: "Calculer." },
  figure: {
    boundingBox: [-1, 8, 11, -1],
    keepAspectRatio: true,
    axes: false,
    alt: "Figure de Thalès.",
    elements: [
      { id: "A", kind: "point", at: [5, 7] },
      { id: "B", kind: "point", at: [0, 0] },
      { id: "AB", kind: "segment", points: ["A", "B"] },
    ],
  },
  stages: [
    {
      id: "recognise",
      skillId: "thales-recognise",
      title: "Choisir une méthode",
      description: "Repérer les données.",
      solution: ["On applique Thalès."],
      graphDescription: "Les données mènent au résultat.",
      edges: [["alignment", "answer"]],
      slots: [
        {
          id: "alignment",
          label: "Les alignements",
          accept: ["align"],
          fixed: "align",
          hints: ["Observer.", "Repérer.", "Conclure."],
        },
        {
          id: "answer",
          label: "La réponse",
          accept: ["answer"],
          hints: ["Observer.", "Calculer.", "Conclure."],
        },
      ],
      cards: [
        { id: "align", text: "A, D et B sont alignés." },
        { id: "answer", text: "La proportion est vérifiée." },
      ],
      distractors: [
        { id: "wrong-1", text: "Pythagore.", diagnostic: "Aucun angle droit." },
        { id: "wrong-2", text: "Additionner.", diagnostic: ["Observe les rapports.", "Utilise Thalès."] },
        { id: "wrong-3", text: "Soustraire.", diagnostic: "Vérifie la méthode." },
      ],
    },
  ],
  solution: ["Le théorème de Thalès donne la proportion."],
  checks: ["4 / 6 == 6 / 9"],
};

const firstStage = exercise.stages[0]!;
const firstSlot = firstStage.slots[0]!;
const secondSlot = firstStage.slots[1]!;
const firstDistractor = firstStage.distractors[0]!;

const secondExercise = {
  ...exercise,
  id: "thales-non-parallel-1",
  statement: { title: "Choisir une méthode", text: "Énoncé.", known: [], goal: "Justifier." },
};

const pack = {
  schemaVersion: 1,
  version: 1,
  course,
  skills: [skill],
  exercises: [exercise, secondExercise],
  tombstones: [],
};

describe("content schemas", () => {
  it("keeps every committed JSON Schema equal to its in-memory Zod export", () => {
    const schemas = [
      ["course", CourseSchema],
      ["courses", CoursesSchema],
      ["skill", SkillSchema],
      ["skills", SkillsSchema],
      ["guided-slots-exercise", GuidedSlotsExerciseSchema],
      ["figure", FigureSchema],
      ["content-catalog", CatalogSchema],
      ["course-pack", CoursePackSchema],
    ] as const;

    for (const [name, schema] of schemas) {
      const committed = JSON.parse(
        readFileSync(
          path.join(process.cwd(), `packages/content/json-schema/${name}.schema.json`),
          "utf8",
        ),
      ) as unknown;
      expect(committed, `${name}.schema.json is stale`).toEqual(
        z.toJSONSchema(schema, { target: "draft-2020-12", io: "input" }),
      );
    }
  });

  it("preserves the default without requiring the field in the editable JSON Schema", () => {
    const jsonSchema = JSON.parse(
      readFileSync(
        path.join(process.cwd(), "packages/content/json-schema/guided-slots-exercise.schema.json"),
        "utf8",
      ),
    ) as {
      properties?: {
        stages?: {
          items?: {
            required?: string[];
            properties?: { distractorCount?: { default?: number } };
          };
        };
      };
    };
    expect(jsonSchema.properties?.stages?.items?.required).not.toContain("distractorCount");
    expect(jsonSchema.properties?.stages?.items?.properties?.distractorCount?.default).toBe(3);
  });

  it("applies the default of three drawn distractors", () => {
    const parsed = GuidedSlotsExerciseSchema.parse(exercise);
    expect(parsed.stages[0]?.distractorCount).toBe(3);
  });

  it("accepts the course pack slice and figure-kind envelopes", () => {
    expect(CoursePackSchema.safeParse(pack).success).toBe(true);
  });

  it("rejects a false numerical assertion in a guided exercise", () => {
    const invalidPack = {
      ...pack,
      exercises: [{ ...exercise, checks: ["1 == 2"] }, secondExercise],
    };
    const result = validateCoursePack(invalidPack);
    expect(result.valid).toBe(false);
    expect(result.errors.join("\n")).toMatch(/check.*1 == 2.*false/i);
  });

  it("rejects a non-kebab-case published entity ID", () => {
    const result = CoursePackSchema.safeParse({
      ...pack,
      exercises: [{ ...exercise, id: "Thales-Exercise" }],
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toMatch(/lowercase kebab-case/i);
    }
  });

  it("rejects slots without exactly three hints", () => {
    const invalidExercise = {
      ...exercise,
      stages: [
        {
          ...firstStage,
          slots: [{ ...firstSlot, hints: firstSlot.hints.slice(0, 2) }],
        },
      ],
    };
    const result = GuidedSlotsExerciseSchema.safeParse(invalidExercise);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.map((issue) => issue.message).join("\n")).toMatch(/exactly three/i);
    }
  });

  it("rejects a slot that accepts no cards", () => {
    const result = GuidedSlotsExerciseSchema.safeParse({
      ...exercise,
      stages: [
        {
          ...firstStage,
          slots: [{ ...firstSlot, accept: [] }],
        },
      ],
    });
    expect(result.success).toBe(false);
  });

  it("rejects a stage without an independently usable solution", () => {
    const result = GuidedSlotsExerciseSchema.safeParse({
      ...exercise,
      stages: [{ ...firstStage, solution: [] }],
    });
    expect(result.success).toBe(false);
  });

  it("rejects a slot that accepts a card absent from its stage", () => {
    const invalidPack = {
      ...pack,
      exercises: [
        {
          ...exercise,
          stages: [
            {
              ...firstStage,
              slots: [{ ...firstSlot, accept: ["missing-card"] }],
            },
          ],
        },
      ],
    };
    const result = validateCoursePack(invalidPack);
    expect(result.valid).toBe(false);
    expect(result.errors.join("\n")).toMatch(/missing-card.*card/i);
  });

  it("rejects two slots that use the same fixed card", () => {
    const invalidPack = {
      ...pack,
      exercises: [
        {
          ...exercise,
          stages: [
            {
              ...firstStage,
              slots: [
                { ...firstSlot, accept: ["align"], fixed: "align" },
                { ...secondSlot, accept: ["align"], fixed: "align" },
              ],
            },
          ],
        },
        secondExercise,
      ],
    };

    expect(validateCoursePack(invalidPack).errors.join("\n")).toMatch(
      /fixed card "align" is assigned to more than one slot/i,
    );
  });

  it("rejects a stage that cannot assign a distinct accepted card to every slot", () => {
    const invalidPack = {
      ...pack,
      exercises: [
        {
          ...exercise,
          stages: [
            {
              ...firstStage,
              slots: [
                { ...firstSlot, accept: ["align"], fixed: "align" },
                { ...secondSlot, accept: ["align"], fixed: undefined },
              ],
            },
          ],
        },
        secondExercise,
      ],
    };

    expect(validateCoursePack(invalidPack).errors.join("\n")).toMatch(
      /cannot fill every slot with a distinct accepted card/i,
    );
  });

  it("rejects an exercise stage referencing an absent skill", () => {
    const invalidPack = {
      ...pack,
      exercises: [
        {
          ...exercise,
          stages: [{ ...firstStage, skillId: "missing-skill" }],
        },
      ],
    };
    const result = validateCoursePack(invalidPack);
    expect(result.valid).toBe(false);
    expect(result.errors.join("\n")).toMatch(/unknown skill "missing-skill"/i);
  });

  it("rejects a skill topic that is not in one of its associated courses", () => {
    const invalidPack = {
      ...pack,
      skills: [{ ...skill, topicIds: ["missing-topic"] }],
    };
    const result = validateCoursePack(invalidPack);
    expect(result.valid).toBe(false);
    expect(result.errors.join("\n")).toMatch(/unknown topic "missing-topic"/i);
  });

  it("allows an associated topic from another course in a per-course pack", () => {
    const crossCourseSkill = {
      ...skill,
      courseIds: ["3e-maths", "1re-maths"],
      topicIds: ["thales", "functions"],
    };
    const otherCourse = {
      ...course,
      id: "1re-maths",
      topics: [{ id: "functions", title: "Fonctions" }],
    };
    expect(
      validateCoursePack(
        { ...pack, skills: [crossCourseSkill] },
        undefined,
        undefined,
        {
          courses: [CourseSchema.parse(course), CourseSchema.parse(otherCourse)],
          skills: [SkillSchema.parse(crossCourseSkill)],
          exercises: pack.exercises.map((item) => GuidedSlotsExerciseSchema.parse(item)),
        },
      ).valid,
    ).toBe(true);
  });

  it("rejects a published skill with fewer than two practice items", () => {
    const result = validateCoursePack({ ...pack, exercises: [exercise] });
    expect(result.valid).toBe(false);
    expect(result.errors.join("\n")).toMatch(/thales-recognise.*two published practice items/i);
  });

  it("rejects a published exercise with too few distractors", () => {
    const invalidPack = {
      ...pack,
      exercises: [
        {
          ...exercise,
          stages: [
            {
              ...firstStage,
              distractors: firstStage.distractors.slice(0, 2),
            },
          ],
        },
        secondExercise,
      ],
    };
    const result = validateCoursePack(invalidPack);
    expect(result.valid).toBe(false);
    expect(result.errors.join("\n")).toMatch(/at least 3 distractors/i);
  });

  it("rejects a stage without a valid fixed card", () => {
    const invalidPack = {
      ...pack,
      exercises: [
        {
          ...exercise,
          stages: [
            {
              ...firstStage,
              slots: firstStage.slots.map((slot) => ({ ...slot, fixed: undefined })),
            },
          ],
        },
        secondExercise,
      ],
    };
    expect(validateCoursePack(invalidPack).errors.join("\n")).toMatch(/valid fixed card/i);
  });

  it("rejects a fixed card that is not accepted by its slot", () => {
    const invalidPack = {
      ...pack,
      exercises: [
        {
          ...exercise,
          stages: [
            {
              ...firstStage,
              slots: [{ ...firstSlot, fixed: "answer" }],
            },
          ],
        },
        secondExercise,
      ],
    };
    expect(validateCoursePack(invalidPack).errors.join("\n")).toMatch(/fixed card "answer".*accept/i);
  });

  it("rejects a stage whose arrow edge references an unknown slot", () => {
    const invalidPack = {
      ...pack,
      exercises: [
        {
          ...exercise,
          stages: [{ ...firstStage, edges: [["unknown", "alignment"]] }],
        },
        secondExercise,
      ],
    };
    expect(validateCoursePack(invalidPack).errors.join("\n")).toMatch(/edge.*existing slot IDs/i);
  });

  it("requires given content for a stage after the first", () => {
    const invalidPack = {
      ...pack,
      exercises: [
        {
          ...exercise,
          stages: [firstStage, { ...firstStage, id: "later" }],
        },
        secondExercise,
      ],
    };
    expect(validateCoursePack(invalidPack).errors.join("\n")).toMatch(/given is required after the first stage/i);
  });

  it("rejects a prerequisite cycle", () => {
    const otherSkill = {
      ...skill,
      id: "thales-ratio",
      prerequisites: ["thales-recognise"],
    };
    const invalidPack = {
      ...pack,
      skills: [
        { ...skill, prerequisites: ["thales-ratio"] },
        otherSkill,
      ],
    };
    expect(validateCoursePack(invalidPack).errors.join("\n")).toMatch(/prerequisite cycle/i);
  });

  it("rejects a skill associated with a different course", () => {
    const invalidPack = {
      ...pack,
      skills: [{ ...skill, courseIds: ["other-course"] }],
    };
    expect(validateCoursePack(invalidPack).errors.join("\n")).toMatch(/include course "3e-maths"/i);
  });

  it("rejects duplicate course IDs in a skill", () => {
    const invalidPack = {
      ...pack,
      skills: [{ ...skill, courseIds: ["3e-maths", "3e-maths"] }],
    };

    expect(validateCoursePack(invalidPack).errors.join("\n")).toMatch(
      /skill "thales-recognise".*duplicate course ID "3e-maths"/i,
    );
  });

  it("rejects duplicate topic IDs in a skill", () => {
    const invalidPack = {
      ...pack,
      skills: [{ ...skill, topicIds: ["thales", "thales"] }],
    };

    expect(validateCoursePack(invalidPack).errors.join("\n")).toMatch(
      /skill "thales-recognise".*duplicate topic ID "thales"/i,
    );
  });

  it("rejects duplicate stage, slot, card and figure-element IDs", () => {
    const duplicateIds = {
      ...pack,
      exercises: [
        {
          ...exercise,
          stages: [
            {
              ...firstStage,
              slots: [firstSlot, { ...secondSlot, id: "alignment" }],
              distractors: [
                { ...firstDistractor, id: "align" },
                ...firstStage.distractors.slice(1),
              ],
            },
            { ...firstStage, given: "Données établies." },
          ],
          figure: {
            ...exercise.figure,
            elements: [
              { id: "A", kind: "point", at: [0, 0] },
              { id: "A", kind: "point", at: [1, 1] },
            ],
          },
        },
        secondExercise,
      ],
    };
    const errors = validateCoursePack(duplicateIds).errors.join("\n");
    expect(errors).toMatch(/duplicate stage ID/i);
    expect(errors).toMatch(/duplicate slot ID/i);
    expect(errors).toMatch(/duplicate card or distractor ID/i);
    expect(errors).toMatch(/duplicate element ID/i);
  });

  it("rejects a changed pack without increasing its pack version", () => {
    const changedPack = {
      ...pack,
      exercises: [{ ...exercise, version: 2 }, secondExercise],
    };
    expect(validateCoursePack(changedPack, undefined, pack).errors.join("\n")).toMatch(
      /changed course pack must increase pack version/i,
    );
  });

  it("rejects duplicate IDs across course topics, skills, and exercises", () => {
    const invalidPack = {
      ...pack,
      skills: [{ ...skill, id: "thales" }],
    };
    const result = validateCoursePack(invalidPack);
    expect(result.valid).toBe(false);
    expect(result.errors.join("\n")).toMatch(/duplicate ID.*thales/i);
  });

  it("keeps catalog hashes and retired tombstones in the schema", () => {
    expect(
      CatalogSchema.safeParse({
        schemaVersion: 1,
        entries: [
          {
            id: "thales-recognise",
            version: 2,
            contentHash: "a".repeat(64),
            status: "published",
          },
          {
            id: "old-thales-skill",
            version: 3,
            contentHash: "b".repeat(64),
            status: "retired",
          },
        ],
        packs: [],
      }).success,
    ).toBe(true);
  });

  it("rejects a catalog entry with a malformed content hash", () => {
    const result = CatalogSchema.safeParse({
      schemaVersion: 1,
      entries: [
        {
          id: "thales-recognise",
          version: 1,
          contentHash: "not-a-sha256-hash",
          status: "published",
        },
      ],
      packs: [],
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toMatch(/lowercase SHA-256/i);
    }
  });

  it("only permits replacedBy on a retired catalog entry", () => {
    const result = CatalogSchema.safeParse({
      schemaVersion: 1,
      entries: [
        {
          id: "thales-recognise",
          version: 1,
          contentHash: "a".repeat(64),
          status: "published",
          replacedBy: "new-thales-skill",
        },
      ],
      packs: [],
    });
    expect(result.success).toBe(false);
  });

  it("allows a retired skill to name a replacement but rejects replacedBy on other statuses", () => {
    const retiredSkill = SkillSchema.safeParse({
      ...skill,
      status: "retired",
      version: 2,
      replacedBy: "replacement-skill",
    });
    const publishedSkill = SkillSchema.safeParse({
      ...skill,
      replacedBy: "replacement-skill",
    });

    expect(retiredSkill.success).toBe(true);
    expect(publishedSkill.success).toBe(false);
  });

  it("rejects catalog content changes without a version increase", () => {
    const previousCatalog = {
      schemaVersion: 1,
      packs: [],
      entries: [
        {
          id: "thales-recognise",
          version: 1,
          contentHash: "a".repeat(64),
          status: "published",
        },
      ],
    };
    const currentCatalog = {
      schemaVersion: 1,
      packs: [],
      entries: [
        {
          id: "thales-recognise",
          version: 1,
          contentHash: "b".repeat(64),
          status: "published",
        },
      ],
    };
    expect(validateCatalogTransition(currentCatalog, previousCatalog).errors.join("\n")).toMatch(
      /changed catalog item "thales-recognise" must increase version/i,
    );
  });

  it("requires a version increase when a published item's content changes", () => {
    const baseline = {
      schemaVersion: 1 as const,
      packs: [],
      entries: [
        {
          id: "thales-missing-length-1",
          version: 1,
          contentHash: "0".repeat(64),
          status: "published" as const,
        },
      ],
    };
    const result = validateCoursePack(pack, baseline);
    expect(result.valid).toBe(false);
    expect(result.errors.join("\n")).toMatch(/thales-missing-length-1.*version/i);
  });

  it("accepts changed published content after its version increases", () => {
    const baseline = {
      schemaVersion: 1 as const,
      packs: [],
      entries: [
        {
          id: "thales-missing-length-1",
          version: 1,
          contentHash: "0".repeat(64),
          status: "published" as const,
        },
      ],
    };
    const revisedPack = {
      ...pack,
      exercises: [{ ...exercise, version: 2 }, secondExercise],
    };
    expect(validateCoursePack(revisedPack, baseline).valid).toBe(true);
  });

  it("hashes authored JSON without adding schema defaults", () => {
    const authoredExercise = structuredClone(exercise) as {
      stages: Array<Record<string, unknown>>;
    } & Record<string, unknown>;
    delete authoredExercise.stages[0]?.distractorCount;
    const baseline = {
      schemaVersion: 1 as const,
      packs: [],
      entries: [
        {
          id: "thales-missing-length-1",
          version: 1,
          contentHash: hashContent(authoredExercise),
          status: "published" as const,
        },
      ],
    };

    expect(
      validateCoursePack(
        { ...pack, exercises: [authoredExercise, secondExercise] },
        baseline,
      ).valid,
    ).toBe(true);
  });

  it("rejects a catalog transition that drops a previously published ID", () => {
    const previousCatalog = {
      schemaVersion: 1,
      packs: [],
      entries: [
        {
          id: "thales-recognise",
          version: 1,
          contentHash: "a".repeat(64),
          status: "published",
        },
      ],
    };
    expect(
      validateCatalogTransition({ schemaVersion: 1, packs: [], entries: [] }, previousCatalog).errors.join("\n"),
    ).toMatch(/previously cataloged ID "thales-recognise" is missing/i);
  });

  it("rejects a retired catalog ID returning to published status", () => {
    const previousCatalog = {
      schemaVersion: 1,
      packs: [],
      entries: [
        {
          id: "old-thales-skill",
          version: 2,
          contentHash: "a".repeat(64),
          status: "retired",
        },
      ],
    };
    const currentCatalog = {
      schemaVersion: 1,
      packs: [],
      entries: [
        {
          id: "old-thales-skill",
          version: 3,
          contentHash: "b".repeat(64),
          status: "published",
        },
      ],
    };
    expect(validateCatalogTransition(currentCatalog, previousCatalog).errors.join("\n")).toMatch(
      /retired ID "old-thales-skill" cannot return/i,
    );
  });

  it("rejects a retired catalog entry whose replacement ID is absent", () => {
    const currentCatalog = {
      schemaVersion: 1,
      packs: [],
      entries: [
        {
          id: "old-thales-skill",
          version: 2,
          contentHash: "a".repeat(64),
          status: "retired",
          replacedBy: "new-thales-skill",
        },
      ],
    };
    expect(
      validateCatalogTransition(currentCatalog, { schemaVersion: 1, packs: [], entries: [] }).errors.join("\n"),
    ).toMatch(/old-thales-skill.*replacement.*new-thales-skill.*published item present/i);
  });

  it("requires a version increase when a retired catalog entry changes", () => {
    const previousCatalog = {
      schemaVersion: 1,
      packs: [],
      entries: [
        {
          id: "old-thales-skill",
          version: 2,
          contentHash: "a".repeat(64),
          status: "retired",
        },
      ],
    };
    const currentCatalog = {
      schemaVersion: 1,
      packs: [],
      entries: [
        {
          id: "old-thales-skill",
          version: 2,
          contentHash: "b".repeat(64),
          status: "retired",
        },
      ],
    };

    expect(validateCatalogTransition(currentCatalog, previousCatalog).errors.join("\n")).toMatch(
      /old-thales-skill.*increase version/i,
    );
  });

  it("requires a version increase when a retired tombstone changes its replacement", () => {
    const previousCatalog = {
      schemaVersion: 1,
      packs: [],
      entries: [
        {
          id: "old-thales-skill",
          version: 2,
          contentHash: "a".repeat(64),
          status: "retired",
        },
      ],
    };
    const currentCatalog = {
      schemaVersion: 1,
      packs: [],
      entries: [
        {
          id: "old-thales-skill",
          version: 2,
          contentHash: "a".repeat(64),
          status: "retired",
          replacedBy: "new-thales-skill",
        },
        {
          id: "new-thales-skill",
          version: 1,
          contentHash: "b".repeat(64),
          status: "published",
        },
      ],
    };

    expect(validateCatalogTransition(currentCatalog, previousCatalog).errors.join("\n")).toMatch(
      /old-thales-skill.*increase version/i,
    );
  });

  it("requires a version increase when a retired course-pack tombstone changes", () => {
    const oldCatalog = {
      schemaVersion: 1,
      packs: [],
      entries: [
        {
          id: "old-thales-skill",
          version: 2,
          contentHash: "a".repeat(64),
          status: "retired",
        },
      ],
    };
    const retiredPack = {
      ...pack,
      tombstones: [
        {
          schemaVersion: 1,
          id: "old-thales-skill",
          version: 2,
          status: "retired",
          replacedBy: "new-thales-skill",
        },
      ],
    };

    expect(validateCoursePack(retiredPack, oldCatalog).errors.join("\n")).toMatch(
      /old-thales-skill.*increase version/i,
    );
  });

  it("rejects a course-pack tombstone whose version decreases", () => {
    const oldCatalog = {
      schemaVersion: 1,
      packs: [],
      entries: [
        {
          id: "old-thales-skill",
          version: 3,
          contentHash: "a".repeat(64),
          status: "retired",
        },
      ],
    };
    const retiredPack = {
      ...pack,
      tombstones: [
        {
          schemaVersion: 1,
          id: "old-thales-skill",
          version: 2,
          status: "retired",
        },
      ],
    };
    expect(validateCoursePack(retiredPack, oldCatalog).errors.join("\n")).toMatch(
      /old-thales-skill.*version cannot decrease/i,
    );
  });
});

describe("content hashes", () => {
  it("exports a SHA-256 hash normalized by sorted keys and insignificant whitespace", () => {
    const reordered: unknown = JSON.parse('{ "b": 2, "a": 1 }');
    const compact: unknown = JSON.parse('{"a":1,"b":2}');

    expect(hashContent(reordered)).toBe("43258cff783fe7036d8a43033f830adfc60ec037382473548ac742b888292777");
    expect(hashContent(compact)).toBe("43258cff783fe7036d8a43033f830adfc60ec037382473548ac742b888292777");
  });

  it("does not add the schema default to the hash of an omitted field", () => {
    const rawStage = {
      id: "s",
      skillId: "a",
      title: "T",
      description: "D",
      solution: ["S"],
      slots: [
        {
          id: "slot",
          label: "L",
          accept: ["card"],
          fixed: "card",
          hints: ["1", "2", "3"],
        },
      ],
      cards: [{ id: "card", text: "C" }],
      distractors: [],
    };
    const parsedStage = GuidedStageSchema.parse(rawStage);

    expect(parsedStage.distractorCount).toBe(3);
    expect(hashContent(rawStage)).toBe("6c93abfd6ea4791c36ad8f13a94c09bc27488713981bd7037b535a970814145c");
    expect(hashContent(rawStage)).not.toBe(hashContent(parsedStage));
  });

  it("hashes a written default differently from an omitted default", () => {
    const omitted = { stage: {} };
    const written = { stage: { distractorCount: 3 } };

    expect(hashContent(omitted)).toBe("793f80f0c8e9838289ba611ff73a38ee058585573062e2bab989fd6eae3f1d2b");
    expect(hashContent(written)).toBe("a2785c39fb6277739e9ad0aa8a232b4c4cd4e639091a1ff9037cd1e598114639");
    expect(hashContent(omitted)).not.toBe(hashContent(written));
  });

  it("compares an entity hash against the raw item rather than its parsed defaults", () => {
    const baseline = {
      schemaVersion: 1,
      packs: [],
      entries: [
        {
          id: exercise.id,
          version: exercise.version,
          contentHash: hashContent(exercise),
          status: "published",
        },
      ],
    };

    expect(validateCoursePack(pack, baseline)).toEqual({ valid: true, errors: [] });
  });

  it("detects a written default as a pack content change", () => {
    const writtenDefaultExercise = {
      ...exercise,
      stages: exercise.stages.map((stage) => ({ ...stage, distractorCount: 3 })),
    };
    const writtenDefaultPack = { ...pack, exercises: [writtenDefaultExercise, secondExercise] };

    expect(validateCoursePack(writtenDefaultPack, undefined, pack).errors.join("\n")).toMatch(
      /changed course pack must increase pack version/i,
    );
  });
});
