import { z } from "zod";
import katex from "katex";

const entityIdPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const localIdPattern = /^[A-Za-z][A-Za-z0-9_-]*$/;

export const EntityIdSchema = z
  .string()
  .regex(entityIdPattern, "Use a lowercase kebab-case entity ID (for example, thales-recognise).");

export const LocalIdSchema = z
  .string()
  .regex(localIdPattern, "Use a local ID beginning with a letter and containing only letters, digits, _ or -.");

export const ContentStatusSchema = z.enum(["draft", "published", "retired"]);

const htmlElementNames = [
  "a", "abbr", "address", "area", "article", "aside", "audio", "b", "base", "bdi", "bdo",
  "blockquote", "body", "br", "button", "canvas", "caption", "cite", "code", "col", "colgroup",
  "data", "datalist", "dd", "del", "details", "dfn", "dialog", "div", "dl", "dt", "em", "embed",
  "fieldset", "figcaption", "figure", "footer", "form", "h1", "h2", "h3", "h4", "h5", "h6",
  "head", "header", "hgroup", "hr", "html", "i", "iframe", "img", "input", "ins", "kbd", "label",
  "legend", "li", "link", "main", "map", "mark", "menu", "meta", "meter", "nav", "noscript",
  "object", "ol", "optgroup", "option", "output", "p", "picture", "pre", "progress", "q", "rp",
  "rt", "ruby", "s", "samp", "script", "search", "section", "select", "slot", "small", "source",
  "span", "strong", "style", "sub", "summary", "sup", "table", "tbody", "td", "template",
  "textarea", "tfoot", "th", "thead", "time", "title", "tr", "track", "u", "ul", "var", "video",
  "wbr", "svg", "math", "path", "circle", "rect", "line", "polyline", "polygon", "g", "defs",
  "use", "foreignObject",
];
const htmlTagPattern = new RegExp(
  [
    "<!--[\\s\\S]*?-->",
    "<![a-z][^>]*>",
    `</?(?:${htmlElementNames.join("|")})(?:\\s+[^<>]*?=[^<>]*?)?\\s*/?>`,
    "</?[a-z][a-z0-9]*(?:-[a-z0-9]+)*(?:\\s+[^<>]*?=[^<>]*?)?\\s*/?>",
  ].join("|"),
  "i",
);

