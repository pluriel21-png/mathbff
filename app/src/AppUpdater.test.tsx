import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  InMemoryAppUpdater,
  InMemoryBackupFolderProbe,
} from "@mathbff/domain";
import App from "./App";

afterEach(cleanup);

function renderApp(appUpdater: InMemoryAppUpdater) {
  return render(
    <App
      appUpdater={appUpdater}
      backupFolderProbe={new InMemoryBackupFolderProbe()}
    />,
  );
}

function availableUpdater(installResult?: {
  status: "success";
} | {
  status: "failure";
  reason:
    | "nothing-pending"
    | "download-failed"
    | "signature-verification-failed"
    | "install-failed"
    | "restart-failed";
}) {
  return new InMemoryAppUpdater({
    runningVersion: "0.0.1",
    checkResult: { status: "available", version: "0.0.2" },
    ...(installResult === undefined ? {} : { installResult }),
  });
}

describe("application update screen", () => {
  it("shows the running version and asks before installing one available update", async () => {
    const appUpdater = availableUpdater();
    const checkForUpdate = vi.spyOn(appUpdater, "checkForUpdate");
    const installUpdateAndRestart = vi.spyOn(
      appUpdater,
      "installUpdateAndRestart",
    );

    renderApp(appUpdater);

    expect(await screen.findByText("Version 0.0.1")).toBeDefined();
    const dialog = await screen.findByRole("dialog", {
      name: "Une nouvelle version est prête",
    });
    expect(
      within(dialog).getByText(
        "La version 0.0.2 de l’application est disponible. L’installer maintenant ? L’application redémarrera.",
      ),
    ).toBeDefined();
    expect(within(dialog).queryByText(/Ta progression est conservée/)).toBeNull();
    expect(checkForUpdate).toHaveBeenCalledTimes(1);
    expect(installUpdateAndRestart).not.toHaveBeenCalled();
    expect(await appUpdater.getRunningVersion()).toBe("0.0.1");
    expect(document.activeElement).toBe(
      within(dialog).getByRole("button", { name: "Plus tard" }),
    );
  });

  it("closes with Plus tard or Escape, traps keyboard focus, and restores focus", async () => {
    const appUpdater = availableUpdater();
    const app = renderApp(appUpdater);

    const dialog = await screen.findByRole("dialog");
    const laterButton = within(dialog).getByRole("button", { name: "Plus tard" });
    const installButton = within(dialog).getByRole("button", {
      name: "Installer et redémarrer",
    });

    fireEvent.keyDown(laterButton, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(installButton);
    fireEvent.keyDown(installButton, { key: "Tab" });
    expect(document.activeElement).toBe(laterButton);
    fireEvent.keyDown(laterButton, { key: "Escape" });

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(
      screen.getByRole("heading", { name: "Atelier de contenus" }),
    );

    app.unmount();
    renderApp(appUpdater);
    const nextLaunchDialog = await screen.findByRole("dialog");
    const laterButtonOnNextLaunch = within(nextLaunchDialog).getByRole("button", {
      name: "Plus tard",
    });
    expect(document.activeElement).toBe(laterButtonOnNextLaunch);
    fireEvent.click(laterButtonOnNextLaunch);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(
      screen.getByRole("heading", { name: "Atelier de contenus" }),
    );
  });

  it.each([
    {
      reason: "unreachable",
      message: "Vérification des mises à jour reportée.",
    },
    {
      reason: "invalid-update",
      message: "Vérification des mises à jour indisponible pour le moment.",
    },
  ] as const)("reports a $reason check failure discreetly", async ({
    reason,
    message,
  }) => {
    const appUpdater = new InMemoryAppUpdater({
      runningVersion: "0.0.1",
      checkResult: { status: "failure", reason },
    });

    renderApp(appUpdater);

    expect(await screen.findByText(message)).toBeDefined();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("Version 0.0.1")).toBeDefined();
  });

  it("prevents repeated install requests and keeps focus while installation is pending", async () => {
    const appUpdater = availableUpdater();
    let resolveInstall!: (result: { status: "success" }) => void;
    const installRequest = new Promise<{ status: "success" }>((resolve) => {
      resolveInstall = resolve;
    });
    const installUpdateAndRestart = vi
      .spyOn(appUpdater, "installUpdateAndRestart")
      .mockReturnValue(installRequest);
    renderApp(appUpdater);

    const dialog = await screen.findByRole("dialog");
    const installButton = within(dialog).getByRole("button", {
      name: "Installer et redémarrer",
    });
    installButton.focus();
    fireEvent.click(installButton);
    fireEvent.click(installButton);

    expect(installUpdateAndRestart).toHaveBeenCalledTimes(1);
    expect(installButton.getAttribute("aria-disabled")).toBe("true");
    expect(document.activeElement).toBe(installButton);
    expect(within(dialog).getByRole("status").textContent).toBe("");

    resolveInstall({ status: "success" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it.each(["click", "Escape"] as const)(
    "ignores %s while installing and allows closing and retry after failure",
    async (dismissal) => {
      const appUpdater = availableUpdater();
      const installFailure = { status: "failure", reason: "download-failed" } as const;
      let resolveFirstInstall!: (result: typeof installFailure) => void;
      const firstInstall = new Promise<typeof installFailure>((resolve) => {
        resolveFirstInstall = resolve;
      });
      const installUpdateAndRestart = vi
        .spyOn(appUpdater, "installUpdateAndRestart")
        .mockReturnValueOnce(firstInstall)
        .mockResolvedValue(installFailure);
      renderApp(appUpdater);

      const dialog = await screen.findByRole("dialog");
      const laterButton = within(dialog).getByRole("button", { name: "Plus tard" });
      const installButton = within(dialog).getByRole("button", {
        name: "Installer et redémarrer",
      });
      fireEvent.click(installButton);
      expect(installButton.getAttribute("aria-disabled")).toBe("true");

      if (dismissal === "click") {
        fireEvent.click(laterButton);
      } else {
        fireEvent.keyDown(laterButton, { key: "Escape" });
      }

      expect(screen.getByRole("dialog")).toBe(dialog);
      expect(installUpdateAndRestart).toHaveBeenCalledTimes(1);

      await act(async () => resolveFirstInstall(installFailure));
      expect(await within(dialog).findByText(/Impossible de télécharger la mise à jour/))
        .toBeDefined();
      expect(laterButton.getAttribute("aria-disabled")).toBe("false");

      fireEvent.click(installButton);
      await waitFor(() => expect(installUpdateAndRestart).toHaveBeenCalledTimes(2));
      await waitFor(() => expect(installButton.getAttribute("aria-disabled")).toBe("false"));

      if (dismissal === "click") {
        fireEvent.click(laterButton);
      } else {
        fireEvent.keyDown(laterButton, { key: "Escape" });
      }

      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    },
  );

  it.each([
    {
      reason: "nothing-pending",
      message: "L’offre de mise à jour n’est plus disponible.",
    },
    {
      reason: "download-failed",
      message: "Impossible de télécharger la mise à jour.",
    },
    {
      reason: "signature-verification-failed",
      message: "La signature de la mise à jour n’a pas pu être vérifiée.",
    },
    {
      reason: "install-failed",
      message: "La mise à jour n’a pas pu être installée.",
    },
    {
      reason: "restart-failed",
      message: "Le redémarrage n’a pas pu être confirmé.",
    },
  ] as const)("explains a $reason install failure and leaves the dialog usable", async ({
    reason,
    message,
  }) => {
    const appUpdater = availableUpdater({ status: "failure", reason });
    renderApp(appUpdater);

    const dialog = await screen.findByRole("dialog");
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Installer et redémarrer" }),
    );

    expect(await within(dialog).findByText(new RegExp(message))).toBeDefined();
    expect(within(dialog).getByRole("status").getAttribute("aria-live")).toBe(
      "polite",
    );
    expect(within(dialog).getByRole("button", { name: "Plus tard" })).toBeDefined();
    expect(
      within(dialog).getByRole("button", { name: "Installer et redémarrer" })
        .getAttribute("aria-disabled"),
    ).toBe("false");
    expect(await appUpdater.getRunningVersion()).toBe("0.0.1");
  });
});
