import type {
  BackupFolderProbe,
  BackupFolderProbeResult,
} from "./ports.ts";

export interface InMemoryBackupFolderProbeOptions {
  rememberedFolder?: string;
  folderToChoose?: string;
  unavailableFolders?: readonly string[];
  writeFailureFolders?: readonly string[];
  readFailureFolders?: readonly string[];
  mismatchedReadFolders?: readonly string[];
}

const probeContents = "MathBFF backup folder probe";

export class InMemoryBackupFolderProbe implements BackupFolderProbe {
  private rememberedFolder: string | undefined;
  private readonly folderToChoose: string | undefined;
  private readonly unavailableFolders: readonly string[];
  private readonly writeFailureFolders: readonly string[];
  private readonly readFailureFolders: readonly string[];
  private readonly mismatchedReadFolders: readonly string[];
  private readonly files = new Map<string, string>();

  constructor(options: InMemoryBackupFolderProbeOptions = {}) {
    this.rememberedFolder = options.rememberedFolder;
    this.folderToChoose = options.folderToChoose;
    this.unavailableFolders = options.unavailableFolders ?? [];
    this.writeFailureFolders = options.writeFailureFolders ?? [];
    this.readFailureFolders = options.readFailureFolders ?? [];
    this.mismatchedReadFolders = options.mismatchedReadFolders ?? [];
  }

  async getRememberedFolder(): Promise<string | undefined> {
    return this.rememberedFolder;
  }

  async chooseFolder(): Promise<string | undefined> {
    if (this.folderToChoose !== undefined) {
      this.rememberedFolder = this.folderToChoose;
    }
    return this.folderToChoose;
  }

  async probeFolder(folder: string | undefined): Promise<BackupFolderProbeResult> {
    if (folder === undefined || folder.length === 0) {
      return { status: "failure", reason: "no-folder-chosen" };
    }
    if (this.unavailableFolders.includes(folder)) {
      return { status: "failure", reason: "folder-unavailable" };
    }
    if (this.writeFailureFolders.includes(folder)) {
      return { status: "failure", reason: "write-failed" };
    }

    this.files.set(folder, probeContents);
    if (this.readFailureFolders.includes(folder)) {
      return { status: "failure", reason: "read-failed" };
    }
    const readContents = this.mismatchedReadFolders.includes(folder)
      ? `${probeContents} (mismatched)`
      : this.files.get(folder);
    if (readContents !== probeContents) {
      return { status: "failure", reason: "read-mismatch" };
    }

    return { status: "success" };
  }
}
