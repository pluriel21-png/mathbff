import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import {
  CatalogSchema,
  CoursesSchema,
  CoursePackSchema,
  CourseSchema,
  FigureSchema,
  GuidedSlotsExerciseSchema,
  SkillSchema,
  SkillsSchema,
} from "../src/schemas.ts";

const schemas = [
  ["course", CourseSchema],
  ["courses", CoursesSchema],
  ["skill", SkillSchema],
  ["skills", SkillsSchema],
  ["guided-slots-exercise", GuidedSlotsExerciseSchema],
  ["figure", FigureSchema],
  ["content-catalog", CatalogSchema],
  ["course-pack", CoursePackSchema],
];
const outputDirectory = fileURLToPath(new URL("../json-schema/", import.meta.url));

mkdirSync(outputDirectory, { recursive: true });
for (const [name, schema] of schemas) {
  const jsonSchema = z.toJSONSchema(schema, { target: "draft-2020-12", io: "input" });
  const output = fileURLToPath(new URL(`../json-schema/${name}.schema.json`, import.meta.url));
  writeFileSync(output, `${JSON.stringify(jsonSchema, null, 2)}\n`);
}
console.log(`Exported ${schemas.length} JSON Schemas to packages/content/json-schema/.`);
