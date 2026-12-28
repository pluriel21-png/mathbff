import { expect, test } from "@playwright/test";

const fixtureUrl = "/test-fixtures/backup-folder-probe.html";
const regionName = "Tester le dossier de sauvegarde";
const chooseName = "Choisir un dossier";
const probeName = "Écrire et relire un fichier d’essai";

test("chooses a folder and reports a successful round trip using only the keyboard", async ({
  page,
}) => {
  await page.goto(`${fixtureUrl}?fixture=choose-success`);

  const region = page.getByRole("region", { name: regionName });
  const chooseButton = region.getByRole("button", { name: chooseName });
  const probeButton = region.getByRole("button", { name: probeName });
  const status = region.getByRole("status");

  await expect(region).toHaveAttribute("aria-busy", "false");
  await chooseButton.focus();
  await expect(chooseButton).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(region.getByText("/cloud/OneDrive")).toBeVisible();

  await probeButton.focus();
  await expect(probeButton).toBeFocused();
  await page.keyboard.press("Space");
  await expect(status).toHaveText("Fichier écrit et relu");
  await expect(status).toHaveAttribute("aria-live", "polite");
});

test("explains when no folder has been chosen", async ({ page }) => {
  await page.goto(`${fixtureUrl}?fixture=fresh`);

  const region = page.getByRole("region", { name: regionName });
  await expect(region).toHaveAttribute("aria-busy", "false");
  await region.getByRole("button", { name: probeName }).click();
  await expect(region.getByRole("status")).toHaveText(
    "Choisis un dossier avant de lancer le test.",
  );
});

const probeFailures = [
  {
    fixture: "folder-unavailable",
    message: "Le dossier mémorisé est introuvable ou inaccessible.",
  },
  {
    fixture: "write-failed",
    message: "Impossible d’écrire le fichier d’essai dans ce dossier.",
  },
  {
    fixture: "read-failed",
    message: "Le fichier d’essai a été écrit, mais il n’a pas pu être relu.",
  },
  {
    fixture: "read-mismatch",
    message: "Le contenu relu ne correspond pas au fichier écrit.",
  },
] as const;

for (const { fixture, message } of probeFailures) {
  test(`explains the ${fixture} result`, async ({ page }) => {
    await page.goto(`${fixtureUrl}?fixture=${fixture}`);

    const region = page.getByRole("region", { name: regionName });
    await expect(region).toHaveAttribute("aria-busy", "false");
    await region.getByRole("button", { name: probeName }).click();
    await expect(region.getByRole("status")).toHaveText(message);
  });
}

test("reports a failure to load the remembered folder", async ({ page }) => {
  await page.goto(`${fixtureUrl}?fixture=get-error`);

  const region = page.getByRole("region", { name: regionName });
  await expect(region).toHaveAttribute("aria-busy", "false");
  await expect(region.getByRole("status")).toHaveText(
    "Impossible de retrouver le dossier mémorisé. Réessaie.",
  );
});

test("reports a failure to open the folder chooser", async ({ page }) => {
  await page.goto(`${fixtureUrl}?fixture=choose-error`);

  const region = page.getByRole("region", { name: regionName });
  await expect(region).toHaveAttribute("aria-busy", "false");
  await region.getByRole("button", { name: chooseName }).click();
  await expect(region.getByRole("status")).toHaveText(
    "Impossible d’enregistrer ce dossier. Réessaie.",
  );
});

test("reports an unexpected probe command failure", async ({ page }) => {
  await page.goto(`${fixtureUrl}?fixture=probe-error`);

  const region = page.getByRole("region", { name: regionName });
  await expect(region).toHaveAttribute("aria-busy", "false");
  await region.getByRole("button", { name: probeName }).click();
  await expect(region.getByRole("status")).toHaveText(
    "Le test du dossier n’a pas pu aboutir. Réessaie.",
  );
});
