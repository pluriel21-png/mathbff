import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type {
  BackupFolderProbe,
  BackupFolderProbeResult,
} from "@mathbff/domain";

import BackupFolderProbePanel from "./BackupFolderProbePanel";

afterEach(() => cleanup());

function deferred<T>() {
  let resolvePromise!: (value: T) => void;
  const promise = new Promise<T>((resolve) => {
    resolvePromise = resolve;
  });

  return {
    promise,
    resolve: (value: T) => resolvePromise(value),
  };
}

async function waitForLoadedPanel() {
  await waitFor(() => expect(screen.getByRole("region", {
    name: "Tester le dossier de sauvegarde",
  }).getAttribute("aria-busy")).toBe("false"));
}

describe("BackupFolderProbePanel", () => {
  it("explains that choosing a folder could not be saved", async () => {
    const backupFolderProbe: BackupFolderProbe = {
      getRememberedFolder: async () => undefined,
      chooseFolder: async () => {
        throw new Error("folder setting could not be saved");
      },
      probeFolder: async () => ({ status: "success" }),
    };

    render(<BackupFolderProbePanel backupFolderProbe={backupFolderProbe} />);
    await waitForLoadedPanel();
    fireEvent.click(screen.getByRole("button", { name: "Choisir un dossier" }));

    expect(await screen.findByText("Impossible d’enregistrer ce dossier. Réessaie."))
      .toBeDefined();
  });

  it("uses a grammatical message when the test file cannot be read", async () => {
    const backupFolderProbe: BackupFolderProbe = {
      getRememberedFolder: async () => "/cloud/iCloud Drive",
      chooseFolder: async () => undefined,
      probeFolder: async () => ({ status: "failure", reason: "read-failed" }),
    };

    render(<BackupFolderProbePanel backupFolderProbe={backupFolderProbe} />);
    await waitForLoadedPanel();
    fireEvent.click(screen.getByRole("button", {
      name: "Écrire et relire un fichier d’essai",
    }));

    expect(await screen.findByText(
      "Le fichier d’essai a été écrit, mais il n’a pas pu être relu.",
    )).toBeDefined();
  });

  it("clears old feedback before announcing the same result again", async () => {
    const secondProbe = deferred<BackupFolderProbeResult>();
    let probeCount = 0;
    let chooseCount = 0;
    const backupFolderProbe: BackupFolderProbe = {
      getRememberedFolder: async () => "/cloud/iCloud Drive",
      chooseFolder: async () => {
        chooseCount += 1;
        return undefined;
      },
      probeFolder: async () => {
        probeCount += 1;
        return probeCount === 1
          ? { status: "success" }
          : secondProbe.promise;
      },
    };

    render(<BackupFolderProbePanel backupFolderProbe={backupFolderProbe} />);
    await waitForLoadedPanel();
    const probeButton = screen.getByRole("button", {
      name: "Écrire et relire un fichier d’essai",
    });
    const status = screen.getByRole("status");

    fireEvent.click(probeButton);
    expect(await screen.findByText("Fichier écrit et relu")).toBeDefined();

    fireEvent.click(probeButton);
    expect(status.textContent).toBe("");
    expect(probeButton.getAttribute("aria-disabled")).toBe("true");

    fireEvent.click(probeButton);
    fireEvent.click(screen.getByRole("button", { name: "Choisir un dossier" }));
    expect(probeCount).toBe(2);
    expect(chooseCount).toBe(0);

    await act(async () => secondProbe.resolve({ status: "success" }));
    expect(await screen.findByText("Fichier écrit et relu")).toBeDefined();
  });

  it("keeps the focused test button focused while a test is pending", async () => {
    const pendingProbe = deferred<BackupFolderProbeResult>();
    const backupFolderProbe: BackupFolderProbe = {
      getRememberedFolder: async () => "/cloud/iCloud Drive",
      chooseFolder: async () => undefined,
      probeFolder: async () => pendingProbe.promise,
    };

    render(<BackupFolderProbePanel backupFolderProbe={backupFolderProbe} />);
    await waitForLoadedPanel();
    const probeButton = screen.getByRole("button", {
      name: "Écrire et relire un fichier d’essai",
    });
    probeButton.focus();

    fireEvent.click(probeButton);

    expect(document.activeElement).toBe(probeButton);
    expect(probeButton.getAttribute("aria-disabled")).toBe("true");
    expect(probeButton.hasAttribute("disabled")).toBe(false);

    await act(async () => pendingProbe.resolve({ status: "success" }));
    await waitFor(() => expect(probeButton.getAttribute("aria-disabled")).toBe("false"));
  });

  it("ignores a folder-choice action while the test button is pending", async () => {
    const pendingProbe = deferred<BackupFolderProbeResult>();
    let chooseCount = 0;
    const backupFolderProbe: BackupFolderProbe = {
      getRememberedFolder: async () => "/cloud/iCloud Drive",
      chooseFolder: async () => {
        chooseCount += 1;
        return undefined;
      },
      probeFolder: async () => pendingProbe.promise,
    };

    render(<BackupFolderProbePanel backupFolderProbe={backupFolderProbe} />);
    await waitForLoadedPanel();
    fireEvent.click(screen.getByRole("button", {
      name: "Écrire et relire un fichier d’essai",
    }));
    fireEvent.click(screen.getByRole("button", { name: "Choisir un dossier" }));

    expect(chooseCount).toBe(0);

    await act(async () => pendingProbe.resolve({ status: "success" }));
  });
});
