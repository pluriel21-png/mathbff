import { expect, it } from "vitest";
import { InMemoryBackupFolderProbe } from "../src/index.ts";
import type {
  BackupFolderProbe,
  InMemoryBackupFolderProbeOptions,
} from "../src/index.ts";

function createProbe(options?: InMemoryBackupFolderProbeOptions): BackupFolderProbe {
  return new InMemoryBackupFolderProbe(options);
}

it("remembers a chosen folder and verifies a test-file round trip", async () => {
  const probe = createProbe({
    folderToChoose: "/cloud/OneDrive/MathBFF",
  });

  const selectedFolder = await probe.chooseFolder();

  expect(selectedFolder).toBe("/cloud/OneDrive/MathBFF");
  expect(await probe.getRememberedFolder()).toBe("/cloud/OneDrive/MathBFF");
  expect(await probe.probeFolder(selectedFolder)).toEqual({ status: "success" });
});

it("keeps the remembered folder when choosing is cancelled", async () => {
  const probe = createProbe({ rememberedFolder: "/cloud/iCloud/MathBFF" });

  expect(await probe.chooseFolder()).toBeUndefined();
  expect(await probe.getRememberedFolder()).toBe("/cloud/iCloud/MathBFF");
  expect(await probe.probeFolder(undefined)).toEqual({
    status: "failure",
    reason: "no-folder-chosen",
  });
});

it("reports when a chosen folder is unavailable", async () => {
  const probe = createProbe({ unavailableFolders: ["/cloud/OneDrive/MathBFF"] });

  expect(await probe.probeFolder("/cloud/OneDrive/MathBFF")).toEqual({
    status: "failure",
    reason: "folder-unavailable",
  });
});

it("reports a failed write", async () => {
  const probe = createProbe({ writeFailureFolders: ["/cloud/iCloud/MathBFF"] });

  expect(await probe.probeFolder("/cloud/iCloud/MathBFF")).toEqual({
    status: "failure",
    reason: "write-failed",
  });
});

it("reports a failed read", async () => {
  const probe = createProbe({ readFailureFolders: ["/cloud/iCloud/MathBFF"] });

  expect(await probe.probeFolder("/cloud/iCloud/MathBFF")).toEqual({
    status: "failure",
    reason: "read-failed",
  });
});

it("reports when the test file contents do not match", async () => {
  const probe = createProbe({ mismatchedReadFolders: ["/cloud/OneDrive/MathBFF"] });

  expect(await probe.probeFolder("/cloud/OneDrive/MathBFF")).toEqual({
    status: "failure",
    reason: "read-mismatch",
  });
});
