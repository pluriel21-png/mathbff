// @vitest-environment node

import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";

describe("native Node TypeScript imports", () => {
  it.each([
    ["content index", "./packages/content/src/index.ts"],
    ["content validator", "./packages/content/src/validator.ts"],
    ["content directory validator", "./packages/content/src/directory-validator.ts"],
    ["domain index", "./packages/domain/src/index.ts"],
  ])("loads the %s entry point without a bundler", (_name, entryPoint) => {
    expect(() =>
      execFileSync(process.execPath, ["-e", `import('${entryPoint}')`], {
        cwd: process.cwd(),
        stdio: "pipe",
      }),
    ).not.toThrow();
  });
});