function validateRichText(value: string, addIssue: (message: string) => void): void {
  let plainText = "";
  let index = 0;
  while (index < value.length) {
    if (value[index] !== "$" || isEscaped(value, index)) {
      plainText += value[index];
      index += 1;
      continue;
    }

    const delimiter = value.startsWith("$$", index) ? "$$" : "$";
    const formulaStart = index + delimiter.length;
    let closing = formulaStart;
    while (closing < value.length) {
      if (
        value.startsWith(delimiter, closing) &&
        !isEscaped(value, closing)
      ) {
        break;
      }
      closing += 1;
    }
    if (closing === value.length) {
      addIssue(`Unclosed ${delimiter === "$$" ? "display" : "inline"} math delimiter; close it with ${delimiter}.`);
      return;
    }

    const formula = value.slice(formulaStart, closing);
    if (/\\(?:href|url)\b/.test(formula)) {
      addIssue("Links are not allowed in RichText; remove the link command.");
      return;
    }
    if (/\\includegraphics\b/.test(formula)) {
      addIssue("The \\includegraphics command is not allowed in RichText; remove the command.");
      return;
    }
    try {
      katex.renderToString(formula, {
        displayMode: delimiter === "$$",
        throwOnError: true,
        strict: "error",
        trust: false,
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      addIssue(`KaTeX cannot render this formula (${reason}); correct the formula.`);
      return;
    }
    plainText += "\u0000";
    index = closing + delimiter.length;
  }

  if (
    hasMarkdownLink(plainText) ||
    hasMarkdownReferenceLink(plainText) ||
    /^\s*\[[^\]]+\]:\s*\S+/m.test(plainText) ||
    /[a-z][a-z0-9+.-]*:\/\/\S+|\b(?:mailto|javascript|data):\s*\S+|www\.\S+/i.test(plainText)
  ) {
    addIssue("Links are not allowed in RichText; remove the link.");
    return;
  }
  if (htmlTagPattern.test(plainText)) {
    addIssue("HTML is not allowed in RichText; remove the tag.");
  }
}

function hasMarkdownLink(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    if (value[index] !== "[" || isEscaped(value, index)) continue;
    let bracketDepth = 1;
    let cursor = index + 1;
    while (cursor < value.length && bracketDepth > 0) {
      if (!isEscaped(value, cursor)) {
        if (value[cursor] === "[") bracketDepth += 1;
        if (value[cursor] === "]") bracketDepth -= 1;
      }
      cursor += 1;
    }
    if (bracketDepth !== 0) continue;

    if (value[cursor] !== "(") continue;
    const destinationStart = cursor + 1;
    let parenthesisDepth = 1;
    cursor += 1;
    while (cursor < value.length && parenthesisDepth > 0) {
      if (!isEscaped(value, cursor)) {
        if (value[cursor] === "(") parenthesisDepth += 1;
        if (value[cursor] === ")") parenthesisDepth -= 1;
      }
      cursor += 1;
    }
    if (parenthesisDepth !== 0) continue;

    const destination = value.slice(destinationStart, cursor - 1).trim();
    const explicitDestination =
      /^<[^\s<>]+>$/.test(destination) ||
      /^[a-z][a-z0-9+.-]*:/i.test(destination) ||
      /^(?:\/\/|\/|\.{1,2}\/|#|www\.)/i.test(destination) ||
      /[\\/]/.test(destination) ||
      /\.[a-z0-9]+(?:[?#].*)?$/i.test(destination) ||
      /_[a-z0-9]/i.test(destination) ||
      /[()]/.test(destination);
    if (
      destination.length > 0 &&
      (explicitDestination || /^[^<>]+\s+["'][^"']*["']$/.test(destination))
    ) {
      return true;
    }
  }
  return false;
}

function hasMarkdownReferenceLink(value: string): boolean {
  const references = /\[([^\]]+)\]\[([^\]]*)\]/g;
  for (const match of value.matchAll(references)) {
    const labels = [match[1] ?? "", match[2] ?? ""];
    if (!labels.every((label) => /^[A-Z]+$/.test(label))) return true;
  }
  return false;
}

function isEscaped(value: string, index: number): boolean {
  let slashes = 0;
  for (let cursor = index - 1; cursor >= 0 && value[cursor] === "\\"; cursor -= 1) {
    slashes += 1;
  }
  return slashes % 2 === 1;
}

const RichTextSchema = z.string().min(1, "RichText must not be empty.").superRefine((value, context) => {
  validateRichText(value, (message) =>
    context.addIssue({ code: "custom", message }),
  );
});

const EntityFields = {
  schemaVersion: z.literal(1),
  id: EntityIdSchema,
  version: z.number().int().min(1, "Version must be a positive integer."),
  status: ContentStatusSchema,
};

export const CourseTopicSchema = z.strictObject({
  id: EntityIdSchema,
  title: z.string().min(1),
});

export const CourseSchema = z.strictObject({
  ...EntityFields,
  title: z.string().min(1),
  topics: z.array(CourseTopicSchema),
});

export const CoursesSchema = z.array(CourseSchema);

const SkillFields = {
  schemaVersion: z.literal(1),
  id: EntityIdSchema,
  version: z.number().int().min(1, "Version must be a positive integer."),
  courseIds: z.array(EntityIdSchema).min(1),
  topicIds: z.array(EntityIdSchema).min(1),
  title: z.string().min(1),
  prerequisites: z.array(EntityIdSchema),
};

export const SkillSchema = z.discriminatedUnion("status", [
  z.strictObject({ ...SkillFields, status: z.literal("draft") }),
  z.strictObject({ ...SkillFields, status: z.literal("published") }),
  z.strictObject({
    ...SkillFields,
    status: z.literal("retired"),
    replacedBy: EntityIdSchema.optional(),
  }),
]);

export const SkillsSchema = z.array(SkillSchema);

export const FigureElementKindSchema = z.enum([
  "point",
  "pointOn",
  "segment",
  "line",
  "circle",
  "polygon",
  "angle",
  "rightAngle",
  "parallelMarks",
  "lengthLabel",
  "functionGraph",
  "slider",
  "text",
]);

const FigurePointReferenceSchema = LocalIdSchema;
const CoordinateSchema = z.tuple([z.number(), z.number()]);
const PointReferenceListSchema = z.array(FigurePointReferenceSchema);
const SharedFigureElementFields = { id: LocalIdSchema };
const FigurePlainTextSchema = z.string().regex(
  /^[^$\\]*$/,
  "Figure labels and texts must be plain text without LaTeX markers ($ or backslash).",
);
const LengthLabelTextSchema = FigurePlainTextSchema.min(1, "Length label text must not be empty.");
const FigureAnnotationTextSchema = FigurePlainTextSchema.min(1, "Figure annotation text must not be empty.");
const OptionalLabelFields = { label: FigurePlainTextSchema.optional() };
const OptionalDashedFields = { dashed: z.boolean().optional() };

const PointElementSchema = z.strictObject({
  ...SharedFigureElementFields,
  kind: z.literal("point"),
  at: CoordinateSchema,
  ...OptionalLabelFields,
  draggable: z.boolean().optional(),
});
const PointOnElementSchema = z.strictObject({
  ...SharedFigureElementFields,
  kind: z.literal("pointOn"),
  on: FigurePointReferenceSchema,
  ratio: z.number(),
  ...OptionalLabelFields,
  draggable: z.boolean().optional(),
});
const SegmentElementSchema = z.strictObject({
  ...SharedFigureElementFields,
  kind: z.literal("segment"),
  points: z.tuple([FigurePointReferenceSchema, FigurePointReferenceSchema]),
  ...OptionalDashedFields,
});
const LineElementSchema = z.strictObject({
  ...SharedFigureElementFields,
  kind: z.literal("line"),
  points: z.tuple([FigurePointReferenceSchema, FigurePointReferenceSchema]),
  ...OptionalDashedFields,
});
const CircleElementSchema = z.strictObject({
  ...SharedFigureElementFields,
  kind: z.literal("circle"),
  center: FigurePointReferenceSchema,
  through: FigurePointReferenceSchema.optional(),
  radius: z.number().positive("Circle radius must be greater than zero.").optional(),
  ...OptionalDashedFields,
});
const PolygonElementSchema = z.strictObject({
  ...SharedFigureElementFields,
  kind: z.literal("polygon"),
  points: PointReferenceListSchema.min(3, "A polygon must reference at least three points."),
  filled: z.boolean().optional(),
});
const AngleElementSchema = z.strictObject({
  ...SharedFigureElementFields,
  kind: z.literal("angle"),
  points: z.tuple([
    FigurePointReferenceSchema,
    FigurePointReferenceSchema,
    FigurePointReferenceSchema,
  ]),
  ...OptionalLabelFields,
  marks: z.number().int().min(1, "Angle marks must be between one and three.").max(3, "Angle marks must be between one and three.").optional(),
});
const RightAngleElementSchema = z.strictObject({
  ...SharedFigureElementFields,
  kind: z.literal("rightAngle"),
  points: z.tuple([
    FigurePointReferenceSchema,
    FigurePointReferenceSchema,
    FigurePointReferenceSchema,
  ]),
});
const ParallelMarksElementSchema = z.strictObject({
  ...SharedFigureElementFields,
  kind: z.literal("parallelMarks"),
  segments: z.array(LocalIdSchema).min(2, "Parallel marks must reference at least two segments."),
  count: z.number().int().min(1, "Parallel mark count must be between one and three.").max(3, "Parallel mark count must be between one and three.").optional(),
});
const LengthLabelElementSchema = z.strictObject({
  ...SharedFigureElementFields,
  kind: z.literal("lengthLabel"),
  points: z.tuple([FigurePointReferenceSchema, FigurePointReferenceSchema]),
  text: LengthLabelTextSchema,
});
const FunctionGraphElementSchema = z.strictObject({
  ...SharedFigureElementFields,
  kind: z.literal("functionGraph"),
  expr: z.string().min(1, "Graph expression must not be empty."),
  domain: z.tuple([z.number(), z.number()]).optional(),
  ...OptionalLabelFields,
  ...OptionalDashedFields,
});
const SliderElementSchema = z.strictObject({
  ...SharedFigureElementFields,
  kind: z.literal("slider"),
  at: CoordinateSchema,
  min: z.number(),
  max: z.number(),
  step: z.number().positive("Slider step must be greater than zero."),
  value: z.number(),
  label: FigurePlainTextSchema.min(1, "Slider label must not be empty."),
});
const TextElementSchema = z.strictObject({
  ...SharedFigureElementFields,
  kind: z.literal("text"),
  at: CoordinateSchema,
  text: FigureAnnotationTextSchema,
});

const FigureElementDiscriminatedSchema = z.discriminatedUnion("kind", [
  PointElementSchema,
  PointOnElementSchema,
  SegmentElementSchema,
  LineElementSchema,
  CircleElementSchema,
  PolygonElementSchema,
  AngleElementSchema,
  RightAngleElementSchema,
  ParallelMarksElementSchema,
  LengthLabelElementSchema,
  FunctionGraphElementSchema,
  SliderElementSchema,
  TextElementSchema,
]);

export const FigureElementSchema = FigureElementDiscriminatedSchema.superRefine((element, context) => {
  if (element.kind === "circle") {
    if ((element.through === undefined) === (element.radius === undefined)) {
      context.addIssue({
        code: "custom",
        path: ["radius"],
        message: "A circle must have exactly one of through or radius.",
      });
    }
  }
  if (element.kind === "slider") {
    if (element.min >= element.max) {
      context.addIssue({
        code: "custom",
        path: ["max"],
        message: "Slider minimum must be less than its maximum.",
      });
    }
    if (element.value < element.min || element.value > element.max) {
      context.addIssue({
        code: "custom",
        path: ["value"],
        message: "Slider value must be within its minimum and maximum, inclusive.",
      });
    }
    if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(element.id) || element.id === "x" || element.id === "sqrt") {
      context.addIssue({
        code: "custom",
        path: ["id"],
        message: 'Slider ID must use letters, digits and underscores, and cannot be "x" or "sqrt".',
      });
    }
  }
  if (
    element.kind === "functionGraph" &&
    element.domain !== undefined &&
    element.domain[0] >= element.domain[1]
  ) {
    context.addIssue({
      code: "custom",
      path: ["domain"],
      message: "Graph domain minimum must be less than its maximum.",
    });
  }
});

