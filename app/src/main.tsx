import { isTauri } from "@tauri-apps/api/core";
import {
  InMemoryAppUpdater,
  InMemoryBackupFolderProbe,
} from "@mathbff/domain";
import { createRoot } from "react-dom/client";
import appPackage from "../package.json";
import { TauriBackupFolderProbe } from "./adapters/desktop/backup-folder-probe";
import { TauriAppUpdater } from "./adapters/desktop/app-updater";
import App from "./App";
import "./app.css";
import "katex/dist/katex.min.css";

const container = document.getElementById("root");
const backupFolderProbe = isTauri()
  ? new TauriBackupFolderProbe()
  : new InMemoryBackupFolderProbe();
const appUpdater = isTauri()
  ? new TauriAppUpdater()
  : new InMemoryAppUpdater({ runningVersion: appPackage.version });

if (container) {
  createRoot(container).render(
    <App appUpdater={appUpdater} backupFolderProbe={backupFolderProbe} />,
  );
}
