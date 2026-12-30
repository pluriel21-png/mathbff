import { expect, test } from "@playwright/test";

const fixtureUrl = "/test-fixtures/app-updater.html";
const dialogName = "Une nouvelle version est prête";

type AppUpdaterFixtureState = {
  getCheckCount: () => number;
  getInstallCount: () => number;
  getRunningVersion: () => Promise<string>;
  finishPendingInstall: () => void;
};

async function openAvailableUpdate(
  page: import("@playwright/test").Page,
) {
  await page.clock.install({ time: new Date("2026-12-30T12:00:00.000Z") });
  await page.goto(fixtureUrl);

  const dialog = page.getByRole("dialog", { name: dialogName });
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Plus tard" }),
  ).toBeFocused();
  return dialog;
}

async function getFixtureState(page: import("@playwright/test").Page) {
  return page.evaluate(async () => {
    const fixture = (
      window as Window & { __appUpdaterFixture?: AppUpdaterFixtureState }
    ).__appUpdaterFixture;
    if (!fixture) {
      throw new Error("The app-updater fixture state is missing");
    }

    return {
      checkCount: fixture.getCheckCount(),
      installCount: fixture.getInstallCount(),
      runningVersion: await fixture.getRunningVersion(),
    };
  });
}

test("the plain browser app handles its in-memory updater port", async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.clock.install({ time: new Date("2026-12-30T12:00:00.000Z") });
  await page.goto("/");

  await expect(page.getByRole("main")).toBeVisible();
  await expect.poll(() => pageErrors).toEqual([]);
});

test("shows the available version and waits for explicit installation", async ({
  page,
}) => {
  const dialog = await openAvailableUpdate(page);

  await expect(dialog).toContainText("0.0.2");
  await expect(dialog.getByRole("button", { name: "Plus tard" })).toBeFocused();
  const runningVersion = page.getByText("Version 0.0.1", { exact: true });
  await expect(runningVersion).toBeVisible();
  await expect
    .poll(() =>
      runningVersion.evaluate(
        (element) =>
          element.closest('[aria-hidden="true"]') === null &&
          element.textContent?.trim() === "Version 0.0.1",
      ),
    )
    .toBe(true);
  await expect
    .poll(() => getFixtureState(page))
    .toEqual({
      checkCount: 1,
      installCount: 0,
      runningVersion: "0.0.1",
    });
});

test("keeps keyboard focus inside the offer dialog", async ({ page }) => {
  const dialog = await openAvailableUpdate(page);
  const laterButton = dialog.getByRole("button", { name: "Plus tard" });
  const installButton = dialog.getByRole("button", {
    name: "Installer et redémarrer",
  });

  await expect(laterButton).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(installButton).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(laterButton).toBeFocused();
});

test("Escape dismisses the offer without installing", async ({ page }) => {
  const dialog = await openAvailableUpdate(page);

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect
    .poll(() => getFixtureState(page))
    .toMatchObject({ installCount: 0, runningVersion: "0.0.1" });
});

test("Plus tard dismisses the offer without installing", async ({ page }) => {
  const dialog = await openAvailableUpdate(page);

  await dialog.getByRole("button", { name: "Plus tard" }).click();
  await expect(dialog).toBeHidden();
  await expect
    .poll(() => getFixtureState(page))
    .toMatchObject({ installCount: 0, runningVersion: "0.0.1" });
});

test("ignores Escape and Plus tard while installation is pending", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-12-30T12:00:00.000Z") });
  await page.goto(`${fixtureUrl}?scenario=install-pending`);

  const dialog = page.getByRole("dialog", { name: dialogName });
  await expect(dialog).toBeVisible();
  const laterButton = dialog.getByRole("button", { name: "Plus tard" });
  await expect(laterButton).toBeFocused();
  const installButton = dialog.getByRole("button", {
    name: "Installer et redémarrer",
  });
  await installButton.click();

  await expect(installButton).toHaveAttribute("aria-disabled", "true");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  await laterButton.focus();
  await page.keyboard.press("Enter");
  await expect(dialog).toBeVisible();
  await expect
    .poll(() => getFixtureState(page))
    .toMatchObject({ installCount: 1, runningVersion: "0.0.1" });

  await page.evaluate(() => {
    const fixture = (
      window as Window & { __appUpdaterFixture?: AppUpdaterFixtureState }
    ).__appUpdaterFixture;
    fixture?.finishPendingInstall();
  });
  await expect(dialog.getByRole("status")).toContainText(
    "La mise à jour n’a pas pu être installée.",
  );
  await expect(dialog).toBeVisible();
});

test("retries installation after a failure without checking for a new offer", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-12-30T12:00:00.000Z") });
  await page.goto(`${fixtureUrl}?scenario=install-fail-once`);

  const dialog = page.getByRole("dialog", { name: dialogName });
  await expect(dialog).toBeVisible();
  const installButton = dialog.getByRole("button", {
    name: "Installer et redémarrer",
  });
  await installButton.click();

  await expect(dialog.getByRole("status")).toContainText(
    "La mise à jour n’a pas pu être installée.",
  );
  await expect(dialog).toBeVisible();
  await installButton.click();

  await expect(dialog).toBeHidden();
  await expect
    .poll(() => getFixtureState(page))
    .toMatchObject({
      checkCount: 1,
      installCount: 2,
      runningVersion: "0.0.2",
    });
});

test("a double-click starts only one installation", async ({ page }) => {
  const dialog = await openAvailableUpdate(page);

  await dialog
    .getByRole("button", { name: "Installer et redémarrer" })
    .dblclick();
  await expect
    .poll(() => getFixtureState(page))
    .toMatchObject({ installCount: 1, runningVersion: "0.0.2" });
});

test("reports a check failure discreetly instead of opening a modal", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-12-30T12:00:00.000Z") });
  await page.goto(`${fixtureUrl}?scenario=check-failure`);

  await expect(page.getByRole("dialog")).toHaveCount(0);
  const status = page
    .getByRole("status")
    .filter({ hasText: /Vérification des mises à jour/ });
  await expect(status).toBeVisible();
  await expect(status).toHaveText(/.+/);
  await expect
    .poll(() => getFixtureState(page))
    .toMatchObject({ checkCount: 1, installCount: 0, runningVersion: "0.0.1" });
});

for (const reason of [
  "download-failed",
  "signature-verification-failed",
  "install-failed",
  "restart-failed",
] as const) {
  test(`announces the ${reason} result in the offer dialog`, async ({ page }) => {
    await page.clock.install({ time: new Date("2026-12-30T12:00:00.000Z") });
    await page.goto(`${fixtureUrl}?install-failure=${reason}`);
    const failureDialog = page.getByRole("dialog", { name: dialogName });
    await expect(failureDialog).toBeVisible();
    await failureDialog
      .getByRole("button", { name: "Installer et redémarrer" })
      .click();

    const status = failureDialog.getByRole("status");
    await expect(status).toBeVisible();
    await expect(status).toHaveText(/.+/);
    await expect(failureDialog).toBeVisible();
  });
}
