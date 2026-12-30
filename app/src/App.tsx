import { useEffect, useRef, useState } from "react";
import type { AppUpdater } from "@mathbff/domain";
import type { BackupFolderProbe } from "@mathbff/domain";

import BackupFolderProbePanel from "./BackupFolderProbePanel";
import type { Figure } from "@mathbff/content";
import FigureRenderer from "./preview/FigureRenderer";
import RichText from "./preview/RichText";

interface AppProps {
  appUpdater: AppUpdater;
  backupFolderProbe: BackupFolderProbe;
}

function checkFailureMessage(reason: "unreachable" | "invalid-update") {
  if (reason === "unreachable") {
    return "Vérification des mises à jour reportée.";
  }
  return "Vérification des mises à jour indisponible pour le moment.";
}

function installFailureMessage(
  reason:
    | "nothing-pending"
    | "download-failed"
    | "signature-verification-failed"
    | "install-failed"
    | "restart-failed",
) {
  switch (reason) {
    case "nothing-pending":
      return "L’offre de mise à jour n’est plus disponible. Ta progression n’a pas été modifiée.";
    case "download-failed":
      return "Impossible de télécharger la mise à jour. Ta progression n’a pas été modifiée.";
    case "signature-verification-failed":
      return "La signature de la mise à jour n’a pas pu être vérifiée. Ta progression n’a pas été modifiée.";
    case "install-failed":
      return "La mise à jour n’a pas pu être installée. Ta progression n’a pas été modifiée.";
    case "restart-failed":
      return "Le redémarrage n’a pas pu être confirmé. L’application reste ouverte et ta progression n’a pas été modifiée.";
  }
}

const thalesFigure = {
  boundingBox: [-1, 8, 11, -1],
  keepAspectRatio: true,
  axes: false,
  alt: "Triangle ABC ; D sur [AB], E sur [AC], (DE) est parallèle à (BC).",
  elements: [
    { id: "A", kind: "point", at: [5, 7], label: "A" },
    { id: "B", kind: "point", at: [0, 0], label: "B" },
    { id: "C", kind: "point", at: [10, 0], label: "C" },
    { id: "AB", kind: "segment", points: ["A", "B"] },
    { id: "AC", kind: "segment", points: ["A", "C"] },
    { id: "BC", kind: "segment", points: ["B", "C"] },
    { id: "D", kind: "pointOn", on: "AB", ratio: 0.6, label: "D" },
    { id: "E", kind: "pointOn", on: "AC", ratio: 0.6, label: "E" },
    { id: "DE", kind: "segment", points: ["D", "E"] },
  ],
} satisfies Figure;

