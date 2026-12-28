export interface ContentRepository<TItem, TExercise> {
  listItems(): readonly TItem[];
  getExercise(id: string): TExercise | undefined;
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
