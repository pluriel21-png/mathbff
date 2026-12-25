import path from "node:path";
import { expect, it } from "vitest";
import ts from "typescript";

const repositoryRoot = process.cwd();
const configPath = path.join(repositoryRoot, "tsconfig.json");
const config = ts.readConfigFile(configPath, ts.sys.readFile);
const project = ts.parseJsonConfigFileContent(
  config.config,
  ts.sys,
  repositoryRoot,
);
const thisTestFile = path.join(
  repositoryRoot,
  "packages/domain/tests/typecheck-coverage.test.ts",
);
const normalizePath = (filePath: string) => filePath.replaceAll("\\", "/");

it("includes package unit tests in the root TypeScript project", () => {
  expect(project.fileNames.map(normalizePath)).toContain(
    normalizePath(thisTestFile),
  );
});
