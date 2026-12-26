// @vitest-environment node

import { describe, expect, it } from "vitest";
import { GuidedSlotsExerciseSchema } from "../src/schemas.js";

const exercise = {
  schemaVersion: 1,
  type: "guided-slots",
  id: "exercise-test",
  version: 1,
  status: "draft",
  statement: { title: "Question", text: "Comparer $a<b$.", known: [], goal: "Conclure." },
  stages: [
    {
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
    },
  ],
  solution: ["$a<b$."],
};

function withText(text: string) {
  return {
    ...exercise,
    statement: { ...exercise.statement, text },
  };
}

describe("RichText link and HTML boundaries", () => {
  it.each([
    ["an adjacent parenthetical note", "Le segment [AB](voir figure) est donné."],
    ["French open-interval notation", "L'intervalle ]a ; b[ est ouvert."],
    ["a comparison without a closing angle bracket", "a<b"],
    ["two plain-text comparisons", "x<y et y>z"],
    ["adjacent square-bracket labels separated by a space", "[AB] [AC]"],
    ["adjacent square-bracket labels without a space", "[AB][CD]"],
    ["math between two separate bracket labels", "[AB]$x$[AC]"],
    ["segment notation with a numeric parenthetical", "[AB](2)"],
    ["segment notation with a letter parenthetical", "[AB](d)"],
    ["a bracket label followed by spaced French parentheses", "[AB] (bleu)"],
    ["a comparison using a lower-case a", "x<a et y>0"],
    ["French text beginning with « Données : »", "Données : les longueurs sont indiquées."],
  ])("accepts %s as plain French math prose", (_description, text) => {
    expect(GuidedSlotsExerciseSchema.safeParse(withText(text)).success).toBe(true);
  });

  it.each([
    ["a relative path link", "[figure](./figure.svg)"],
    ["an anchor link", "[preuve](#preuve)"],
    ["a JavaScript URL with nested parentheses", "[x](javascript:alert(1))"],
    ["a path containing parentheses", "[x](page_(a))"],
    ["a nested bracket label", "[voir [1]](page.html)"],
    ["a URL with leading whitespace", "[x]( page.html )"],
    ["a bare JavaScript URL", "javascript:alert(1)"],
    ["a bare data URL", "data:text/html,content"],
  ])("rejects %s with an actionable message", (_description, text) => {
    const result = GuidedSlotsExerciseSchema.safeParse(withText(text));

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.map((issue) => issue.message).join("\n")).toMatch(
        /Links are not allowed in RichText; remove the link/i,
      );
    }
  });

  it("continues to reject a real HTML tag", () => {
    const result = GuidedSlotsExerciseSchema.safeParse(withText("Un <script> interdit."));

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.map((issue) => issue.message).join("\n")).toMatch(
        /HTML is not allowed in RichText; remove the tag/i,
      );
    }
  });

  it("does not mistake a mathematical comparison containing a tag-like name for HTML", () => {
    expect(GuidedSlotsExerciseSchema.safeParse(withText("x<a et y>0")).success).toBe(true);
  });

  it("rejects includegraphics commands in math with an actionable message", () => {
    const result = GuidedSlotsExerciseSchema.safeParse(
      withText("$\\includegraphics{image}$"),
    );

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.map((issue) => issue.message).join("\n")).toMatch(
        /includegraphics.*not allowed.*remove the command/i,
      );
    }
  });

  it.each(["<unknown>", "<unknown data-value=\"x\">"])(
    "rejects an unrecognized but valid HTML element (%s)",
    (text) => {
      const result = GuidedSlotsExerciseSchema.safeParse(withText(text));

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues.map((issue) => issue.message).join("\n")).toMatch(
          /HTML is not allowed in RichText; remove the tag/i,
        );
      }
    },
  );
});
