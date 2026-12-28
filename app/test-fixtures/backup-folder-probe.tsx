import { createRoot } from "react-dom/client";

import {
  InMemoryBackupFolderProbe,
  type BackupFolderProbe,
  type BackupFolderProbeFailure,
} from "@mathbff/domain";

import BackupFolderProbePanel from "../src/BackupFolderProbePanel";

const rememberedFolder = "/cloud/iCloud Drive";

function createProbe(fixture: string | null): BackupFolderProbe {
  if (fixture === "choose-success") {
    return new InMemoryBackupFolderProbe({
      folderToChoose: "/cloud/OneDrive",
    });
  }

  if (fixture === "fresh") {
    return new InMemoryBackupFolderProbe();
  }

  if (fixture === "get-error" || fixture === "choose-error" || fixture === "probe-error") {
    return {
      getRememberedFolder: async () => {
        if (fixture === "get-error") {
          throw new Error("test get failure");
        }
        return fixture === "probe-error" ? rememberedFolder : undefined;
      },
      chooseFolder: async () => {
        if (fixture === "choose-error") {
          throw new Error("test choose failure");
        }
        return undefined;
      },
      probeFolder: async () => {
        throw new Error("test probe failure");
      },
    };
  }

  const failure = fixture as BackupFolderProbeFailure | null;
  const failureOptions = {
    "folder-unavailable": { unavailableFolders: [rememberedFolder] },
    "write-failed": { writeFailureFolders: [rememberedFolder] },
    "read-failed": { readFailureFolders: [rememberedFolder] },
    "read-mismatch": { mismatchedReadFolders: [rememberedFolder] },
  } as const;

  if (failure && failure in failureOptions) {
    return new InMemoryBackupFolderProbe({
      rememberedFolder,
      ...failureOptions[failure as keyof typeof failureOptions],
    });
  }

  throw new Error(`Unknown backup-folder probe fixture: ${String(fixture)}`);
}

const root = document.getElementById("root");
if (!root) {
  throw new Error("The backup-folder probe fixture needs its root element");
}

const fixture = new URLSearchParams(window.location.search).get("fixture");
createRoot(root).render(
  <BackupFolderProbePanel backupFolderProbe={createProbe(fixture)} />,
);
