// @vitest-environment node

import { describe, expect, it } from "vitest";
import { evaluateCheck, evaluateExpression } from "../src/index.js";

describe("evaluateExpression", () => {
  it("applies arithmetic precedence and right-associative powers", () => {
    expect(evaluateExpression("2 + 3 * 4")).toBe(14);
    expect(evaluateExpression("2^3^2")).toBe(512);
    expect(evaluateExpression("(2 + 3) * 4")).toBe(20);
  });

  it("binds exponentiation before unary minus", () => {
    expect(evaluateExpression("-2^2")).toBe(-4);
    expect(evaluateExpression("(-2)^2")).toBe(4);
    expect(evaluateExpression("2^-2")).toBe(0.25);
  });

  it("rejects implicit multiplication", () => {
    expect(() => evaluateExpression("2(3)")).toThrow(/unexpected token/i);
  });

  it("evaluates square roots and only caller-supplied variables", () => {
    expect(evaluateExpression("sqrt(x^2) + offset", { x: 3, offset: 2 })).toBe(5);
    expect(() => evaluateExpression("x + 1", { y: 2 })).toThrow(/not allowed/i);
  });

  it.each([
    ["1 / 0", /division by zero/i],
    ["sqrt(-1)", /square root/i],
    ["1e3", /unexpected/i],
    ["1 +", /expected/i],
  ])("rejects invalid expression %s", (expression, message) => {
    expect(() => evaluateExpression(expression)).toThrow(message);
  });

  it.each([
    "globalThis.process.exit()",
    "Function('return 1')()",
    "Math.random()",
    "x.constructor",
  ])("rejects executable or property-access input %s", (expression) => {
    expect(() => evaluateExpression(expression, { x: 1 })).toThrow();
  });

  it("rejects arithmetic that produces a non-finite number", () => {
    expect(() => evaluateExpression("x * x", { x: 1e308 })).toThrow(/finite/i);
  });

  it("rejects a numeric literal that overflows the finite number range", () => {
    expect(() => evaluateExpression("9".repeat(400))).toThrow(/finite/i);
  });
});

describe("evaluateCheck", () => {
  it("compares expressions using relative tolerance 1e-9", () => {
    expect(evaluateCheck("1 == 1.0000000005")).toBe(true);
    expect(evaluateCheck("1 == 1.000000002")).toBe(false);
    expect(evaluateCheck("100000000 == 100000000.05")).toBe(true);
  });

  it("uses absolute tolerance for a small nonzero result compared with zero", () => {
    expect(evaluateCheck("sqrt(2)^2 - 2 == 0")).toBe(true);
  });

  it("applies the 1e-12 absolute tolerance at its boundary when comparing with zero", () => {
    expect(evaluateCheck("0.000000000001 == 0")).toBe(true);
    expect(evaluateCheck("0.0000000000010001 == 0")).toBe(false);
  });

  it("treats decimal-rounding residue as equal to zero", () => {
    expect(evaluateCheck("0.1 + 0.2 - 0.3 == 0")).toBe(true);
  });

  it("rejects checks that do not contain exactly one equality comparison", () => {
    expect(() => evaluateCheck("1 + 1")).toThrow(/==/);
    expect(() => evaluateCheck("1 == 1 == 1")).toThrow(/==/);
  });
});