export const FigureSchema = z.strictObject({
  boundingBox: z.tuple([z.number(), z.number(), z.number(), z.number()]),
  keepAspectRatio: z.boolean(),
  axes: z.boolean(),
  alt: z.string().min(1),
  caption: z.string().optional(),
  elements: z.array(FigureElementSchema),
}).superRefine(({ boundingBox }, context) => {
  if (boundingBox[0] >= boundingBox[2]) {
    context.addIssue({
      code: "custom",
      path: ["boundingBox"],
      message: "Bounding box must have positive width (x minimum must be less than x maximum).",
    });
  }
  if (boundingBox[3] >= boundingBox[1]) {
    context.addIssue({
      code: "custom",
      path: ["boundingBox"],
      message: "Bounding box must have positive height (y minimum must be less than y maximum).",
    });
  }
});

export const ExerciseStatementSchema = z.strictObject({
  title: RichTextSchema,
  text: RichTextSchema,
  known: z.array(RichTextSchema),
  goal: RichTextSchema,
});

const DiagnosticSchema = z.union([
  RichTextSchema,
  z.array(RichTextSchema).min(1, "A progressive diagnostic must contain at least one step."),
]);

export const GuidedSlotSchema = z.strictObject({
  id: LocalIdSchema,
  label: RichTextSchema,
  accept: z.array(LocalIdSchema).min(1, "A slot must accept at least one card ID."),
  fixed: LocalIdSchema.optional(),
  wide: z.boolean().optional(),
  hints: z.tuple([RichTextSchema, RichTextSchema, RichTextSchema], {
    error: "Each slot must have exactly three progressive hints.",
  }),
});

