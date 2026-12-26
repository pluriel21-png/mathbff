// @vitest-environment node

import { describe, expect, it } from "vitest";
import { FigureElementSchema, FigureSchema } from "../src/schemas.js";
import { validateCoursePackWithDiagnostics } from "../src/validator.js";
import outOfRangeSegmentPoints from "./fixtures/point-on-segment-ratio-out-of-range.json";

const elements = [
  { id: "A", kind: "point", at: [-2, 1], label: "A" },
  { id: "B", kind: "point", at: [2, 1], label: "B" },
  { id: "C", kind: "point", at: [0, -2], label: "C" },
  { id: "AB", kind: "segment", points: ["A", "B"] },
  { id: "AC", kind: "line", points: ["A", "C"] },
  { id: "D", kind: "pointOn", on: "AB", ratio: 0.5, label: "D" },
  { id: "DB", kind: "segment", points: ["D", "B"] },
  { id: "circle", kind: "circle", center: "A", radius: 2 },
  { id: "triangle", kind: "polygon", points: ["A", "B", "C"], filled: true },
  { id: "angle", kind: "angle", points: ["A", "D", "B"], marks: 1 },
  { id: "right", kind: "rightAngle", points: ["A", "D", "B"] },
  { id: "length", kind: "lengthLabel", points: ["A", "D"], text: "2 cm" },
  { id: "a", kind: "slider", at: [0, 0], min: -1, max: 1, step: 0.1, value: 0, label: "a" },
  { id: "graph", kind: "functionGraph", expr: "x + a", domain: [-3, 3], label: "f" },
  { id: "caption", kind: "text", at: [0, 0], text: "Figure" },
];

const figure = {
  boundingBox: [-5, 5, 5, -5],
  keepAspectRatio: true,
  axes: false,
  alt: "Figure de test.",
  elements,
};

function addElement(element: unknown) {
  return { ...figure, elements: [...elements, element] };
}

