// @vitest-environment node

import { describe, expect, it } from "vitest";
import { validateExpression } from "../src/index.js";

describe("validateExpression", () => {
  it("checks syntax without evaluating a mathematically undefined expression", () => {
    expect(() => validateExpression("sqrt(-1)", ["x"])).not.toThrow();
  });

  it("rejects variables outside the supplied allow-list", () => {
    expect(() => validateExpression("x + y", ["x"])).toThrow(/variable "y".*use one of: x/i);
  });

  it("rejects malformed expressions", () => {
    expect(() => validateExpression("x +", ["x"])).toThrow(/expected/i);
  });
});
