// @vitest-environment node

import { describe, expect, it } from "vitest";
import { GuidedSlotsExerciseSchema } from "../src/schemas.js";
import { validateCoursePack } from "../src/validator.js";

const stage = {
  id: "question",
  skillId: "skill-test",
  title: "Question",
  description: "Comparer les longueurs.",
  solution: ["La relation est vraie."],
  slots: [
    {
      id: "answer",
      label: "Résultat",
      accept: ["answer"],
      fixed: "answer",
      hints: ["Observer.", "Calculer.", "Conclure."],
    },
  ],
  cards: [{ id: "answer", text: "Réponse" }],
  distractors: [
    { id: "wrong-1", text: "Erreur", diagnostic: "Réessaie." },
    { id: "wrong-2", text: "Erreur", diagnostic: "Réessaie." },
    { id: "wrong-3", text: "Erreur", diagnostic: "Réessaie." },
  ],
};

const exercise = {
  schemaVersion: 1,
  type: "guided-slots",
  id: "exercise-test",
  version: 1,
  status: "draft",
  statement: { title: "Question", text: "Comparer $a<b$.", known: [], goal: "Conclure." },
  stages: [stage],
  solution: ["$a<b$."],
};

describe("RichText validation", () => {
  it("accepts comparison operators inside math without treating them as HTML", () => {
    expect(GuidedSlotsExerciseSchema.safeParse(exercise).success).toBe(true);
  });

  it.each([
    ["a plain-text inequality", "Pour x < 3, comparer les longueurs."],
    ["a bare segment label", "Le segment [AB] est donné."],
    ["segment notation in math", "La notation $[AB](x)$ est utilisée."],
    ["a segment label followed by a parenthesized note", "Le segment [AB] (voir figure) est donné."],
  ])("accepts %s as French RichText", (_description, text) => {
    const candidate = {
      ...exercise,
      statement: { ...exercise.statement, text },
    };

    expect(GuidedSlotsExerciseSchema.safeParse(candidate).success).toBe(true);
  });

  it("validates display math with its own delimiters", () => {
    const validDisplay = {
      ...exercise,
      statement: { ...exercise.statement, text: "Résultat : $$a < b$$." },
    };
    const invalidDisplay = {
      ...exercise,
      statement: { ...exercise.statement, text: "Résultat : $$\\unknowncommand{x}$$." },
    };

    expect(GuidedSlotsExerciseSchema.safeParse(validDisplay).success).toBe(true);
    const result = GuidedSlotsExerciseSchema.safeParse(invalidDisplay);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.map((issue) => issue.message).join("\n")).toMatch(/KaTeX cannot render/i);
    }
  });

  it("rejects an unclosed inline math delimiter", () => {
    const invalid = {
      ...exercise,
      statement: { ...exercise.statement, text: "Résultat : $a < b." },
    };

    const result = GuidedSlotsExerciseSchema.safeParse(invalid);

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.map((issue) => issue.message).join("\n")).toMatch(
        /Unclosed inline math delimiter.*close it/i,
      );
    }
  });

  it.each([
    ["HTML", "<script>alert(1)</script>", /HTML is not allowed.*remove the tag/i],
    ["a Markdown link", "[maths](https://example.org)", /links are not allowed.*remove the link/i],
    ["a reference-style Markdown link", "[maths][reference]", /links are not allowed.*remove the link/i],
    ["a Markdown link definition", "[reference]: https://example.org", /links are not allowed.*remove the link/i],
    ["a KaTeX href link", "$\\href{https://example.org}{maths}$", /links are not allowed.*remove the link/i],
    ["a KaTeX url link", "$\\url{https://example.org}$", /links are not allowed.*remove the link/i],
    ["a bare URL", "Voir https://example.org", /links are not allowed.*remove the link/i],
    ["a non-HTTP URL", "ftp://example.org/file", /links are not allowed.*remove the link/i],
    ["an autolink", "<https://example.org>", /links are not allowed.*remove the link/i],
    ["a mailto link", "mailto:author@example.org", /links are not allowed.*remove the link/i],
  ])("rejects %s in RichText with a corrective message", (_kind, value, message) => {
    const invalid = {
      ...exercise,
      statement: { ...exercise.statement, text: value },
    };

    const result = GuidedSlotsExerciseSchema.safeParse(invalid);

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.map((issue) => issue.message).join("\n")).toMatch(message);
    }
  });

  it("reports a KaTeX strict parse error with the RichText field", () => {
    const invalid = {
      ...exercise,
      statement: { ...exercise.statement, text: "Expression $\\unknowncommand{x}$." },
    };
    const pack = {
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
          status: "draft",
          courseIds: ["course-test"],
          topicIds: ["topic-test"],
          title: "Skill",
          prerequisites: [],
        },
      ],
      exercises: [invalid],
      tombstones: [],
    };

    const errors = validateCoursePack(pack).errors.join("\n");

    expect(errors).toMatch(/exercise-test.*statement\.text.*KaTeX/i);
    expect(errors).toMatch(/unknowncommand|unknown command/i);
    expect(errors).toMatch(/correct the formula/i);
  });
});
