import { expect, test, vi } from "vitest";
import { throwHarnessFailures } from "./harness-failures.mjs";

test("keeps the original assertion error when cleanup also fails", () => {
  const assertionError = new Error("assertion failed");
  const cleanupError = new Error("cleanup failed");
  const logError = vi.spyOn(console, "error").mockImplementation(() => {});

  try {
    let caughtError;
    try {
      throwHarnessFailures(true, assertionError, [cleanupError]);
    } catch (error) {
      caughtError = error;
    }

    expect(caughtError).toBe(assertionError);
    expect(logError).toHaveBeenCalledWith(
      "Harness cleanup also failed after the test failed:",
      cleanupError,
    );
  } finally {
    logError.mockRestore();
  }
});

test("reports cleanup failures after an otherwise successful test", () => {
  const cleanupError = new Error("application process did not exit");

  try {
    throwHarnessFailures(false, undefined, [cleanupError]);
    expect.fail("cleanup failure should fail the harness");
  } catch (error) {
    expect(error).toBeInstanceOf(AggregateError);
    expect(error.message).toBe("Desktop harness cleanup failed");
    expect(error.errors).toEqual([cleanupError]);
  }
});
