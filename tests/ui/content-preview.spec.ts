import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { createServer, type Plugin } from "vite";

const previewUrl = "http://127.0.0.1:5173/preview.html";
const fixedTime = new Date("2026-12-26T09:00:00+01:00");
const repositoryRoot = process.cwd();
const fixtureDirectory = path.join(repositoryRoot, "packages/content/fixtures/thales");
const draftRelativePath = "exercises/3e-maths/thales-figure-all-kinds-draft.json";
const previewHtmlPath = path.join(repositoryRoot, "app/vite.preview.config.ts");

type FigureFixtureElement = {
  id: string;
  kind: string;
  label?: string;
  text?: string;
  draggable?: boolean;
  at?: [number, number];
  points?: string[];
  expr?: string;
};

type FigureFixture = {
  statement: { text: string };
  figure: {
    boundingBox: [number, number, number, number];
    keepAspectRatio: boolean;
    alt: string;
    caption?: string;
    elements: FigureFixtureElement[];
  };
};

type TemporaryPreviewServer = {
  port: number;
  close: () => Promise<void>;
};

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

test("serves nonce CSP headers on alternate preview HTML paths", async ({ page }) => {
  const preview = await createTemporaryPreviewServer();

  try {
    for (const requestPath of [
      "/",
      "/preview",
      "//preview.html",
      "/preview.html?x",
      "/%70review.html",
      "/index.html",
    ]) {
      const response = await page.goto(
        `http://127.0.0.1:${preview.port}${requestPath}`,
      );
      const policy = response?.headers()["content-security-policy"] ?? "";
      const html = (await response?.body())?.toString("utf8") ?? "";

      expect(response?.status(), requestPath).toBe(200);
      expect(response?.headers()["content-type"], requestPath).toContain("text/html");
      expect(policy, requestPath).toMatch(/(?:^|;\s*)default-src 'none'(?:;|$)/);
      const nonce = policy.match(/script-src [^;]*'nonce-([^']+)'/)?.[1];
      expect(nonce, requestPath).toBeTruthy();
      expect(policy, requestPath).toContain(`style-src 'self' 'nonce-${nonce}'`);
      expect(html, requestPath).not.toContain("__MATHBFF_CSP_NONCE__");
      expect(html, requestPath).toContain(`nonce="${nonce}"`);
    }
  } finally {
    await preview.close();
  }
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

async function createTemporaryPreviewServer(
  editFixture: (fixture: FigureFixture) => void = () => undefined,
  additionalPlugins: Plugin[] = [],
): Promise<TemporaryPreviewServer> {
  const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), "mathbff-figure-ui-"));
  const contentDirectory = path.join(temporaryRoot, "content");
  let server: Awaited<ReturnType<typeof createServer>> | undefined;

  try {
    await cp(fixtureDirectory, contentDirectory, { recursive: true });
    const fixturePath = path.join(contentDirectory, draftRelativePath);
    const fixture = JSON.parse(await readFile(fixturePath, "utf8")) as FigureFixture;
    editFixture(fixture);
    await writeFile(fixturePath, `${JSON.stringify(fixture, null, 2)}\n`);

    const previousContentDirectory = process.env.MATHBFF_CONTENT_DIR;
    process.env.MATHBFF_CONTENT_DIR = contentDirectory;
    try {
      server = await createServer({
        configFile: previewHtmlPath,
        root: path.join(repositoryRoot, "app"),
        cacheDir: path.join(temporaryRoot, "vite-cache"),
        logLevel: "silent",
        plugins: additionalPlugins,
        server: { host: "127.0.0.1", port: 0, strictPort: false },
      });
    } finally {
      if (previousContentDirectory === undefined) {
        delete process.env.MATHBFF_CONTENT_DIR;
      } else {
        process.env.MATHBFF_CONTENT_DIR = previousContentDirectory;
      }
    }

    await server.listen();
    const address = server.httpServer?.address();
    if (!address || typeof address === "string") {
      throw new Error("Temporary preview Vite server did not open a TCP listener.");
    }

    return {
      port: address.port,
      close: async () => {
        await server?.close();
        await rm(temporaryRoot, { recursive: true, force: true });
      },
    };
  } catch (error) {
    await server?.close();
    await rm(temporaryRoot, { recursive: true, force: true });
    throw error;
  }
}

