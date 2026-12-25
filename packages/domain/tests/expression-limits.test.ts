// @vitest-environment node

import { describe, expect, it } from "vitest";
import { evaluateExpression } from "../src/index.js";

describe("expression limits", () => {
  it("evaluates a maximum-length deeply nested expression without overflowing", () => {
    const expression = `${"(".repeat(499)}1${")".repeat(499)}`;
    expect(expression).toHaveLength(999);
    expect(evaluateExpression(expression)).toBe(1);
  });

  it("evaluates a maximum-length unary expression without overflowing", () => {
    const expression = `${"+".repeat(999)}1`;
    expect(expression).toHaveLength(1000);
    expect(evaluateExpression(expression)).toBe(1);
  });

  it("rejects expressions longer than 1000 characters with a parse error", () => {
    expect(() => evaluateExpression("1+".repeat(500) + "1")).toThrow(/at most 1000 characters/i);
  });
});