function exerciseWithFigure(testFigure: unknown) {
  const exercise = {
    schemaVersion: 1,
    type: "guided-slots",
    id: "exercise-figure-test",
    version: 1,
    status: "published",
    statement: { title: "Title", text: "Text", known: [], goal: "Goal" },
    figure: testFigure,
    stages: [
      {
        id: "stage",
        skillId: "skill-test",
        title: "Question",
        description: "Description",
        solution: ["Solution"],
        slots: [{
          id: "slot",
          label: "Answer",
          accept: ["answer"],
          fixed: "answer",
          hints: ["First", "Second", "Third"],
        }],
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
    skills: [{
      schemaVersion: 1,
      id: "skill-test",
      version: 1,
      status: "published",
      courseIds: ["course-test"],
      topicIds: ["topic-test"],
      title: "Skill",
      prerequisites: [],
    }],
    exercises: [
      exercise,
      { ...exercise, id: "exercise-figure-test-2", figure: undefined },
    ],
    tombstones: [],
  };
}

function diagnosticFor(testFigure: unknown) {
  return validateCoursePackWithDiagnostics(exerciseWithFigure(testFigure));
}

describe("figure element schemas", () => {
  it("accepts a figure containing all twelve supported element kinds", () => {
    expect(FigureSchema.safeParse(figure).success).toBe(true);
  });

  it("rejects parallelMarks with a clear instruction to delete the element", () => {
    const deprecated = addElement({
      id: "old-parallel",
      kind: "parallelMarks",
      segments: ["AB", "DB"],
    });
    const parsed = FigureSchema.safeParse(deprecated);
    const validation = diagnosticFor(deprecated);

    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues.map((issue) => issue.message).join("\n"))
        .toMatch(/parallelMarks.*no longer exists.*delete this element/i);
    }
    expect(validation.result.valid).toBe(false);
    expect(validation.diagnostics).toContainEqual(expect.objectContaining({
      field: "figure.elements.old-parallel.kind",
      message: expect.stringMatching(/parallelMarks.*no longer exists/i),
      fix: expect.stringMatching(/delete this element/i),
    }));
  });

  it.each([
    [null, "Invalid input: expected object, received null"],
    ["point", "Invalid input: expected object, received string"],
  ])("uses Zod's default message for non-object figure elements: %j", (element, message) => {
    const parsed = FigureElementSchema.safeParse(element);

    expect(parsed.success).toBe(false);
    if (!parsed.success) expect(parsed.error.issues[0]?.message).toBe(message);
  });

  it.each([
    ["point label", "A", "label"],
    ["pointOn label", "D", "label"],
    ["angle label", "angle", "label"],
    ["graph label", "graph", "label"],
    ["length label text", "length", "text"],
    ["slider label", "a", "label"],
    ["text element text", "caption", "text"],
  ])("rejects LaTeX in a %s", (_name, elementId, field) => {
    const invalidElements = structuredClone(elements) as Array<Record<string, unknown>>;
    const element = invalidElements.find((candidate) => candidate.id === elementId);
    if (!element) throw new Error(`Missing figure element ${elementId}.`);
    element[field] = "$x^2$";

    expect(FigureSchema.safeParse({ ...figure, elements: invalidElements }).success).toBe(false);
  });

  it("accepts a circle whose radius is specified by a through point", () => {
    const withThroughCircle = addElement({
      id: "through-circle",
      kind: "circle",
      center: "A",
      through: "B",
    });

    expect(FigureSchema.safeParse(withThroughCircle).success).toBe(true);
  });

  it("rejects undocumented fields on an element", () => {
    const invalid = addElement({ id: "extra", kind: "point", at: [0, 0], color: "red" });
    const parsed = FigureSchema.safeParse(invalid);

    expect(parsed.success).toBe(false);
    if (!parsed.success) expect(parsed.error.issues[0]?.message).toMatch(/unrecognized key/i);
  });

  it.each([
    ["circle with both radius and through", { id: "bad-circle", kind: "circle", center: "A", radius: 2, through: "B" }, /exactly one/i],
    ["circle with neither radius nor through", { id: "bad-circle", kind: "circle", center: "A" }, /exactly one/i],
    ["non-positive radius", { id: "bad-circle", kind: "circle", center: "A", radius: 0 }, /greater than zero/i],
    ["slider with unordered bounds", { id: "bad-slider", kind: "slider", at: [0, 0], min: 1, max: 1, step: 0.1, value: 1, label: "a" }, /minimum.*less than.*maximum/i],
    ["slider with a non-positive step", { id: "bad-slider", kind: "slider", at: [0, 0], min: 0, max: 2, step: 0, value: 1, label: "a" }, /step.*greater than zero/i],
    ["slider value outside its bounds", { id: "bad-slider", kind: "slider", at: [0, 0], min: 0, max: 2, step: 1, value: 3, label: "a" }, /within.*minimum.*maximum/i],
    ["domain with unordered bounds", { id: "bad-graph", kind: "functionGraph", expr: "x", domain: [2, 2] }, /domain minimum.*less than.*maximum/i],
    ["angle marks outside one to three", { id: "bad-angle", kind: "angle", points: ["A", "D", "B"], marks: 4 }, /marks.*between one and three/i],
    ["slider ID containing a hyphen", { id: "bad-slider-id", kind: "slider", at: [0, 0], min: 0, max: 2, step: 1, value: 1, label: "a" }, /slider ID.*underscores/i],
    ["slider ID beginning with a digit", { id: "1a", kind: "slider", at: [0, 0], min: 0, max: 2, step: 1, value: 1, label: "a" }, /local ID/i],
    ["slider ID reserved for x", { id: "x", kind: "slider", at: [0, 0], min: 0, max: 2, step: 1, value: 1, label: "a" }, /cannot be "x"/i],
    ["slider ID reserved for sqrt", { id: "sqrt", kind: "slider", at: [0, 0], min: 0, max: 2, step: 1, value: 1, label: "a" }, /cannot be "x" or "sqrt"/i],
  ])("rejects %s", (_name, invalidElement, message) => {
    const parsed = FigureSchema.safeParse(addElement(invalidElement));

    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues.map((issue) => issue.message).join("\n")).toMatch(message);
    }
  });

  it("rejects a bounding box with non-positive width", () => {
    const parsed = FigureSchema.safeParse({ ...figure, boundingBox: [-1, 5, -1, -5] });

    expect(parsed.success).toBe(false);
    if (!parsed.success) expect(parsed.error.issues[0]?.message).toMatch(/positive width/i);
  });

  it("rejects a bounding box with non-positive height", () => {
    const parsed = FigureSchema.safeParse({ ...figure, boundingBox: [-5, -1, 5, -1] });

    expect(parsed.success).toBe(false);
    if (!parsed.success) expect(parsed.error.issues[0]?.message).toMatch(/positive height/i);
  });

  it.each([
    [
      "bounding-box width",
      { ...figure, boundingBox: [-1, 5, -1, -5] },
      "figure.boundingBox",
      /maximum x coordinate.*minimum x coordinate/i,
    ],
    [
      "bounding-box height",
      { ...figure, boundingBox: [-5, -1, 5, -1] },
      "figure.boundingBox",
      /maximum y coordinate.*minimum y coordinate/i,
    ],
    [
      "slider bounds",
      addElement({ id: "bad-slider", kind: "slider", at: [0, 0], min: 1, max: 1, step: 0.1, value: 1, label: "a" }),
      "figure.elements.bad-slider.max",
      /slider maximum.*minimum/i,
    ],
    [
      "graph domain",
      addElement({ id: "bad-graph", kind: "functionGraph", expr: "x", domain: [2, 2] }),
      "figure.elements.bad-graph.domain",
      /domain minimum.*maximum/i,
    ],
  ])("provides a field-specific fix for %s", (_name, invalidFigure, field, expectedFix) => {
    const diagnostic = diagnosticFor(invalidFigure).diagnostics.find((item) => item.field === field);

    expect(diagnostic?.fix).toMatch(expectedFix as RegExp);
  });

  it.each([
    [
      "angle marks",
      addElement({ id: "bad-angle", kind: "angle", points: ["A", "D", "B"], marks: 4 }),
      "figure.elements.bad-angle.marks",
      /angle marks.*1.*3/i,
    ],
    [
      "misspelled element kind",
      addElement({ id: "bad-kind", kind: "pointt", at: [0, 0] }),
      "figure.elements.bad-kind.kind",
      /supported figure kind.*point.*pointOn/i,
    ],
    [
      "coordinate with the wrong type",
      addElement({ id: "bad-point", kind: "point", at: "0,0" }),
      "figure.elements.bad-point.at",
      /pair of numbers.*\[x, y\]/i,
    ],
    [
      "empty length label",
      addElement({ id: "empty-length", kind: "lengthLabel", points: ["A", "B"], text: "" }),
      "figure.elements.empty-length.text",
      /non-empty.*length label/i,
    ],
    [
      "empty slider label",
      addElement({ id: "empty-slider", kind: "slider", at: [0, 0], min: 0, max: 1, step: 0.1, value: 0, label: "" }),
      "figure.elements.empty-slider.label",
      /non-empty.*slider label/i,
    ],
    [
      "empty text annotation",
      addElement({ id: "empty-text", kind: "text", at: [0, 0], text: "" }),
      "figure.elements.empty-text.text",
      /non-empty.*figure annotation/i,
    ],
    ...["_a", "1a"].map((id) => [
      `slider ID ${id}`,
      addElement({ id, kind: "slider", at: [0, 0], min: 0, max: 1, step: 0.1, value: 0, label: "a" }),
      `figure.elements.${id}.id`,
      /slider ID must start with a letter/i,
    ]),
  ])("provides an actionable fix for %s", (_name, invalidFigure, field, expectedFix) => {
    const diagnostic = diagnosticFor(invalidFigure).diagnostics.find((item) => item.field === field);

    expect(diagnostic?.fix).toMatch(expectedFix as RegExp);
  });
});