function readFigureRenderSignature(svg: Locator) {
  return svg.evaluate((node) => ({
    text: [...node.querySelectorAll("text")].map((element) => element.textContent?.trim() ?? ""),
    paths: node.querySelectorAll("path").length,
    lines: node.querySelectorAll("line").length,
    ellipses: node.querySelectorAll("ellipse").length,
    polygons: node.querySelectorAll("polygon").length,
    renderedElements: [
      ...node.querySelectorAll("path, line, ellipse, polygon, rect, text"),
    ].map((element) => ({
      tag: element.tagName,
      attributes: [
        "d",
        "x1",
        "y1",
        "x2",
        "y2",
        "cx",
        "cy",
        "rx",
        "ry",
        "points",
        "x",
        "y",
        "width",
        "height",
        "fill",
        "stroke",
        "stroke-width",
      ].map((name) => element.getAttribute(name)),
      text: element.textContent?.trim() ?? "",
    })),
  }));
}

function trackExternalRequests(page: Page): string[] {
  const externalRequests: string[] = [];
  page.on("request", (request) => {
    const { hostname } = new URL(request.url());
    if (!["127.0.0.1", "localhost", "[::1]"].includes(hostname)) {
      externalRequests.push(request.url());
    }
  });
  return externalRequests;
}

async function installCspViolationRecorder(page: Page) {
  await page.addInitScript(() => {
    const violations: string[] = [];
    Object.defineProperty(window, "__cspViolations", { value: violations });
    window.addEventListener("securitypolicyviolation", (event) => {
      violations.push(`${event.violatedDirective}: ${event.blockedURI}`);
    });
  });
}

async function expectStrictPreviewPolicy(
  page: Page,
  response: Awaited<ReturnType<Page["goto"]>>,
) {
  const policy = response?.headers()["content-security-policy"] ?? "";
  expect(policy).toMatch(/(?:^|;\s*)default-src 'none'(?:;|$)/);
  const scriptSource = policy.match(/(?:^|;\s*)script-src ([^;]+)/)?.[1] ?? "";
  const styleSource = policy.match(/(?:^|;\s*)style-src ([^;]+)/)?.[1] ?? "";
  expect(scriptSource).toMatch(/'nonce-[^']+'/);
  expect(styleSource).toMatch(/'nonce-[^']+'/);
  expect(policy).not.toMatch(/'unsafe-(?:eval|inline)'/);
  expect(policy).toContain("script-src-attr 'none'");
  expect(policy).toContain("style-src-attr 'none'");
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as typeof window & { __cspViolations?: string[] })
            .__cspViolations ?? [],
      ),
    )
    .toEqual([]);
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

test("previews every figure element kind and an equation offline under the strict CSP", async ({
  page,
}) => {
  const externalRequests = trackExternalRequests(page);
  await installCspViolationRecorder(page);
  const preview = await createTemporaryPreviewServer((fixture) => {
    fixture.statement.text = "La courbe représente $x^2 + 1$.";
  });
  let withoutParallelMarksPreview: TemporaryPreviewServer | undefined;

  try {
    withoutParallelMarksPreview = await createTemporaryPreviewServer((fixture) => {
      fixture.statement.text = "La courbe représente $x^2 + 1$.";
      fixture.figure.elements = fixture.figure.elements.filter(
        (element) => element.kind !== "parallelMarks",
      );
    });

    await page.goto(`http://127.0.0.1:${preview.port}/preview.html`);
    await expect(page.getByRole("heading", { name: "Aperçu auteur" })).toBeVisible();
    await page
      .getByRole("button", { name: /thales-figure-all-kinds-draft/ })
      .click();
    await expect(page.getByRole("heading", { name: "Figure de démonstration" })).toBeVisible();

    const figure = page.getByRole("figure", { name: "Points, droites, segments, cercle, polygone et courbe." });
    await expect(figure).toBeVisible();
    await expect(page.locator(".preview-main .katex").first()).toBeVisible();

    const svg = figure.locator(".figure-board svg");
    await expect(svg).toBeVisible();
    const board = await readFigureRenderSignature(svg);
    expect(board.text).toEqual(expect.arrayContaining(["A", "B", "C", "D", "U", "V"]));
    expect(board.text).toContain("α");
    expect(board.text).toContain("2 cm");
    expect(board.text).toContain("f");
    expect(board.text).toContain("t");
    expect(board.text).toContain("Thalès");
    expect(board.paths, JSON.stringify(board)).toBeGreaterThanOrEqual(6);
    expect(board.lines, JSON.stringify(board)).toBeGreaterThanOrEqual(12);
    expect(board.ellipses, JSON.stringify(board)).toBeGreaterThanOrEqual(21);
    expect(board.polygons, JSON.stringify(board)).toBe(1);
    await expect(figure.getByText("Description de la figure :")).toBeVisible();
    await expect(figure.getByText("Figure de démonstration.", { exact: true })).toBeVisible();
    await expect(page.getByRole("slider", { name: "t" })).toBeVisible();

    const withoutParallelMarksResponse = await page.goto(
      `http://127.0.0.1:${withoutParallelMarksPreview.port}/preview.html`,
    );
    await expect(page.getByRole("heading", { name: "Aperçu auteur" })).toBeVisible();
    await page
      .getByRole("button", { name: /thales-figure-all-kinds-draft/ })
      .click();
    const withoutParallelMarksFigure = page.getByRole("figure", {
      name: "Points, droites, segments, cercle, polygone et courbe.",
    });
    await expect(withoutParallelMarksFigure).toBeVisible();
    const withoutParallelMarksBoard = await readFigureRenderSignature(
      withoutParallelMarksFigure.locator(".figure-board svg"),
    );
    expect(withoutParallelMarksBoard).toEqual(board);

    await page.context().setOffline(true);
    await expect(withoutParallelMarksFigure.locator(".figure-board svg")).toBeVisible();
    await expect(page.locator(".preview-main .katex").first()).toBeVisible();
    await expectStrictPreviewPolicy(page, withoutParallelMarksResponse);
    expect(externalRequests).toEqual([]);
  } finally {
    await preview.close();
    await withoutParallelMarksPreview?.close();
  }
});

