import { invoke } from "@tauri-apps/api/core";

import type {
  BackupFolderProbe,
  BackupFolderProbeResult,
} from "@mathbff/domain";

export class TauriBackupFolderProbe implements BackupFolderProbe {
  async getRememberedFolder(): Promise<string | undefined> {
    const folder = await invoke<string | null>("get_remembered_backup_folder");
    return folder ?? undefined;
  }

  async chooseFolder(): Promise<string | undefined> {
    const folder = await invoke<string | null>("choose_backup_folder");
    return folder ?? undefined;
  }

  async probeFolder(folder: string | undefined): Promise<BackupFolderProbeResult> {
    if (!folder) {
      return { status: "failure", reason: "no-folder-chosen" };
    }

    const rememberedFolder = await this.getRememberedFolder();
    if (rememberedFolder !== folder) {
      return { status: "failure", reason: "folder-unavailable" };
    }

    return invoke<BackupFolderProbeResult>("probe_remembered_backup_folder");
  }
}