describe("figure reference and graph validation", () => {
  it("reports a point-list reference to an element of the wrong kind with a fix", () => {
    const invalid = addElement({ id: "bad-segment", kind: "segment", points: ["AB", "B"] });
    const result = diagnosticFor(invalid);

    expect(result.diagnostics).toContainEqual(expect.objectContaining({
      entityId: "exercise-figure-test",
      field: "figure.elements.bad-segment.points",
      message: expect.stringMatching(/bad-segment.*points.*AB.*point|pointOn/i),
      fix: expect.stringMatching(/point|pointOn/i),
    }));
  });

  it("reports a forward reference with a fix", () => {
    const invalid = [
      { id: "bad-segment", kind: "segment", points: ["later", "B"] },
      { id: "later", kind: "point", at: [1, 1] },
    ];
    const result = diagnosticFor({ ...figure, elements: [...elements, ...invalid] });

    expect(result.diagnostics).toContainEqual(expect.objectContaining({
      entityId: "exercise-figure-test",
      field: "figure.elements.bad-segment.points",
      message: expect.stringMatching(/earlier.*later/i),
      fix: expect.stringMatching(/earlier|move/i),
    }));
  });

  it("requires pointOn.on to reference a segment or line", () => {
    const result = diagnosticFor(addElement({ id: "bad-point-on", kind: "pointOn", on: "A", ratio: 0.5 }));

    expect(result.diagnostics).toContainEqual(expect.objectContaining({
      entityId: "exercise-figure-test",
      field: "figure.elements.bad-point-on.on",
      message: expect.stringMatching(/segment.*line/i),
      fix: expect.any(String),
    }));
  });

  it.each(outOfRangeSegmentPoints)(
    "rejects pointOn element $id outside its segment with an actionable fix",
    (pointOn) => {
      const result = diagnosticFor(addElement(pointOn));

      expect(result.result.valid).toBe(false);
      expect(result.diagnostics).toContainEqual(expect.objectContaining({
        entityId: "exercise-figure-test",
        field: `figure.elements.${pointOn.id}.ratio`,
        message: expect.stringMatching(/ratio.*between 0 and 1/i),
        fix: expect.stringMatching(/ratio.*0.*1.*inclusive/i),
      }));
    },
  );

  it.each([
    ["first endpoint", 0],
    ["second endpoint", 1],
  ])("accepts a pointOn ratio at the %s of a segment", (_name, ratio) => {
    expect(diagnosticFor(addElement({
      id: "endpoint-point-on",
      kind: "pointOn",
      on: "AB",
      ratio,
    })).result.valid).toBe(true);
  });

  it.each([
    ["before the first point", -2],
    ["after the second point", 3],
  ])("accepts a pointOn ratio %s its endpoints on a line", (_name, ratio) => {
    expect(diagnosticFor(addElement({
      id: "unbounded-point-on",
      kind: "pointOn",
      on: "AC",
      ratio,
    })).result.valid).toBe(true);
  });

  it("rejects repeated IDs in a reference list", () => {
    const result = diagnosticFor(addElement({ id: "bad-polygon", kind: "polygon", points: ["A", "B", "A"] }));

    expect(result.diagnostics).toContainEqual(expect.objectContaining({
      entityId: "exercise-figure-test",
      field: "figure.elements.bad-polygon.points",
      message: expect.stringMatching(/repeat|duplicate/i),
      fix: expect.any(String),
    }));
  });

  it("validates graph syntax without evaluating the expression", () => {
    const graph = elements.map((element) => element.id === "graph" ? { ...element, expr: "sqrt(-1) + x" } : element);
    expect(diagnosticFor({ ...figure, elements: graph }).result.valid).toBe(true);
  });

  it("rejects malformed graph expressions with an actionable diagnostic", () => {
    const graph = elements.map((element) => element.id === "graph" ? { ...element, expr: "x +" } : element);
    const result = diagnosticFor({ ...figure, elements: graph });

    expect(result.diagnostics).toContainEqual(expect.objectContaining({
      entityId: "exercise-figure-test",
      field: "figure.elements.graph.expr",
      message: expect.stringMatching(/graph.*expr/i),
      fix: expect.stringMatching(/expression|syntax/i),
    }));
  });

  it("rejects a graph variable that is not x or an earlier slider ID", () => {
    const graph = elements.map((element) => element.id === "graph" ? { ...element, expr: "x + y" } : element);
    const result = diagnosticFor({ ...figure, elements: graph });

    expect(result.diagnostics).toContainEqual(expect.objectContaining({
      entityId: "exercise-figure-test",
      field: "figure.elements.graph.expr",
      message: expect.stringMatching(/variable "y".*not available here/i),
      fix: expect.stringMatching(/x.*slider/i),
    }));
  });

  it("rejects a graph variable that refers to a later slider", () => {
    const graphThenSlider = [
      ...elements.filter((element) => element.id !== "a"),
      { id: "later", kind: "slider", at: [0, 0], min: 0, max: 2, step: 1, value: 1, label: "later" },
    ];
    const graph = graphThenSlider.map((element) => element.id === "graph" ? { ...element, expr: "x + later" } : element);
    const result = diagnosticFor({ ...figure, elements: graph });

    expect(result.diagnostics).toContainEqual(expect.objectContaining({
      entityId: "exercise-figure-test",
      field: "figure.elements.graph.expr",
      message: expect.stringMatching(/later.*earlier/i),
      fix: expect.stringMatching(/move.*slider|earlier/i),
    }));
  });

  it("reports element schema errors with exercise, element, field and a useful fix", () => {
    const invalid = addElement({ id: "bad-radius", kind: "circle", center: "A", radius: 0 });
    const result = diagnosticFor(invalid);

    expect(result.diagnostics).toContainEqual(expect.objectContaining({
      entityId: "exercise-figure-test",
      field: "figure.elements.bad-radius.radius",
      message: expect.stringMatching(/exercise-figure-test.*bad-radius.*radius/i),
      fix: expect.stringMatching(/positive/i),
    }));
  });

  it("suggests a slider-specific fix for a malformed slider ID", () => {
    const invalid = addElement({ id: "1a", kind: "slider", at: [0, 0], min: 0, max: 2, step: 1, value: 1, label: "a" });
    const result = diagnosticFor(invalid);

    expect(result.diagnostics).toContainEqual(expect.objectContaining({
      entityId: "exercise-figure-test",
      field: "figure.elements.1a.id",
      fix: expect.stringMatching(/slider ID must start with a letter/i),
    }));
  });
});
