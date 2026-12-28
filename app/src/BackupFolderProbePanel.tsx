import { useEffect, useState } from "react";

import type {
  BackupFolderProbe,
  BackupFolderProbeFailure,
} from "@mathbff/domain";

interface BackupFolderProbePanelProps {
  backupFolderProbe: BackupFolderProbe;
}

interface ProbeFeedback {
  message: string;
  tone: "error" | "success";
}

const failureMessages: Record<BackupFolderProbeFailure, string> = {
  "no-folder-chosen": "Choisis un dossier avant de lancer le test.",
  "folder-unavailable": "Le dossier mémorisé est introuvable ou inaccessible.",
  "write-failed": "Impossible d’écrire le fichier d’essai dans ce dossier.",
  "read-failed": "Le fichier d’essai a été écrit, mais il n’a pas pu être relu.",
  "read-mismatch": "Le contenu relu ne correspond pas au fichier écrit.",
};

export default function BackupFolderProbePanel({
  backupFolderProbe,
}: BackupFolderProbePanelProps) {
  const [folder, setFolder] = useState<string>();
  const [feedback, setFeedback] = useState<ProbeFeedback>();
  const [pendingAction, setPendingAction] = useState<
    "loading" | "choose" | "probe" | undefined
  >("loading");

  useEffect(() => {
    let active = true;

    setPendingAction("loading");
    void backupFolderProbe
      .getRememberedFolder()
      .then((rememberedFolder) => {
        if (active) {
          setFolder(rememberedFolder);
          setPendingAction(undefined);
        }
      })
      .catch(() => {
        if (active) {
          setFeedback({
            message: "Impossible de retrouver le dossier mémorisé. Réessaie.",
            tone: "error",
          });
          setPendingAction(undefined);
        }
      });

    return () => {
      active = false;
    };
  }, [backupFolderProbe]);

  const chooseFolder = async () => {
    if (pendingAction !== undefined) {
      return;
    }

    setPendingAction("choose");

    try {
      const chosenFolder = await backupFolderProbe.chooseFolder();
      if (chosenFolder !== undefined) {
        setFolder(chosenFolder);
        setFeedback(undefined);
      }
    } catch {
      setFeedback({
        message: "Impossible d’enregistrer ce dossier. Réessaie.",
        tone: "error",
      });
    } finally {
      setPendingAction(undefined);
    }
  };

  const probeFolder = async () => {
    if (pendingAction !== undefined) {
      return;
    }

    setFeedback(undefined);
    setPendingAction("probe");

    try {
      const result = await backupFolderProbe.probeFolder(folder);
      setFeedback(
        result.status === "success"
          ? { message: "Fichier écrit et relu", tone: "success" }
          : { message: failureMessages[result.reason], tone: "error" },
      );
    } catch {
      setFeedback({
        message: "Le test du dossier n’a pas pu aboutir. Réessaie.",
        tone: "error",
      });
    } finally {
      setPendingAction(undefined);
    }
  };

  return (
    <section
      className="backup-probe"
      aria-labelledby="backup-probe-heading"
      aria-busy={pendingAction !== undefined}
    >
      <h3 id="backup-probe-heading">Tester le dossier de sauvegarde</h3>
      <dl className="backup-probe__folder">
        <dt>Dossier mémorisé</dt>
        <dd>{folder ?? "Aucun dossier choisi"}</dd>
      </dl>
      <div className="backup-probe__actions">
        <button
          className="backup-probe__choose"
          type="button"
          onClick={() => void chooseFolder()}
          aria-disabled={pendingAction !== undefined}
        >
          Choisir un dossier
        </button>
        <button
          className="backup-probe__test"
          type="button"
          onClick={() => void probeFolder()}
          aria-disabled={pendingAction !== undefined}
        >
          Écrire et relire un fichier d’essai
        </button>
      </div>
      <div
        className={`backup-probe__result${feedback ? ` backup-probe__result--${feedback.tone}` : ""}`}
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {feedback?.message ?? ""}
      </div>
    </section>
  );
}
