import { expect, it } from "vitest";
import { InMemoryAppUpdater } from "../src/index.ts";

it("reports its running version and is up to date by default", async () => {
  const updater = new InMemoryAppUpdater();

  expect(await updater.getRunningVersion()).toBe("0.0.0");
  expect(await updater.checkForUpdate()).toEqual({ status: "up-to-date" });
});

it("installs an offered version only after an explicit install call", async () => {
  const updater = new InMemoryAppUpdater({
    checkResult: { status: "available", version: "0.0.2" },
  });

  expect(await updater.checkForUpdate()).toEqual({
    status: "available",
    version: "0.0.2",
  });
  expect(await updater.getRunningVersion()).toBe("0.0.0");
  expect(await updater.installUpdateAndRestart()).toEqual({ status: "success" });
  expect(await updater.getRunningVersion()).toBe("0.0.2");
});

it("returns a typed failure when checking for an update fails", async () => {
  const updater = new InMemoryAppUpdater({
    checkResult: { status: "failure", reason: "unreachable" },
  });

  expect(await updater.checkForUpdate()).toEqual({
    status: "failure",
    reason: "unreachable",
  });
});

it("does not install when there is no offered update", async () => {
  const updater = new InMemoryAppUpdater();

  expect(await updater.installUpdateAndRestart()).toEqual({
    status: "failure",
    reason: "nothing-pending",
  });
});

it("returns a typed failure when installing an offered update fails", async () => {
  const updater = new InMemoryAppUpdater({
    checkResult: { status: "available", version: "0.0.2" },
    installResult: { status: "failure", reason: "signature-verification-failed" },
  });

  await updater.checkForUpdate();
  expect(await updater.installUpdateAndRestart()).toEqual({
    status: "failure",
    reason: "signature-verification-failed",
  });
});