export const GuidedCardSchema = z.strictObject({
  id: LocalIdSchema,
  text: RichTextSchema,
});

export const GuidedDistractorSchema = z.strictObject({
  id: LocalIdSchema,
  text: RichTextSchema,
  diagnostic: DiagnosticSchema,
});

export const GuidedStageSchema = z.strictObject({
  id: LocalIdSchema,
  skillId: EntityIdSchema,
  title: RichTextSchema,
  description: RichTextSchema,
  given: RichTextSchema.optional(),
  solution: z.array(RichTextSchema).min(1),
  graphDescription: RichTextSchema.optional(),
  edges: z.array(z.tuple([LocalIdSchema, LocalIdSchema])).optional(),
  slots: z.array(GuidedSlotSchema).min(1),
  cards: z.array(GuidedCardSchema).min(1),
  distractorCount: z.number().int().min(0).default(3),
  distractors: z.array(GuidedDistractorSchema),
});

export const GuidedSlotsExerciseSchema = z.strictObject({
  ...EntityFields,
  type: z.literal("guided-slots"),
  statement: ExerciseStatementSchema,
  figure: FigureSchema.optional(),
  stages: z.array(GuidedStageSchema).min(1),
  solution: z.array(RichTextSchema).min(1),
  checks: z.array(z.string().min(1)).optional(),
});

