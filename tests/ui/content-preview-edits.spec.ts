import { spawnSync } from "node:child_process";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import react from "@vitejs/plugin-react";
import { expect, test, type Page } from "@playwright/test";
import { contentPreviewPlugin } from "@mathbff/content/vite-plugin";
import { createServer } from "vite";

const repositoryRoot = process.cwd();
const fixtureDirectory = path.join(repositoryRoot, "packages/content/fixtures/thales");
const draftRelativePath =
  "exercises/3e-maths/thales-figure-all-kinds-draft.json";
const fixedTime = new Date("2026-12-26T09:00:00+01:00");

type DraftExercise = {
  statement: { title: string };
  stages: { skillId: string; title: string; slots: { label: string }[] }[];
};

async function openPreview(page: Page, port: number) {
  await page.goto(`http://127.0.0.1:${port}/preview.html`);
  await expect(page.getByRole("heading", { name: "Aperçu auteur" })).toBeVisible();
}

async function saveUntilPreviewShows(
  page: Page,
  draftPath: string,
  source: string,
  check: (timeout: number) => Promise<void>,
) {
  const deadline = Date.now() + 30_000;
  let lastCheckError: unknown;

  while (Date.now() < deadline) {
    const remaining = deadline - Date.now();
    const reload = page
      .waitForEvent("load", { timeout: Math.min(5_000, remaining) })
      .then(() => true)
      .catch((error: unknown) => {
        if (error instanceof Error && error.name === "TimeoutError") return false;
        throw error;
      });

    await writeFile(draftPath, source);
    const reloaded = await reload;
    const checkTimeout = Math.min(5_000, deadline - Date.now());
    if (checkTimeout <= 0) break;

    try {
      await check(checkTimeout);
      return;
    } catch (error) {
      lastCheckError = error;
      if (reloaded) throw error;
    }
  }

  throw new Error("Preview did not show the saved content within 30 seconds.", {
    cause: lastCheckError,
  });
}

function validateDirectory(directory: string) {
  return spawnSync(
    process.execPath,
    [path.join(repositoryRoot, "packages/content/scripts/content-validate.mjs"), directory],
    { cwd: repositoryRoot, encoding: "utf8" },
  );
}

test("refreshes validated rich-text edits and reports invalid edits in its own preview server", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.clock.install({ time: fixedTime });

  const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), "mathbff-preview-ui-"));
  const contentDirectory = path.join(temporaryRoot, "content");
  await cp(fixtureDirectory, contentDirectory, { recursive: true });
  let server: Awaited<ReturnType<typeof createServer>> | undefined;

  try {
    server = await createServer({
      configFile: false,
      root: path.join(repositoryRoot, "app"),
      cacheDir: path.join(temporaryRoot, "vite-cache"),
      logLevel: "silent",
      plugins: [react(), contentPreviewPlugin({ directory: contentDirectory })],
      server: { host: "127.0.0.1", port: 0, strictPort: false },
    });
    await server.listen();
    const address = server.httpServer?.address();
    if (!address || typeof address === "string") {
      throw new Error("Preview Vite server did not open a TCP listener.");
    }
    const port = address.port;
    await openPreview(page, port);

    const draftPath = path.join(contentDirectory, draftRelativePath);
    const draft = JSON.parse(await readFile(draftPath, "utf8")) as DraftExercise;
    draft.statement.title = "**Une figure $x^2$** *et $y$* pour \\$5";
    draft.stages[0]!.title = "**Observer $x^2$**";
    draft.stages[0]!.slots[0]!.label = "*Observation $x$*";
    const validSource = `${JSON.stringify(draft, null, 2)}\n`;
    const sidebarTitle = page
      .getByRole("button", { name: /thales-figure-all-kinds-draft/ })
      .locator(".exercise-name");
    await saveUntilPreviewShows(page, draftPath, validSource, (timeout) =>
      expect(sidebarTitle).toContainText("$5", { timeout }),
    );

    const validResult = validateDirectory(contentDirectory);
    expect(validResult.error).toBeUndefined();
    expect(validResult.status, `${validResult.stdout}\n${validResult.stderr}`).toBe(0);

    await expect(sidebarTitle.locator("strong .katex")).toBeVisible();
    await expect(sidebarTitle.locator("em .katex")).toBeVisible();
    await expect(sidebarTitle).toContainText("$5");

    const stageTitle = page.locator(".work-heading h2");
    await expect(stageTitle.locator("strong .katex")).toBeVisible();
    const slotLabel = page.locator(".slot-card h4");
    await expect(slotLabel.locator("em .katex")).toBeVisible();
    const slotTarget = page.locator(".slot-target");
    await expect(slotTarget).toHaveAccessibleName(/Emplacement : Observation/);
    await expect(slotTarget).toHaveAccessibleDescription(/Observer/);

    draft.stages[0]!.skillId = "skill-does-not-exist";
    const invalidSource = `${JSON.stringify(draft, null, 2)}\n`;
    const validationHeading = page.getByRole("heading", {
      name: "Le contenu doit être corrigé",
    });
    await saveUntilPreviewShows(page, draftPath, invalidSource, (timeout) =>
      expect(validationHeading).toBeVisible({ timeout }),
    );

    const invalidResult = validateDirectory(contentDirectory);
    expect(invalidResult.error).toBeUndefined();
    expect(invalidResult.status).not.toBe(0);
    expect(`${invalidResult.stdout}\n${invalidResult.stderr}`).toContain("skill-does-not-exist");

    await expect(validationHeading).toBeVisible();
    await expect(page.getByText("Fichier", { exact: true })).toBeVisible();
    await expect(page.getByText("Élément", { exact: true })).toBeVisible();
    await expect(page.getByText("Champ", { exact: true })).toBeVisible();
    await expect(page.getByText("Correction", { exact: true })).toBeVisible();
    await expect(page.locator(".validation-list")).toContainText("skill-does-not-exist");
  } finally {
    await server?.close();
    await rm(temporaryRoot, { recursive: true, force: true });
  }
});
