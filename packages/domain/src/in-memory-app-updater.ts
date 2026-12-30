import type {
  AppUpdateCheckResult,
  AppUpdateInstallResult,
  AppUpdater,
} from "./ports.ts";

export interface InMemoryAppUpdaterOptions {
  runningVersion?: string;
  checkResult?: AppUpdateCheckResult;
  installResult?: AppUpdateInstallResult;
}

export class InMemoryAppUpdater implements AppUpdater {
  private runningVersion: string;
  private readonly checkResult: AppUpdateCheckResult;
  private readonly installResult: AppUpdateInstallResult;
  private pendingUpdate: { version: string } | undefined;

  constructor(options: InMemoryAppUpdaterOptions = {}) {
    this.runningVersion = options.runningVersion ?? "0.0.0";
    this.checkResult = options.checkResult ?? { status: "up-to-date" };
    this.installResult = options.installResult ?? { status: "success" };
  }

  async getRunningVersion(): Promise<string> {
    return this.runningVersion;
  }

  async checkForUpdate(): Promise<AppUpdateCheckResult> {
    this.pendingUpdate =
      this.checkResult.status === "available"
        ? { version: this.checkResult.version }
        : undefined;
    return this.checkResult;
  }

  async installUpdateAndRestart(): Promise<AppUpdateInstallResult> {
    if (this.pendingUpdate === undefined) {
      return { status: "failure", reason: "nothing-pending" };
    }

    if (this.installResult.status === "success") {
      this.runningVersion = this.pendingUpdate.version;
      this.pendingUpdate = undefined;
    }
    return this.installResult;
  }
}