test("updates the graph with the slider keyboard and moves only draggable points by arrows", async ({
  page,
}) => {
  const externalRequests = trackExternalRequests(page);
  const preview = await createTemporaryPreviewServer((fixture) => {
    fixture.figure.elements = fixture.figure.elements.map((element) =>
      element.id === "A" ? { ...element, draggable: true } : element,
    );
  });

  try {
    await page.goto(`http://127.0.0.1:${preview.port}/preview.html`);
    await expect(page.getByRole("heading", { name: "Aperçu auteur" })).toBeVisible();
    await page
      .getByRole("button", { name: /thales-figure-all-kinds-draft/ })
      .click();
    const figure = page.getByRole("figure", { name: "Points, droites, segments, cercle, polygone et courbe." });
    const graphPath = figure.locator(".figure-board svg path").last();
    await expect(graphPath).toBeVisible();
    const initialGraph = await graphPath.getAttribute("d");

    const slider = page.getByRole("slider", { name: "t" });
    await slider.focus();
    await slider.press("ArrowRight");
    await expect(slider).toHaveValue("0.1");
    await expect
      .poll(() => graphPath.getAttribute("d"))
      .not.toBe(initialGraph);

    const pointA = page.getByRole("group", { name: "Point A" });
    const pointB = page.getByRole("group", { name: "Point B" });
    await expect(pointA).toBeVisible();
    await expect(pointB).toHaveCount(0);
    const pointLabel = figure.locator(".figure-board svg text").filter({ hasText: /^A$/ });
    const fixedPointLabel = figure.locator(".figure-board svg text").filter({ hasText: /^B$/ });
    const initialPointX = await pointLabel.getAttribute("x");
    const initialFixedPointPosition = await fixedPointLabel.evaluate((node) => ({
      x: node.getAttribute("x"),
      y: node.getAttribute("y"),
    }));
    await pointA.getByRole("button", { name: "Déplacer A vers la droite" }).press("ArrowRight");
    await expect
      .poll(() => pointLabel.getAttribute("x"))
      .not.toBe(initialPointX);
    await expect
      .poll(() =>
        fixedPointLabel.evaluate((node) => ({
          x: node.getAttribute("x"),
          y: node.getAttribute("y"),
        })),
      )
      .toEqual(initialFixedPointPosition);
    await expect(figure.getByRole("status").last()).toContainText("Le point A est en");
    expect(externalRequests).toEqual([]);
  } finally {
    await preview.close();
  }
});