export default function App({ appUpdater, backupFolderProbe }: AppProps) {
  const [runningVersion, setRunningVersion] = useState("…");
  const [updateOffer, setUpdateOffer] = useState<{ version: string }>();
  const [statusMessage, setStatusMessage] = useState("");
  const [installFailure, setInstallFailure] = useState("");
  const [installing, setInstalling] = useState(false);
  const mainHeadingRef = useRef<HTMLHeadingElement>(null);
  const laterButtonRef = useRef<HTMLButtonElement>(null);
  const updateDialogRef = useRef<HTMLDivElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const dialogOpenRef = useRef(false);
  const wasDialogOpenRef = useRef(false);
  const installingRef = useRef(false);
  const installFailureRef = useRef("");

  useEffect(() => {
    let active = true;

    void appUpdater.getRunningVersion().then(
      (version) => {
        if (active) setRunningVersion(version);
      },
      () => {
        if (active) setRunningVersion("indisponible");
      },
    );

    void appUpdater.checkForUpdate().then(
      (result) => {
        if (!active) return;
        if (result.status === "available") {
          const focusedElement = document.activeElement;
          returnFocusRef.current =
            focusedElement instanceof HTMLElement && focusedElement !== document.body
              ? focusedElement
              : mainHeadingRef.current;
          dialogOpenRef.current = true;
          setStatusMessage("");
          setInstallFailure("");
          installFailureRef.current = "";
          setUpdateOffer({ version: result.version });
        } else if (result.status === "failure") {
          setStatusMessage(checkFailureMessage(result.reason));
        }
      },
      () => {
        if (active) setStatusMessage(checkFailureMessage("unreachable"));
      },
    );

    return () => {
      active = false;
    };
  }, [appUpdater]);

  useEffect(() => {
    if (updateOffer === undefined) {
      if (wasDialogOpenRef.current) {
        wasDialogOpenRef.current = false;
        returnFocusRef.current?.focus();
      }
      return;
    }

    wasDialogOpenRef.current = true;
    laterButtonRef.current?.focus();
    const handleDialogKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        if (installingRef.current) return;
        dialogOpenRef.current = false;
        setUpdateOffer(undefined);
        setStatusMessage(installFailureRef.current);
        return;
      }

      if (event.key !== "Tab") return;
      const dialog = updateDialogRef.current;
      const buttons = dialog?.querySelectorAll<HTMLButtonElement>("button");
      if (!buttons?.length) return;
      const firstButton = buttons[0];
      const lastButton = buttons[buttons.length - 1];
      if (!firstButton || !lastButton) return;
      if (event.shiftKey && document.activeElement === firstButton) {
        event.preventDefault();
        lastButton.focus();
      } else if (!event.shiftKey && document.activeElement === lastButton) {
        event.preventDefault();
        firstButton.focus();
      } else if (!dialog?.contains(document.activeElement)) {
        event.preventDefault();
        firstButton.focus();
      }
    };

    document.addEventListener("keydown", handleDialogKeyDown);
    return () => document.removeEventListener("keydown", handleDialogKeyDown);
  }, [updateOffer]);

  async function installUpdate() {
    if (installingRef.current) return;

    installingRef.current = true;
    setInstalling(true);
    setStatusMessage("");
    setInstallFailure("");
    installFailureRef.current = "";

    try {
      const result = await appUpdater.installUpdateAndRestart();
      if (result.status === "success") {
        dialogOpenRef.current = false;
        setUpdateOffer(undefined);
        setStatusMessage("La mise à jour a été lancée. L’application va redémarrer.");
      } else {
        const message = installFailureMessage(result.reason);
        installFailureRef.current = message;
        setInstallFailure(message);
        if (!dialogOpenRef.current) setStatusMessage(message);
      }
    } catch {
      const message = installFailureMessage("install-failed");
      installFailureRef.current = message;
      setInstallFailure(message);
      if (!dialogOpenRef.current) setStatusMessage(message);
    } finally {
      installingRef.current = false;
      setInstalling(false);
    }
  }

  function closeUpdateDialog() {
    if (installingRef.current) return;
    dialogOpenRef.current = false;
    setUpdateOffer(undefined);
    setStatusMessage(installFailureRef.current);
  }

  return (
    <>
      <main className="spike-screen">
        <header className="spike-header">
          <h1 ref={mainHeadingRef} tabIndex={-1}>Atelier de contenus</h1>
          <span className="running-version">
            Version {runningVersion}
          </span>
        </header>
        <p>Préparation des outils locaux de MathBFF.</p>
        <div className="app-update-status" role="status" aria-live="polite">
          {statusMessage}
        </div>
        <section className="spike-example" aria-labelledby="thales-heading">
          <h2 id="thales-heading">Théorème de Thalès</h2>
          <div className="spike-equation">
            <RichText value={String.raw`$$\frac{AD}{AB} = \frac{AE}{AC}$$`} />
          </div>
          <FigureRenderer figure={thalesFigure} />
          <BackupFolderProbePanel backupFolderProbe={backupFolderProbe} />
        </section>
      </main>
      {updateOffer !== undefined && (
        <div className="app-update-overlay">
          <section
            ref={updateDialogRef}
            className="app-update-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="app-update-title"
            aria-describedby="app-update-description"
          >
            <h2 id="app-update-title">Une nouvelle version est prête</h2>
            <p id="app-update-description">
              La version {updateOffer.version} de l’application est disponible.
              L’installer maintenant ? L’application redémarrera.
            </p>
            <div className="app-update-feedback" role="status" aria-live="polite">
              {installing ? "" : installFailure}
            </div>
            <div className="app-update-actions">
              <button
                ref={laterButtonRef}
                className="app-update-later"
                type="button"
                onClick={closeUpdateDialog}
                aria-disabled={installing}
              >
                Plus tard
              </button>
              <button
                className="app-update-install"
                type="button"
                onClick={() => void installUpdate()}
                aria-disabled={installing}
              >
                Installer et redémarrer
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
