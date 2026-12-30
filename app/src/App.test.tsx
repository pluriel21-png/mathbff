import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import {
  InMemoryAppUpdater,
  InMemoryBackupFolderProbe,
  type BackupFolderProbe,
  type InMemoryBackupFolderProbeOptions,
} from "@mathbff/domain";
import App from "./App";

let boardSizeStyle: HTMLStyleElement;

beforeAll(() => {
  boardSizeStyle = document.createElement("style");
  boardSizeStyle.textContent = ".figure-board { width: 600px; height: 320px; }";
  document.head.append(boardSizeStyle);
});

afterAll(() => boardSizeStyle.remove());
afterEach(() => cleanup());

async function waitForActionEnabled(button: HTMLElement) {
  await waitFor(() => expect(button.getAttribute("aria-disabled")).toBe("false"));
}

function renderApp(backupFolderProbe: BackupFolderProbe) {
  return render(
    <App
      appUpdater={new InMemoryAppUpdater()}
      backupFolderProbe={backupFolderProbe}
    />,
  );
}

describe("distribution spike screen", () => {
  it("keeps the existing French shell and renders a KaTeX equation and JSXGraph figure", async () => {
    renderApp(new InMemoryBackupFolderProbe());

    expect(screen.getByRole("main")).toBeDefined();
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Atelier de contenus",
      }),
    ).toBeDefined();
    expect(screen.getByText("Préparation des outils locaux de MathBFF.")).toBeDefined();
    expect(document.querySelectorAll("main p")).toHaveLength(1);
    expect(screen.getByRole("heading", { name: "Théorème de Thalès" })).toBeDefined();
    expect(screen.getByRole("figure", {
      name: "Triangle ABC ; D sur [AB], E sur [AC], (DE) est parallèle à (BC).",
    })).toBeDefined();

    await waitFor(() => {
      expect(document.querySelector(".katex")).not.toBeNull();
      expect(document.querySelector(".figure-board svg")).not.toBeNull();
      expect(document.querySelector(".katex-mathml annotation")?.textContent)
        .toBe("\\frac{AD}{AB} = \\frac{AE}{AC}");
    });
  });

  it("shows the remembered backup folder and the folder-test actions", async () => {
    const backupFolderProbe = new InMemoryBackupFolderProbe({
      rememberedFolder: "/cloud/iCloud Drive",
    });

    renderApp(backupFolderProbe);

    expect(
      screen.getByRole("region", { name: "Tester le dossier de sauvegarde" }),
    ).toBeDefined();
    expect(await screen.findByText("/cloud/iCloud Drive")).toBeDefined();
    expect(screen.getByRole("button", { name: "Choisir un dossier" })).toBeDefined();
    expect(
      screen.getByRole("button", { name: "Écrire et relire un fichier d’essai" }),
    ).toBeDefined();
  });

  it("marks actions unavailable until the remembered folder has loaded", () => {
    const backupFolderProbe = new InMemoryBackupFolderProbe({
      rememberedFolder: "/cloud/iCloud Drive",
    });

    renderApp(backupFolderProbe);
    const region = screen.getByRole("region", {
      name: "Tester le dossier de sauvegarde",
    });

    expect(
      within(region).getByRole("button", {
        name: "Écrire et relire un fichier d’essai",
      }).getAttribute("aria-disabled"),
    ).toBe("true");
  });

  it("updates the remembered folder when one is chosen and restores it on remount", async () => {
    const backupFolderProbe = new InMemoryBackupFolderProbe({
      folderToChoose: "/cloud/OneDrive",
    });
    const app = renderApp(backupFolderProbe);
    const region = screen.getByRole("region", {
      name: "Tester le dossier de sauvegarde",
    });

    const chooseButton = within(region).getByRole("button", {
      name: "Choisir un dossier",
    });
    await waitForActionEnabled(chooseButton);
    fireEvent.click(chooseButton);
    expect(await within(region).findByText("/cloud/OneDrive")).toBeDefined();

    app.unmount();
    renderApp(backupFolderProbe);

    expect(
      await within(
        screen.getByRole("region", { name: "Tester le dossier de sauvegarde" }),
      ).findByText("/cloud/OneDrive"),
    ).toBeDefined();
  });

  it("announces a successful file write and read", async () => {
    const backupFolderProbe = new InMemoryBackupFolderProbe({
      rememberedFolder: "/cloud/iCloud Drive",
    });
    renderApp(backupFolderProbe);
    const region = screen.getByRole("region", {
      name: "Tester le dossier de sauvegarde",
    });

    const testButton = within(region).getByRole("button", {
      name: "Écrire et relire un fichier d’essai",
    });
    await waitForActionEnabled(testButton);
    fireEvent.click(testButton);

    expect(await within(region).findByText("Fichier écrit et relu")).toBeDefined();
    expect(within(region).getByRole("status").getAttribute("aria-live")).toBe(
      "polite",
    );
  });

  it.each([
    {
      reason: "no-folder-chosen",
      options: {},
      message: "Choisis un dossier avant de lancer le test.",
    },
    {
      reason: "folder-unavailable",
      options: {
        rememberedFolder: "/cloud/iCloud Drive",
        unavailableFolders: ["/cloud/iCloud Drive"],
      },
      message: "Le dossier mémorisé est introuvable ou inaccessible.",
    },
    {
      reason: "write-failed",
      options: {
        rememberedFolder: "/cloud/iCloud Drive",
        writeFailureFolders: ["/cloud/iCloud Drive"],
      },
      message: "Impossible d’écrire le fichier d’essai dans ce dossier.",
    },
    {
      reason: "read-failed",
      options: {
        rememberedFolder: "/cloud/iCloud Drive",
        readFailureFolders: ["/cloud/iCloud Drive"],
      },
      message: "Le fichier d’essai a été écrit, mais il n’a pas pu être relu.",
    },
    {
      reason: "read-mismatch",
      options: {
        rememberedFolder: "/cloud/iCloud Drive",
        mismatchedReadFolders: ["/cloud/iCloud Drive"],
      },
      message: "Le contenu relu ne correspond pas au fichier écrit.",
    },
  ] satisfies readonly {
    reason: string;
    options: InMemoryBackupFolderProbeOptions;
    message: string;
  }[])("explains the $reason probe failure in French", async ({ options, message }) => {
    const backupFolderProbe = new InMemoryBackupFolderProbe(options);
    renderApp(backupFolderProbe);
    const region = screen.getByRole("region", {
      name: "Tester le dossier de sauvegarde",
    });

    const testButton = within(region).getByRole("button", {
      name: "Écrire et relire un fichier d’essai",
    });
    await waitForActionEnabled(testButton);
    fireEvent.click(testButton);

    expect(await within(region).findByText(message)).toBeDefined();
  });

  it("keeps the previous neutral result after folder selection is cancelled", async () => {
    let resolveFolderChoice!: (folder: string | undefined) => void;
    const folderChoice = new Promise<string | undefined>((resolve) => {
      resolveFolderChoice = resolve;
    });
    const backupFolderProbe: BackupFolderProbe = {
      getRememberedFolder: async () => "/cloud/iCloud Drive",
      chooseFolder: () => folderChoice,
      probeFolder: async () => ({ status: "success" }),
    };
    renderApp(backupFolderProbe);
    const region = screen.getByRole("region", {
      name: "Tester le dossier de sauvegarde",
    });

    const chooseButton = within(region).getByRole("button", {
      name: "Choisir un dossier",
    });
    await waitForActionEnabled(chooseButton);
    fireEvent.click(chooseButton);

    expect(region.getAttribute("aria-busy")).toBe("true");
    await act(async () => resolveFolderChoice(undefined));
    await waitFor(() => expect(region.getAttribute("aria-busy")).toBe("false"));

    expect(await within(region).findByText("/cloud/iCloud Drive")).toBeDefined();
    expect(within(region).getByRole("status").textContent).toBe("");
  });
});
