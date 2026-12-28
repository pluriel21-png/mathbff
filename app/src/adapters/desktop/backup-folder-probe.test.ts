import { beforeEach, describe, expect, it, vi } from "vitest";

import type {
  BackupFolderProbe,
  BackupFolderProbeResult,
} from "@mathbff/domain";
import { invoke } from "@tauri-apps/api/core";

import { TauriBackupFolderProbe } from "./backup-folder-probe.ts";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
}));

const invokeMock = vi.mocked(invoke);

describe("TauriBackupFolderProbe", () => {
  let probe: BackupFolderProbe;

  beforeEach(() => {
    invokeMock.mockReset();
    probe = new TauriBackupFolderProbe();
  });

  it("loads the remembered folder through the Rust command", async () => {
    invokeMock.mockResolvedValueOnce("/cloud/iCloud Drive");

    await expect(probe.getRememberedFolder()).resolves.toBe("/cloud/iCloud Drive");
    expect(invokeMock).toHaveBeenCalledWith("get_remembered_backup_folder");
  });

  it("maps a cancelled folder choice to undefined", async () => {
    invokeMock.mockResolvedValueOnce(null);

    await expect(probe.chooseFolder()).resolves.toBeUndefined();
    expect(invokeMock).toHaveBeenCalledWith("choose_backup_folder");
  });

  it("returns the folder selected by the native Rust dialog", async () => {
    invokeMock.mockResolvedValueOnce("/cloud/OneDrive");

    await expect(probe.chooseFolder()).resolves.toBe("/cloud/OneDrive");
    expect(invokeMock).toHaveBeenCalledWith("choose_backup_folder");
  });

  it("probes only the remembered folder without sending a path to Rust", async () => {
    const success: BackupFolderProbeResult = { status: "success" };
    invokeMock
      .mockResolvedValueOnce("/cloud/OneDrive")
      .mockResolvedValueOnce(success);

    await expect(probe.probeFolder("/cloud/OneDrive")).resolves.toEqual(success);
    expect(invokeMock.mock.calls).toEqual([
      ["get_remembered_backup_folder"],
      ["probe_remembered_backup_folder"],
    ]);
  });

  it("rejects a caller-supplied path that differs from the remembered folder", async () => {
    invokeMock.mockResolvedValueOnce("/cloud/iCloud Drive");

    await expect(probe.probeFolder("/outside/private-folder")).resolves.toEqual({
      status: "failure",
      reason: "folder-unavailable",
    });
    expect(invokeMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    "folder-unavailable",
    "write-failed",
    "read-failed",
    "read-mismatch",
  ] as const)("preserves the Rust probe failure reason %s", async (reason) => {
    const failure: BackupFolderProbeResult = { status: "failure", reason };
    invokeMock
      .mockResolvedValueOnce("/cloud/iCloud Drive")
      .mockResolvedValueOnce(failure);

    await expect(probe.probeFolder("/cloud/iCloud Drive")).resolves.toEqual(failure);
  });

  it("does not probe when no folder was supplied", async () => {
    await expect(probe.probeFolder(undefined)).resolves.toEqual({
      status: "failure",
      reason: "no-folder-chosen",
    });
    expect(invokeMock).not.toHaveBeenCalled();
  });
});
