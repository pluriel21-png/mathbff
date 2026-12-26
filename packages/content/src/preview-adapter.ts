import { fileURLToPath } from "node:url";
import { validateContentDirectory } from "./directory-validator.ts";

const defaultContentDirectory = fileURLToPath(
  new URL("../../../content/", import.meta.url),
);

export type PreviewLoadResult = ReturnType<typeof validateContentDirectory>;

export function loadPreviewContentDirectory(
  directory = defaultContentDirectory,
): PreviewLoadResult {
  return validateContentDirectory(directory);
}
