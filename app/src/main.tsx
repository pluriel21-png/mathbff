import { isTauri } from "@tauri-apps/api/core";
import { InMemoryBackupFolderProbe } from "@mathbff/domain";
import { createRoot } from "react-dom/client";
import { TauriBackupFolderProbe } from "./adapters/desktop/backup-folder-probe";
import App from "./App";
import "./app.css";
import "katex/dist/katex.min.css";

const container = document.getElementById("root");
const backupFolderProbe = isTauri()
  ? new TauriBackupFolderProbe()
  : new InMemoryBackupFolderProbe();

if (container) {
  createRoot(container).render(<App backupFolderProbe={backupFolderProbe} />);
}