const CatalogEntryFields = {
  id: EntityIdSchema,
  version: z.number().int().min(1, "Version must be a positive integer."),
  contentHash: z.string().regex(/^[a-f0-9]{64}$/, "Content hash must be a lowercase SHA-256 hex digest."),
};

export const CatalogEntrySchema = z.discriminatedUnion("status", [
  z.strictObject({
    ...CatalogEntryFields,
    status: z.literal("published"),
  }),
  z.strictObject({
    ...CatalogEntryFields,
    status: z.literal("retired"),
    replacedBy: EntityIdSchema.optional(),
  }),
]);

export const CatalogPackSchema = z.strictObject({
  courseId: EntityIdSchema,
  version: z.number().int().min(1, "Pack version must be a positive integer."),
  contentHash: z.string().regex(/^[a-f0-9]{64}$/, "Pack content hash must be a lowercase SHA-256 hex digest."),
});

export const CatalogSchema = z.strictObject({
  schemaVersion: z.literal(1),
  entries: z.array(CatalogEntrySchema),
  packs: z.array(CatalogPackSchema),
});

export const TombstoneSchema = z.strictObject({
  schemaVersion: z.literal(1),
  id: EntityIdSchema,
  version: z.number().int().min(1),
  status: z.literal("retired"),
  replacedBy: EntityIdSchema.optional(),
});

export const CoursePackSchema = z.strictObject({
  schemaVersion: z.literal(1),
  version: z.number().int().min(1, "Pack version must be a positive integer."),
  course: CourseSchema,
  skills: z.array(SkillSchema),
  exercises: z.array(GuidedSlotsExerciseSchema),
  tombstones: z.array(TombstoneSchema),
});

export type Course = z.infer<typeof CourseSchema>;
export type Courses = z.infer<typeof CoursesSchema>;
export type Skill = z.infer<typeof SkillSchema>;
export type Skills = z.infer<typeof SkillsSchema>;
export type ContentStatus = z.infer<typeof ContentStatusSchema>;
export type Figure = z.infer<typeof FigureSchema>;
export type FigureElement = z.infer<typeof FigureElementSchema>;
export type GuidedSlotsExercise = z.infer<typeof GuidedSlotsExerciseSchema>;
export type ContentCatalog = z.infer<typeof CatalogSchema>;
export type CatalogPack = z.infer<typeof CatalogPackSchema>;
export type CoursePack = z.infer<typeof CoursePackSchema>;