test("synchronizes the HTML slider while dragging the JSXGraph slider", async ({ page }) => {
  const preview = await createTemporaryPreviewServer();

  try {
    await page.goto(`http://127.0.0.1:${preview.port}/preview.html`);
    await page.getByRole("button", { name: /thales-figure-all-kinds-draft/ }).click();

    const figure = page.getByRole("figure", {
      name: "Points, droites, segments, cercle, polygone et courbe.",
    });
    const board = figure.locator(".figure-board");

    const sliderInput = figure.getByRole("slider", { name: "t" });
    const sliderOutput = figure.locator(".figure-slider-control output");
    await expect(sliderInput).toHaveValue("0");
    await expect(sliderOutput).toHaveText("0");

    const sliderHandle = board.locator("svg ellipse").last();
    await expect(sliderHandle).toBeVisible();
    const handle = await sliderHandle.boundingBox();
    expect(handle).not.toBeNull();
    const handleX = handle!.x + handle!.width / 2;
    const handleY = handle!.y + handle!.height / 2;

    await page.mouse.move(handleX, handleY);
    await page.mouse.down();
    await page.mouse.move(handleX + 30, handleY, { steps: 6 });
    await page.mouse.up();
    await expect(sliderInput).not.toHaveValue("0");
    await expect(sliderOutput).not.toHaveText("0");
  } finally {
    await preview.close();
  }
});

test("draws angle arcs along screen-space rays when aspect ratio is free", async ({ page }) => {
  const preview = await createTemporaryPreviewServer((fixture) => {
    fixture.figure.boundingBox = [-1, 10, 10, -1];
    fixture.figure.keepAspectRatio = false;
    fixture.figure.elements = [
      { id: "R", kind: "point", at: [6, 3] },
      { id: "V", kind: "point", at: [4, 3] },
      { id: "U", kind: "point", at: [5, 5] },
      { id: "screen-angle", kind: "angle", points: ["R", "V", "U"] },
    ];
  });

  try {
    await page.goto(`http://127.0.0.1:${preview.port}/preview.html`);
    await page.getByRole("button", { name: /thales-figure-all-kinds-draft/ }).click();

    const figure = page.getByRole("figure", {
      name: "Points, droites, segments, cercle, polygone et courbe.",
    });
    const svg = figure.locator(".figure-board svg");
    const arc = await svg.evaluate((node) => {
      const board = node as SVGSVGElement;
      const rect = board.getBoundingClientRect();
      const paths = [...board.querySelectorAll("path")].filter(
        (path) => path.getTotalLength() > 0,
      );
      const screenPoint = (x: number, y: number) => ({
        x: rect.left + ((x + 1) / 11) * rect.width,
        y: rect.top + ((10 - y) / 11) * rect.height,
      });
      const matrix = board.getScreenCTM();
      if (!matrix || paths.length !== 1) {
        return { pathCount: paths.length, unitRatio: rect.width / rect.height };
      }
      const toScreen = (point: DOMPoint) => {
        const transformed = point.matrixTransform(matrix);
        return { x: transformed.x, y: transformed.y };
      };
      const path = paths[0]!;
      const start = toScreen(path.getPointAtLength(0));
      const end = toScreen(path.getPointAtLength(path.getTotalLength()));
      const center = screenPoint(4, 3);
      const firstSide = screenPoint(6, 3);
      const lastSide = screenPoint(5, 5);
      const angle = (point: { x: number; y: number }) =>
        Math.atan2(center.y - point.y, point.x - center.x);
      return {
        pathCount: paths.length,
        unitRatio: rect.width / rect.height,
        actualStart: angle(start),
        actualEnd: angle(end),
        expectedStart: angle(firstSide),
        expectedEnd: angle(lastSide),
      };
    });

    expect(arc.pathCount).toBe(1);
    expect(Math.abs(arc.unitRatio - 1)).toBeGreaterThan(0.15);
    const angularDifference = (first: number, second: number) =>
      Math.abs(Math.atan2(Math.sin(first - second), Math.cos(first - second)));
    expect(angularDifference(arc.actualStart!, arc.expectedStart!)).toBeLessThan(0.08);
    expect(angularDifference(arc.actualEnd!, arc.expectedEnd!)).toBeLessThan(0.08);
  } finally {
    await preview.close();
  }
});

