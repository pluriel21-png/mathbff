import { beforeEach, describe, expect, it, vi } from "vitest";

import type {
  AppUpdateCheckResult,
  AppUpdateInstallResult,
  AppUpdater,
} from "@mathbff/domain";
import { invoke } from "@tauri-apps/api/core";

import { TauriAppUpdater } from "./app-updater.ts";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
}));

const invokeMock = vi.mocked(invoke);

describe("TauriAppUpdater", () => {
  let updater: AppUpdater;

  beforeEach(() => {
    invokeMock.mockReset();
    updater = new TauriAppUpdater();
  });

  it("reads the running version from the Rust application command", async () => {
    invokeMock.mockResolvedValueOnce("0.0.1");

    await expect(updater.getRunningVersion()).resolves.toBe("0.0.1");
    expect(invokeMock.mock.calls).toEqual([["get_running_version"]]);
  });

  it("checks the configured update source without accepting webview-supplied settings", async () => {
    const result: AppUpdateCheckResult = {
      status: "available",
      version: "0.0.2",
    };
    invokeMock.mockResolvedValueOnce(result);

    await expect(updater.checkForUpdate()).resolves.toEqual(result);
    expect(invokeMock.mock.calls).toEqual([["check_for_app_update"]]);
  });

  it("preserves typed failures returned by the Rust update check", async () => {
    const result: AppUpdateCheckResult = {
      status: "failure",
      reason: "invalid-update",
    };
    invokeMock.mockResolvedValueOnce(result);

    await expect(updater.checkForUpdate()).resolves.toEqual(result);
  });

  it("returns unreachable when the Rust update check cannot be reached", async () => {
    invokeMock.mockRejectedValueOnce(new Error("private IPC details"));

    await expect(updater.checkForUpdate()).resolves.toEqual({
      status: "failure",
      reason: "unreachable",
    });
  });

  it("installs only the Rust-held offer and asks Rust to restart", async () => {
    const result: AppUpdateInstallResult = { status: "success" };
    invokeMock.mockResolvedValueOnce(result);

    await expect(updater.installUpdateAndRestart()).resolves.toEqual(result);
    expect(invokeMock.mock.calls).toEqual([
      ["install_app_update_and_restart"],
    ]);
  });

  it("preserves typed failures returned by the Rust install command", async () => {
    const result: AppUpdateInstallResult = {
      status: "failure",
      reason: "signature-verification-failed",
    };
    invokeMock.mockResolvedValueOnce(result);

    await expect(updater.installUpdateAndRestart()).resolves.toEqual(result);
  });

  it("returns restart-failed when the install command loses its IPC connection", async () => {
    invokeMock.mockRejectedValueOnce(new Error("private IPC details"));

    await expect(updater.installUpdateAndRestart()).resolves.toEqual({
      status: "failure",
      reason: "restart-failed",
    });
  });
});
