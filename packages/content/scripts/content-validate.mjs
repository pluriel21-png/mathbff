import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateContentDirectory } from "../src/directory-validator.ts";

const repositoryRoot = fileURLToPath(new URL("../../../", import.meta.url));
const directory = process.argv[2]
  ? path.resolve(process.cwd(), process.argv[2])
  : path.join(repositoryRoot, "content");
const validation = validateContentDirectory(directory);

for (const notice of validation.notices) {
  console.warn(`Notice: ${notice}`);
}
for (const error of validation.errors) {
  console.error(error);
}

if (validation.valid) {
  console.log(`Content validation passed: ${directory}`);
} else {
  process.exitCode = 1;
}
