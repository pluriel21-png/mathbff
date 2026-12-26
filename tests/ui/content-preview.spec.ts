import { expect, test, type Page } from "@playwright/test";

const previewUrl = "http://127.0.0.1:5173/preview.html";
const fixedTime = new Date("2026-12-26T09:00:00+01:00");

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: fixedTime });
  await page.addInitScript(() => {
    Math.random = () => 0;
  });
});

test("opens the author preview from its root URL", async ({ page }) => {
  await page.goto("http://127.0.0.1:5173/");

  await expect(page).toHaveURL("http://127.0.0.1:5173/preview.html");
  await expect(page.getByRole("heading", { name: "Aperçu auteur" })).toBeVisible();
});

test("restores the selected exercise and preview level after a browser reload", async ({
  page,
}) => {
  await openPreview(page);
  await page.getByRole("button", { name: "Intermédiaire" }).click();
  await page.reload();

  await expect(
    page.getByRole("button", { name: /thales-missing-length-1/ }),
  ).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("button", { name: "Intermédiaire" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByRole("heading", { name: "Une longueur à retrouver" })).toBeVisible();
});

test("keeps the one-question expert presentation after a browser reload", async ({ page }) => {
  await openPreview(page);
  await page.getByRole("button", { name: "Expert" }).click();
  const questionMode = page.getByRole("button", { name: "Une question à la fois" });
  await questionMode.click();
  await expect(questionMode).toHaveAttribute("aria-pressed", "true");

  await page.reload();

  await expect(page.getByRole("button", { name: "Expert" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(
    page.getByRole("button", { name: "Une question à la fois" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("heading", { name: "Choisir une méthode" })).toBeVisible();
});

async function openPreview(page: Page) {
  await page.goto(previewUrl);
  await expect(page.getByRole("heading", { name: "Aperçu auteur" })).toBeVisible();
  await page.getByRole("button", { name: /thales-missing-length-1/ }).click();
  await expect(page.getByRole("heading", { name: "Une longueur à retrouver" })).toBeVisible();
}

function player(page: Page) {
  return page.locator(".preview-main");
}

function cardBank(page: Page) {
  return page.locator(".card-bank");
}

async function placeByClick(page: Page, slotLabel: string, cardName: RegExp) {
  await page.getByRole("button", { name: `Emplacement : ${slotLabel}` }).click();
  await cardBank(page).getByRole("button", { name: cardName }).click();
}

async function expectNoStudentLevelName(page: Page) {
  for (const name of ["Facile", "Intermédiaire", "Expert"]) {
    await expect(player(page).getByText(name, { exact: true })).toHaveCount(0);
  }
}

async function expectNoRatingUi(page: Page) {
  await expect(
    player(page).getByRole("button", { name: /^(À revoir|Difficile|Bien|Facile)$/ }),
  ).toHaveCount(0);
  await expect(player(page).getByText("Comment ça s’est passé ?", { exact: true })).toHaveCount(0);
  await expect(player(page)).not.toContainText(
    /prochaine révision|date de révision|révision dans/i,
  );
}

test("previews easy, intermediate and both expert presentations without leaking levels", async ({
  page,
}) => {
  await openPreview(page);
  await expect(page.getByRole("button", { name: "Facile" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expectNoStudentLevelName(page);
  await expectNoRatingUi(page);

  await page.getByRole("button", { name: "Intermédiaire" }).click();
  await expect(page.getByRole("button", { name: "Emplacement : Les alignements" })).toContainText(
    "Emplacement vide",
  );
  await expectNoStudentLevelName(page);
  await expectNoRatingUi(page);

  await page.getByRole("button", { name: "Expert" }).click();
  await expect(page.getByRole("button", { name: "Exercice complet" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(player(page).getByRole("heading", { name: "Exercice complet" })).toBeVisible();
  await expect(player(page).getByRole("button", { name: "Voir la solution" })).toBeVisible();
  await expect(player(page).getByRole("heading", { name: "Construis ton raisonnement" })).toHaveCount(
    0,
  );
  await expectNoStudentLevelName(page);
  await expectNoRatingUi(page);

  await player(page).getByRole("button", { name: "Voir la solution" }).click();
  await page.getByRole("button", { name: "Afficher la solution" }).click();
  await expect(player(page).getByRole("heading", { name: "Une solution possible" })).toBeVisible();
  await expect(player(page).locator(".solution-panel li")).toHaveCount(4);
  await expectNoRatingUi(page);

  await page.getByRole("button", { name: "Une question à la fois" }).click();
  await expect(player(page).getByRole("heading", { name: "Choisir une méthode" })).toBeVisible();
  await expect(player(page).getByRole("button", { name: "Voir la solution" })).toBeVisible();
  await expect(player(page).getByRole("heading", { name: "Construis ton raisonnement" })).toHaveCount(
    0,
  );
  await expectNoStudentLevelName(page);
  await expectNoRatingUi(page);

  await player(page).getByRole("button", { name: "Voir la solution" }).click();
  await page.getByRole("button", { name: "Afficher la solution" }).click();
  await expect(player(page).locator(".solution-panel li")).toHaveCount(2);
  await expectNoRatingUi(page);
});

test("locks easy-mode fixed cards and their slots", async ({ page }) => {
  await openPreview(page);

  const fixedSlot = page.getByRole("button", { name: "Emplacement : Les alignements" });
  const fixedCard = cardBank(page).getByRole("button").filter({ hasText: /alignés/ });

  await expect(fixedSlot).toBeDisabled();
  await expect(fixedCard).toBeDisabled();
  await expect(page.getByText("Déjà posée · non retirable")).toBeVisible();
});

test("validates the correct card path and keeps the preview unscored", async ({ page }) => {
  const externalRequests: string[] = [];
  page.on("request", (request) => {
    const { hostname } = new URL(request.url());
    if (!["127.0.0.1", "localhost", "[::1]"].includes(hostname)) {
      externalRequests.push(request.url());
    }
  });
  await openPreview(page);

  await placeByClick(page, "Les droites", /parallèle à/);
  await placeByClick(page, "Le théorème", /Théorème de Thalès/);
  await page.getByRole("button", { name: "Emplacement : Une proportion" }).click();
  await cardBank(page).getByRole("button").filter({ hasText: /AD/ }).first().click();

  const liveFeedback = player(page).locator(".live-feedback");
  await expect(liveFeedback).toHaveAttribute("aria-live", "polite");
  await expect(liveFeedback).toContainText("Carte placée.");
  await player(page).getByRole("button", { name: "Vérifier" }).click();

  await expect(liveFeedback).toContainText(
    "Vérification terminée : tous les emplacements sont corrects.",
  );
  await expect(player(page).getByRole("status").filter({ hasText: "Étape validée" })).toBeVisible();
  await expect(player(page).locator(".katex").first()).toBeVisible();
  await expect(player(page)).toContainText("tu peux écrire");
  await expect(player(page)).not.toContainText(/\b(?:vous|votre|vos)\b/i);
  await expect(player(page)).not.toContainText(/\b(?:tu|toi|as-tu)\b[^.!?]*\bseul(?:e)?\b/i);
  await expectNoStudentLevelName(page);
  await expectNoRatingUi(page);
  expect(externalRequests).toEqual([]);
});

test("keeps KaTeX and card placement usable after the browser goes offline", async ({ page }) => {
  const externalRequests: string[] = [];
  page.on("request", (request) => {
    const { hostname } = new URL(request.url());
    if (!["127.0.0.1", "localhost", "[::1]"].includes(hostname)) {
      externalRequests.push(request.url());
    }
  });
  await openPreview(page);
  await page.context().setOffline(true);

  await expect(player(page).locator(".katex").first()).toBeVisible();
  await placeByClick(page, "Les droites", /parallèle à/);
  await expect(page.getByRole("button", { name: "Emplacement : Les droites" })).toContainText(
    "parallèle à",
  );
  expect(externalRequests).toEqual([]);
});

// Re-enable in M0-CMS task 7
test.fixme("renders the all-kinds geometry fixture locally while offline", async ({ page }) => {
  const externalRequests: string[] = [];
  page.on("request", (request) => {
    const { hostname } = new URL(request.url());
    if (!["127.0.0.1", "localhost", "[::1]"].includes(hostname)) {
      externalRequests.push(request.url());
    }
  });
  await page.goto(previewUrl);
  await expect(page.getByRole("heading", { name: "Aperçu auteur" })).toBeVisible();
  await page.getByRole("button", { name: /thales-figure-all-kinds-draft/ }).click();
  await expect(page.getByRole("heading", { name: "Figure de démonstration" })).toBeVisible();
  await expect(page.getByRole("figure")).toBeVisible();
  expect(externalRequests).toEqual([]);

  await page.context().setOffline(true);
  const graphic = page.getByRole("figure").locator("svg, canvas");
  await expect
    .poll(() => graphic.count())
    .toBeGreaterThan(0);
});

test("shows a wrong-card diagnostic and all three progressive hints", async ({ page }) => {
  await openPreview(page);
  await placeByClick(page, "Les droites", /perpendiculaire/);
  await player(page).getByRole("button", { name: "Vérifier" }).click();

  await expect(player(page)).toContainText(
    "Compare la relation de cette carte à celle qui est donnée entre les droites.",
  );
  const liveFeedback = player(page).locator(".live-feedback");
  await expect(liveFeedback).toHaveAttribute("aria-live", "polite");
  await expect(liveFeedback).toContainText("Vérification terminée");

  const hintFragments = [
    "Cherche la relation donnée entre deux droites.",
    "Quelle relation relie",
    "parallèles.",
  ];
  const parallelSlot = player(page)
    .locator(".slot-card")
    .filter({ has: page.getByRole("heading", { name: "Les droites" }) });
  for (let index = 0; index < hintFragments.length; index += 1) {
    const nextHint = index + 1;
    await parallelSlot
      .getByRole("button", { name: new RegExp(`Voir l’indice ${nextHint}/3`) })
      .click();
    const currentHint = parallelSlot.locator(".hint-text").nth(index);
    await expect(currentHint).toContainText(`Indice ${nextHint} :`);
    await expect(currentHint).toContainText(hintFragments[index]!);
  }
  await expect(parallelSlot.getByRole("button", { name: /Voir l’indice/ })).toHaveCount(0);
});

test("revealing and closing the solution does not alter placed cards", async ({ page }) => {
  await openPreview(page);
  await placeByClick(page, "Les droites", /perpendiculaire/);
  const slot = page.getByRole("button", { name: "Emplacement : Les droites" });
  await expect(slot).toContainText("perpendiculaire");

  await player(page).getByRole("button", { name: "Voir la solution" }).click();
  await page.getByRole("button", { name: "Afficher la solution" }).click();
  await expect(player(page)).toContainText("La solution ne modifie pas tes cartes.");
  await expect(slot).toContainText("perpendiculaire");

  await player(page).getByRole("button", { name: "Fermer la solution" }).click();
  await expect(slot).toContainText("perpendiculaire");
});

test("keeps keyboard focus in the preview after revealing a solution", async ({ page }) => {
  await openPreview(page);
  await player(page).getByRole("button", { name: "Voir la solution" }).click();
  await player(page).getByRole("button", { name: "Afficher la solution" }).click();
  await expect(player(page).getByRole("heading", { name: "Une solution possible" })).toBeVisible();

  const focusRemainsInPreview = await page.evaluate(() => {
    const activeElement = document.activeElement;
    const preview = document.querySelector(".preview-main");
    return (
      activeElement instanceof HTMLElement &&
      activeElement !== document.body &&
      preview?.contains(activeElement) === true
    );
  });
  expect(focusRemainsInPreview).toBe(true);
});

test("marks checked feedback stale after card placement changes the work", async ({ page }) => {
  await openPreview(page);
  await player(page).getByRole("button", { name: "Vérifier" }).click();
  await expect(player(page)).toContainText("Vérification terminée");

  await placeByClick(page, "Les droites", /parallèle à/);
  await expect(
    player(page).getByRole("status").filter({ hasText: "Le résultat précédent n’est plus à jour." }),
  ).toBeVisible();
});

test("keeps a placed card removable after checking and returns focus to its slot", async ({
  page,
}) => {
  await openPreview(page);
  await page.getByRole("button", { name: "Intermédiaire" }).click();
  await placeByClick(page, "Le théorème", /Pythagore/);
  await player(page).getByRole("button", { name: "Vérifier" }).click();

  const removeButton = player(page).getByRole("button", {
    name: "Retirer la carte de Le théorème",
  });
  await expect(removeButton).toBeVisible();
  await removeButton.click();

  const theoremSlot = player(page).getByRole("button", {
    name: "Emplacement : Le théorème",
  });
  await expect(theoremSlot).toContainText("Emplacement vide");
  await expect(theoremSlot).toBeFocused();
  await expect(
    player(page).getByRole("status").filter({
      hasText: "Le résultat précédent n’est plus à jour.",
    }),
  ).toBeVisible();
});

test("places a card using keyboard activation only", async ({ page }) => {
  await page.goto(previewUrl);
  await expect(page.getByRole("heading", { name: "Aperçu auteur" })).toBeVisible();
  const exercise = page.getByRole("button", { name: /thales-missing-length-1/ });
  await exercise.press("Enter");
  await expect(page.getByRole("heading", { name: "Une longueur à retrouver" })).toBeVisible();

  const slot = page.getByRole("button", { name: "Emplacement : Les droites" });
  const parallelCard = cardBank(page).getByRole("button", {
    name: /parallèle à/,
  });

  await slot.press("Enter");
  await parallelCard.press("Enter");
  await expect(slot).toContainText("parallèle à");
});

test("follows the preview controls in document order with keyboard navigation", async ({
  page,
  browserName,
}) => {
  await page.goto(previewUrl);
  await expect(page.getByRole("heading", { name: "Aperçu auteur" })).toBeVisible();

  const tabKey = browserName === "webkit" ? "Alt+Tab" : "Tab";
  const expectedFocus = [
    page.getByRole("button", { name: "Facile" }),
    page.getByRole("button", { name: "Intermédiaire" }),
    page.getByRole("button", { name: "Expert" }),
    page.locator(".exercise-link").first(),
    page.locator(".exercise-link").nth(1),
  ];

  for (const locator of expectedFocus) {
    await page.keyboard.press(tabKey);
    await expect(locator).toBeFocused();
  }
});
