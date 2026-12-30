import { invoke } from "@tauri-apps/api/core";

import type {
  AppUpdateCheckResult,
  AppUpdateInstallResult,
  AppUpdater,
} from "@mathbff/domain";

export class TauriAppUpdater implements AppUpdater {
  getRunningVersion(): Promise<string> {
    return invoke<string>("get_running_version");
  }

  async checkForUpdate(): Promise<AppUpdateCheckResult> {
    try {
      return await invoke<AppUpdateCheckResult>("check_for_app_update");
    } catch {
      return { status: "failure", reason: "unreachable" };
    }
  }

  async installUpdateAndRestart(): Promise<AppUpdateInstallResult> {
    try {
      return await invoke<AppUpdateInstallResult>(
        "install_app_update_and_restart",
      );
    } catch {
      return { status: "failure", reason: "restart-failed" };
    }
  }
}
