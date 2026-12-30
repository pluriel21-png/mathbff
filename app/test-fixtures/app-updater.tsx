import { createRoot } from "react-dom/client";
import type { ComponentProps, ComponentType } from "react";
import {
  InMemoryAppUpdater,
  InMemoryBackupFolderProbe,
  type AppUpdateCheckResult,
  type AppUpdateInstallFailure,
  type AppUpdateInstallResult,
  type AppUpdater,
} from "@mathbff/domain";

import App from "../src/App";
import "../src/app.css";
import "katex/dist/katex.min.css";

declare global {
  interface Window {
    __appUpdaterFixture?: {
      getCheckCount: () => number;
      getInstallCount: () => number;
      getRunningVersion: () => Promise<string>;
      finishPendingInstall: () => void;
    };
  }
}

class TrackingInMemoryAppUpdater extends InMemoryAppUpdater {
  private checkCount = 0;
  private installCount = 0;
  private finishPendingInstall?: () => void;
  private readonly installScenario: "normal" | "fail-once" | "pending";

  constructor(
    options: ConstructorParameters<typeof InMemoryAppUpdater>[0],
    installScenario: "normal" | "fail-once" | "pending",
  ) {
    super(options);
    this.installScenario = installScenario;
  }

  override async checkForUpdate() {
    this.checkCount += 1;
    return super.checkForUpdate();
  }

  override async installUpdateAndRestart(): Promise<AppUpdateInstallResult> {
    this.installCount += 1;

    if (this.installScenario === "fail-once" && this.installCount === 1) {
      return { status: "failure", reason: "install-failed" };
    }

    if (this.installScenario === "pending") {
      return new Promise<AppUpdateInstallResult>((resolve) => {
        this.finishPendingInstall = () =>
          resolve({ status: "failure", reason: "install-failed" });
      });
    }

    return super.installUpdateAndRestart();
  }

  getCheckCount() {
    return this.checkCount;
  }

  getInstallCount() {
    return this.installCount;
  }

  finishPendingInstallRequest() {
    this.finishPendingInstall?.();
  }
}

function createUpdater(): TrackingInMemoryAppUpdater {
  const parameters = new URLSearchParams(window.location.search);
  const scenario = parameters.get("scenario");
  const installScenario =
    scenario === "install-fail-once"
      ? "fail-once"
      : scenario === "install-pending"
        ? "pending"
        : "normal";
  let checkResult: AppUpdateCheckResult = {
    status: "available",
    version: "0.0.2",
  };
  let installResult: AppUpdateInstallResult = { status: "success" };

  if (scenario === "check-failure") {
    checkResult = { status: "failure", reason: "unreachable" };
  }

  const failureReason = parameters.get("install-failure");
  const installFailures: readonly AppUpdateInstallFailure[] = [
    "download-failed",
    "signature-verification-failed",
    "install-failed",
    "restart-failed",
  ];
  if (
    failureReason &&
    installFailures.includes(failureReason as AppUpdateInstallFailure)
  ) {
    installResult = {
      status: "failure",
      reason: failureReason as AppUpdateInstallFailure,
    };
  }

  return new TrackingInMemoryAppUpdater(
    {
      runningVersion: "0.0.1",
      checkResult,
      installResult,
    },
    installScenario,
  );
}

const root = document.getElementById("root");
if (!root) {
  throw new Error("The app-updater fixture needs its root element");
}

const updater = createUpdater();
window.__appUpdaterFixture = {
  getCheckCount: () => updater.getCheckCount(),
  getInstallCount: () => updater.getInstallCount(),
  getRunningVersion: () => updater.getRunningVersion(),
  finishPendingInstall: () => updater.finishPendingInstallRequest(),
};

type AppWithUpdaterProps = ComponentProps<typeof App> & {
  appUpdater: AppUpdater;
};
const AppWithUpdater = App as unknown as ComponentType<AppWithUpdaterProps>;

createRoot(root).render(
  <AppWithUpdater
    backupFolderProbe={new InMemoryBackupFolderProbe()}
    appUpdater={updater}
  />,
);
