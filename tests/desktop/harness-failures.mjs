export function throwHarnessFailures(testFailed, testError, cleanupErrors) {
  if (testFailed) {
    if (cleanupErrors.length > 0) {
      console.error("Harness cleanup also failed after the test failed:", ...cleanupErrors);
    }

    throw testError;
  }

  if (cleanupErrors.length > 0) {
    throw new AggregateError(cleanupErrors, "Desktop harness cleanup failed");
  }
}