test("updates figure geometry when the viewport resizes after rendering", async ({ page }) => {
  const preview = await createTemporaryPreviewServer((fixture) => {
    fixture.figure.boundingBox = [-14, 15, 16, -9];
    fixture.figure.keepAspectRatio = true;
    fixture.figure.elements = [
      { id: "R", kind: "point", at: [3, 3] },
      { id: "V", kind: "point", at: [1, 3] },
      { id: "U", kind: "point", at: [1, 5] },
      { id: "angle", kind: "angle", points: ["R", "V", "U"], label: "α" },
      { id: "graph", kind: "functionGraph", expr: "0", label: "f" },
    ];
  });

  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`http://127.0.0.1:${preview.port}/preview.html`);
    await expect(page.getByRole("heading", { name: "Aperçu auteur" })).toBeVisible();
    await page
      .getByRole("button", { name: /thales-figure-all-kinds-draft/ })
      .click();

    const figure = page.getByRole("figure", {
      name: "Points, droites, segments, cercle, polygone et courbe.",
    });
    const svg = figure.locator(".figure-board svg");
    await expect(svg).toBeVisible();

    const measureGeometry = () =>
      svg.evaluate((node) => {
        const board = node as SVGSVGElement;
        const boardRect = board.getBoundingClientRect();
        const paths = [...board.querySelectorAll("path")];
        const pathWithStrokeWidth = (width: number) =>
          paths.find(
            (path) =>
              Math.abs(Number.parseFloat(getComputedStyle(path).strokeWidth) - width) < 0.05,
          );
        const angleArc = pathWithStrokeWidth(3);
        const graph = pathWithStrokeWidth(2.4);
        const angleLabel = [...board.querySelectorAll("text")].find(
          (text) => text.textContent?.trim() === "α",
        );
        const graphLabel = [...board.querySelectorAll("text")].find(
          (text) => text.textContent?.trim() === "f",
        );

        if (!angleArc || !graph || !angleLabel || !graphLabel) {
          throw new Error("The figure's angle or graph geometry is missing.");
        }

        const angleLabelX = Number.parseFloat(angleLabel.getAttribute("x") ?? "");
        const angleLabelY = Number.parseFloat(angleLabel.getAttribute("y") ?? "");
        const angleLabelScreenPoint = board
          .createSVGPoint();
        angleLabelScreenPoint.x = angleLabelX;
        angleLabelScreenPoint.y = angleLabelY;
        const transformedAngleLabel = angleLabelScreenPoint.matrixTransform(
          board.getScreenCTM()!,
        );
        const angleVertex = {
          x: boardRect.left + boardRect.width / 2,
          y: boardRect.top + boardRect.height / 2,
        };
        const arcRect = angleArc.getBoundingClientRect();
        const graphRect = graph.getBoundingClientRect();
        const graphBox = graph.getBBox();

        return {
          boardWidth: boardRect.width,
          angleArcWidth: arcRect.width,
          angleArcHeight: arcRect.height,
          angleLabelRadius: Math.hypot(
            transformedAngleLabel.x - angleVertex.x,
            transformedAngleLabel.y - angleVertex.y,
          ),
          graphWidthRatio: graphRect.width / boardRect.width,
          graphLabelCenterOffset:
            Number.parseFloat(graphLabel.getAttribute("x") ?? "") -
            (graphBox.x + graphBox.width / 2),
        };
      });

    const beforeResize = await measureGeometry();
    await page.setViewportSize({ width: 900, height: 900 });
    await expect
      .poll(async () => (await measureGeometry()).boardWidth)
      .toBeGreaterThan(beforeResize.boardWidth + 100);
    const afterResize = await measureGeometry();

    expect(afterResize.angleArcWidth).toBeCloseTo(beforeResize.angleArcWidth, 0);
    expect(afterResize.angleArcHeight).toBeCloseTo(beforeResize.angleArcHeight, 0);
    expect(afterResize.angleLabelRadius).toBeCloseTo(beforeResize.angleLabelRadius, 0);
    expect(afterResize.graphWidthRatio).toBeGreaterThan(0.98);
    expect(Math.abs(afterResize.graphLabelCenterOffset)).toBeLessThan(1);
  } finally {
    await preview.close();
  }
});

test("keeps SVG points out of the tab order and hides coordinate infoboxes", async ({
  page,
}) => {
  const preview = await createTemporaryPreviewServer((fixture) => {
    fixture.figure.elements = fixture.figure.elements.map((element) =>
      element.id === "A" ? { ...element, draggable: true } : element,
    );
  });

  try {
    await page.goto(`http://127.0.0.1:${preview.port}/preview.html`);
    await page.getByRole("button", { name: /thales-figure-all-kinds-draft/ }).click();

    const figure = page.getByRole("figure", {
      name: "Points, droites, segments, cercle, polygone et courbe.",
    });
    await expect(figure.getByRole("group", { name: "Point A" })).toBeVisible();
    await expect(figure.locator(".figure-board svg [tabindex='-1']").first()).toBeVisible();
    await expect(figure.locator(".figure-board svg [tabindex='0']")).toHaveCount(0);

    const pointLocation = await figure.locator(".figure-board svg").evaluate((node) => {
      const rect = node.getBoundingClientRect();
      return {
        x: rect.left + ((-11 + 14) / 30) * rect.width,
        y: rect.top + ((15 - -6) / 24) * rect.height,
      };
    });
    await page.mouse.move(pointLocation.x, pointLocation.y);
    await expect(figure.locator(".JXGinfobox")).toBeHidden();
  } finally {
    await preview.close();
  }
});

