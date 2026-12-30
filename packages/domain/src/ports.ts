export interface ContentRepository<TItem, TExercise> {
  listItems(): readonly TItem[];
  getExercise(id: string): TExercise | undefined;
}

export type AppUpdateCheckFailure = "unreachable" | "invalid-update";

export type AppUpdateCheckResult =
  | { status: "up-to-date" }
  | { status: "available"; version: string }
  | { status: "failure"; reason: AppUpdateCheckFailure };

export type AppUpdateInstallFailure =
  | "nothing-pending"
  | "download-failed"
  | "signature-verification-failed"
  | "install-failed"
  | "restart-failed";

export type AppUpdateInstallResult =
  | { status: "success" }
  | { status: "failure"; reason: AppUpdateInstallFailure };

export interface AppUpdater {
  getRunningVersion(): Promise<string>;
  checkForUpdate(): Promise<AppUpdateCheckResult>;
  installUpdateAndRestart(): Promise<AppUpdateInstallResult>;
}

export type BackupFolderProbeFailure =
  | "no-folder-chosen"
  | "folder-unavailable"
  | "write-failed"
  | "read-failed"
  | "read-mismatch";

export type BackupFolderProbeResult =
  | { status: "success" }
  | { status: "failure"; reason: BackupFolderProbeFailure };

export interface BackupFolderProbe {
  getRememberedFolder(): Promise<string | undefined>;
  chooseFolder(): Promise<string | undefined>;
  probeFolder(folder: string | undefined): Promise<BackupFolderProbeResult>;
}
