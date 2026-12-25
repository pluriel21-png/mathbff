import { z } from "zod";

const entityIdPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const localIdPattern = /^[A-Za-z][A-Za-z0-9_-]*$/;

export const EntityIdSchema = z
  .string()
  .regex(entityIdPattern, "Use a lowercase kebab-case entity ID (for example, thales-recognise).");

export const LocalIdSchema = z
  .string()
  .regex(localIdPattern, "Use a local ID beginning with a letter and containing only letters, digits, _ or -.");

export const ContentStatusSchema = z.enum(["draft", "published", "retired"]);
const RichTextSchema = z.string().min(1, "RichText must not be empty.");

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

export const SkillSchema = z.strictObject({
  ...EntityFields,
  courseIds: z.array(EntityIdSchema).min(1),
  topicIds: z.array(EntityIdSchema).min(1),
  title: z.string().min(1),
  prerequisites: z.array(EntityIdSchema),
});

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

export const FigureElementSchema = z
  .object({
    id: LocalIdSchema,
    kind: FigureElementKindSchema,
  })
  .passthrough();

export const FigureSchema = z.strictObject({
  boundingBox: z.tuple([z.number(), z.number(), z.number(), z.number()]),
  keepAspectRatio: z.boolean(),
  axes: z.boolean(),
  alt: z.string().min(1),
  caption: z.string().optional(),
  elements: z.array(FigureElementSchema),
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
  accept: z.array(LocalIdSchema).min(1),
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
  version: z.number().int().min(1),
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

export const CatalogSchema = z.strictObject({
  schemaVersion: z.literal(1),
  entries: z.array(CatalogEntrySchema),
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
export type Skill = z.infer<typeof SkillSchema>;
export type Figure = z.infer<typeof FigureSchema>;
export type FigureElement = z.infer<typeof FigureElementSchema>;
export type GuidedSlotsExercise = z.infer<typeof GuidedSlotsExerciseSchema>;
export type ContentCatalog = z.infer<typeof CatalogSchema>;
export type CoursePack = z.infer<typeof CoursePackSchema>;