test("renders hostile figure labels, text, caption and alt literally without executing them", async ({
  page,
}) => {
  const externalRequests = trackExternalRequests(page);
  await installCspViolationRecorder(page);
  // FigurePlainText rejects '$' and backslash, so the hostile payload deliberately contains neither.
  const hostileText =
    '<img src=x onerror="window.__figureXss = true"><value>JessieCode: alert(1)</value>';
  let expectedSvgTextOccurrences = 0;
  const preview = await createTemporaryPreviewServer((fixture) => {
    fixture.figure.alt = hostileText;
    fixture.figure.caption = hostileText;
    expectedSvgTextOccurrences = fixture.figure.elements.filter(
      (element) => element.label !== undefined || element.text !== undefined,
    ).length;
    fixture.figure.elements = fixture.figure.elements.map((element) => ({
      ...element,
      ...("label" in element ? { label: hostileText } : {}),
      ...("text" in element ? { text: hostileText } : {}),
    }));
  });

  try {
    const response = await page.goto(`http://127.0.0.1:${preview.port}/preview.html`);
    await expect(page.getByRole("heading", { name: "Aperçu auteur" })).toBeVisible();
    await page
      .getByRole("button", { name: /thales-figure-all-kinds-draft/ })
      .click();
    const figure = page.getByRole("figure", { name: hostileText });
    await expect(figure).toBeVisible();
    await expect(figure).toContainText(hostileText);

    const activeContent = await figure.evaluate((node) => ({
      text: node.textContent ?? "",
      activeElements: node.querySelectorAll("img, value, script, [onerror], [onload]").length,
      executed: Object.prototype.hasOwnProperty.call(window, "__figureXss"),
      svgTextOccurrences: [...node.querySelectorAll(".figure-board svg text")]
        .filter((element) => element.textContent?.trim() ===
          '<img src=x onerror="window.__figureXss = true"><value>JessieCode: alert(1)</value>')
        .length,
    }));
    expect(activeContent.text).toContain(hostileText);
    expect(activeContent.activeElements).toBe(0);
    expect(activeContent.executed).toBe(false);
    expect(activeContent.svgTextOccurrences).toBe(expectedSvgTextOccurrences);
    await expectStrictPreviewPolicy(page, response);
    expect(externalRequests).toEqual([]);
  } finally {
    await preview.close();
  }
});

test("contains a figure rendering error without crashing the author preview", async ({ page }) => {
  const externalRequests = trackExternalRequests(page);
  let injected = false;
  const injectInvalidExpression: Plugin = {
    name: "test-only-invalid-figure-expression-after-validation",
    enforce: "post",
    transform(source, id) {
      if (!id.includes("virtual:mathbff-content-preview")) return null;
      const transformed = source.replace('"expr":"x + t"', '"expr":"x + alert(1)"');
      if (transformed !== source) injected = true;
      return transformed === source ? null : transformed;
    },
  };
  const preview = await createTemporaryPreviewServer(() => undefined, [injectInvalidExpression]);
  const dialogs: string[] = [];
  page.on("dialog", (dialog) => {
    dialogs.push(dialog.message());
    void dialog.dismiss();
  });

  try {
    await page.goto(`http://127.0.0.1:${preview.port}/preview.html`);
    await expect(page.getByRole("heading", { name: "Aperçu auteur" })).toBeVisible();
    await page
      .getByRole("button", { name: /thales-figure-all-kinds-draft/ })
      .click();
    await expect(page.getByRole("heading", { name: "Figure de démonstration" })).toBeVisible();
    await expect(page.getByText("Cette figure ne peut pas être affichée.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Vérifier" })).toBeVisible();
    expect(injected).toBe(true);
    expect(dialogs).toEqual([]);
    expect(externalRequests).toEqual([]);
  } finally {
    await preview.close();
  }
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
