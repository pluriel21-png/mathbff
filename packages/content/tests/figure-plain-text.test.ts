// @vitest-environment node

import { describe, expect, it } from "vitest";
import { FigureSchema } from "../src/schemas.js";
import { figureSchemaFix } from "../src/validator.js";

const figure = {
  boundingBox: [-1, 1, 1, -1],
  keepAspectRatio: true,
  axes: false,
  alt: "Figure de test.",
};

const figureTextFields = [
  ["point label", "label", { id: "point", kind: "point", at: [0, 0] }],
  ["pointOn label", "label", { id: "point-on", kind: "pointOn", on: "segment", ratio: 0.5 }],
  ["angle label", "label", { id: "angle", kind: "angle", points: ["A", "B", "C"] }],
  ["functionGraph label", "label", { id: "graph", kind: "functionGraph", expr: "x" }],
  ["slider label", "label", { id: "slider", kind: "slider", at: [0, 0], min: 0, max: 1, step: 1, value: 0 }],
  ["lengthLabel text", "text", { id: "length", kind: "lengthLabel", points: ["A", "B"] }],
  ["text element text", "text", { id: "text", kind: "text", at: [0, 0] }],
] as const;

describe("figure plain text", () => {
  it.each([
    ["dollar signs", "$x$"],
    ["backslashes", "\\alpha"],
  ])("rejects %s in every figure label and text field", (_description, invalidText) => {
    for (const [name, field, element] of figureTextFields) {
      const parsed = FigureSchema.safeParse({
        ...figure,
        elements: [{ ...element, [field]: invalidText }],
      });

      expect(parsed.success, name).toBe(false);
      if (!parsed.success) {
        expect(parsed.error.issues).toContainEqual(expect.objectContaining({
          path: ["elements", 0, field],
          message: expect.stringMatching(/plain text|LaTeX/i),
        }));
      }
    }
  });
});

describe("figure schema fixes", () => {
  it("suggests a correction for a root figure with the wrong type", () => {
    const fix = figureSchemaFix("figure", "Invalid input: expected object, received array");

    expect(fix).toMatch(/remove.*optional figure|object matching the figure schema/i);
    expect(fix).not.toMatch(/required field/i);
  });
});
