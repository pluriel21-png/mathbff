import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import path from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import JXG from "jsxgraph";
import { InMemoryContentRepository } from "@mathbff/content/content-repository";
import { validateContentDirectory } from "@mathbff/content/directory-validator";
import type { PreviewLoadResult } from "@mathbff/content/preview";
import type { Figure, GuidedSlotsExercise } from "@mathbff/content";
import AuthorPreview from "./AuthorPreview";

const fixtureResult = validateContentDirectory(
  path.resolve(process.cwd(), "packages/content/fixtures/thales"),
);
let boardSizeStyle: HTMLStyleElement;

beforeAll(() => {
  boardSizeStyle = document.createElement("style");
  boardSizeStyle.textContent = ".figure-board { width: 600px; height: 320px; }";
  document.head.append(boardSizeStyle);
});

afterAll(() => boardSizeStyle.remove());

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.restoreAllMocks();
});

function renderPreview(result: PreviewLoadResult = fixtureResult) {
  return render(
    <AuthorPreview
      loadResult={result}
      repository={result.valid ? new InMemoryContentRepository(result.content) : null}
      randomSource={() => 0.999}
    />,
  );
}

function updateExercise(
  result: PreviewLoadResult,
  update: (exercise: GuidedSlotsExercise) => GuidedSlotsExercise,
): PreviewLoadResult {
  if (!result.valid) throw new Error("The content fixture must be valid.");
  const exerciseId = "thales-missing-length-1";
  return {
    ...result,
    content: {
      ...result.content,
      exercises: result.content.exercises.map((exercise) =>
        exercise.id === exerciseId ? update(exercise) : exercise,
      ),
    },
  };
}

function updateFigure(
  result: PreviewLoadResult,
  update: (figure: Figure) => Figure,
): PreviewLoadResult {
  if (!result.valid) throw new Error("The content fixture must be valid.");
  return {
    ...result,
    content: {
      ...result.content,
      exercises: result.content.exercises.map((exercise) =>
        exercise.id === "thales-figure-all-kinds-draft"
          ? { ...exercise, figure: update(exercise.figure!) }
          : exercise,
      ),
    },
  };
}

function currentFigureBoard(): JXG.Board {
  const board = Object.values(JXG.boards as Record<string, JXG.Board>).at(-1);
  if (!board) throw new Error("The figure preview must create a JSXGraph board.");
  return board;
}

function curveScreenLength(curve: JXG.Curve): number {
  const points = curvePathPoints(curve);
  const xValues = points.map(([x]) => x);
  const yValues = points.map(([, y]) => y);
  const width = Math.max(...xValues) - Math.min(...xValues);
  const height = Math.max(...yValues) - Math.min(...yValues);
  return Math.hypot(width, height);
}

function curvePathPoints(curve: JXG.Curve): [number, number][] {
  const coordinates = curve.rendNode.getAttribute("d")?.match(
    /-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi,
  )?.map(Number) ?? [];
  const points: [number, number][] = [];
  for (let index = 0; index + 1 < coordinates.length; index += 2) {
    points.push([coordinates[index]!, coordinates[index + 1]!]);
  }
  return points;
}

function angleDifference(first: number, second: number): number {
  return Math.abs(Math.atan2(Math.sin(first - second), Math.cos(first - second)));
}

function screenAngle(center: JXG.Point, point: JXG.Point): number {
  const [centerX, centerY] = center.coords.scrCoords.slice(1);
  const [pointX, pointY] = point.coords.scrCoords.slice(1);
  return Math.atan2(centerY! - pointY!, pointX! - centerX!);
}

function pointAt(board: JXG.Board, x: number, y: number): JXG.Point {
  const point = (board.objectsList as JXG.GeometryElement[])
    .find((element) =>
      element.elType === "point" &&
      Math.abs((element as JXG.Point).X() - x) < 0.001 &&
      Math.abs((element as JXG.Point).Y() - y) < 0.001,
    ) as JXG.Point | undefined;
  if (!point) throw new Error(`No point at (${x}, ${y}).`);
  return point;
}

describe("author content preview", () => {
  it("lists draft exercises, renders math and keeps easy fixed cards locked", () => {
    renderPreview();

    expect(screen.getByRole("button", { name: /thales-figure-all-kinds-draft/ })).toBeDefined();
    expect(screen.getByText("brouillon")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: /thales-missing-length-1/ }));

    expect(screen.getByRole("heading", { name: "Une longueur à retrouver" })).toBeDefined();
    expect(document.querySelector(".katex")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Emplacement : Les alignements" })).toBeDefined();
    expect(
      screen.queryByRole("button", { name: "Retirer la carte des alignements" }),
    ).toBeNull();
    expect(screen.getByText("Rien n’est enregistré ni publié")).toBeDefined();
  });

  it("checks card placement, gives per-slot hints and marks old feedback stale", () => {
    renderPreview();
    fireEvent.click(screen.getByRole("button", { name: /thales-missing-length-1/ }));
    fireEvent.click(screen.getByRole("button", { name: "Intermédiaire" }));

    expect(screen.getAllByText("Emplacement vide").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Emplacement : Les droites" }));
    fireEvent.click(
      screen.getByRole("button", {
        name: /perpendiculaire/,
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Vérifier" }));

    expect(
      screen.getByText("Compare la relation de cette carte à celle qui est donnée entre les droites."),
    ).toBeDefined();
    const selectedSlot = screen
      .getByRole("button", { name: "Emplacement : Les droites" })
      .closest(".slot-card");
    const slotQueries = within(selectedSlot as HTMLElement);
    fireEvent.click(slotQueries.getByRole("button", { name: "Voir l’indice 1/3" }));
    expect(screen.getByText("Cherche la relation donnée entre deux droites.")).toBeDefined();
    expect(slotQueries.getByRole("button", { name: "Voir l’indice 2/3" })).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Emplacement : Les droites" }));
    fireEvent.click(screen.getByRole("button", { name: /parallèle à/ }));
    expect(
      screen.getByText("Le résultat précédent n’est plus à jour. Vérifie à nouveau."),
    ).toBeDefined();
  });

  it("keeps rich text and nested math in titles, slot labels and descriptions", async () => {
    const richTextResult = updateExercise(fixtureResult, (exercise) => {
      const firstStage = exercise.stages[0]!;
      const richStage = {
        ...firstStage,
        title: "**Donc $EC = 3$ cm**.",
        description: "*On utilise $AB$.* puis \\$5.",
        slots: firstStage.slots.map((slot, index) =>
          index === 0 ? { ...slot, label: "**Longueur $EC$**" } : slot,
        ),
      };
      return {
        ...exercise,
        statement: {
          ...exercise.statement,
          title: "**Titre $EC$**",
        },
        stages: [
          richStage,
          ...exercise.stages.slice(1),
          { ...firstStage, id: "richtext-second-stage", title: "*Suite $AB$.*" },
        ],
      };
    });
    renderPreview(richTextResult);
    fireEvent.click(screen.getByRole("button", { name: /thales-missing-length-1/ }));

    const exerciseButton = screen.getByRole("button", { name: /thales-missing-length-1/ });
    expect(exerciseButton.querySelector(".exercise-name strong")).not.toBeNull();
    await waitFor(() => expect(exerciseButton.querySelector(".exercise-name .katex")).not.toBeNull());

    const workTitle = document.querySelector(".work-heading h2") as HTMLElement;
    expect(workTitle.querySelector("strong")).not.toBeNull();
    await waitFor(() => expect(workTitle.querySelector(".katex")).not.toBeNull());

    await waitFor(() => {
      expect(document.querySelector(".stage-navigation button .katex")).not.toBeNull();
    });

    const description = document.querySelector(".work-heading .rich-text") as HTMLElement;
    expect(description.querySelector("em")).not.toBeNull();
    await waitFor(() => expect(description.querySelector(".katex")).not.toBeNull());
    expect(description.textContent).toContain("$5.");

    const slot = document.querySelector(".slot-card") as HTMLElement;
    const slotHeading = slot.querySelector("h4") as HTMLElement;
    expect(slotHeading.querySelector("strong")).not.toBeNull();
    await waitFor(() => expect(slotHeading.querySelector(".katex")).not.toBeNull());
    const slotButton = slot.querySelector("button.slot-target") as HTMLButtonElement;
    expect(slotButton.getAttribute("aria-labelledby")).toContain(slotHeading.id);
    const slotDescriptionId = slotButton.getAttribute("aria-describedby");
    expect(slotDescriptionId).not.toBeNull();
    expect(document.getElementById(slotDescriptionId!)?.textContent).toContain("alignés");
    expect(slotButton.textContent).toContain("alignés");
  });

  it("keeps the remove action available after checking and restores focus to its slot", () => {
    renderPreview();
    fireEvent.click(screen.getByRole("button", { name: /thales-missing-length-1/ }));
    fireEvent.click(screen.getByRole("button", { name: "Intermédiaire" }));

    const theoremSlot = screen.getByRole("button", { name: "Emplacement : Le théorème" });
    fireEvent.click(theoremSlot);
    fireEvent.click(screen.getByRole("button", { name: /Théorème de Thalès/ }));
    fireEvent.click(screen.getByRole("button", { name: "Vérifier" }));

    const removeButton = screen.getByRole("button", {
      name: "Retirer la carte de Le théorème",
    });
    fireEvent.click(removeButton);

    expect(screen.getByRole("button", { name: "Emplacement : Le théorème" })).toBeDefined();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Emplacement : Le théorème" }));
    expect(screen.getByText("Carte retirée et remise dans la banque.")).toBeDefined();
  });

  it("uses the rendered slot label in the remove button accessible name", () => {
    const richLabelResult = updateExercise(fixtureResult, (exercise) => ({
      ...exercise,
      stages: exercise.stages.map((stage, index) =>
        index === 0
          ? {
              ...stage,
              slots: stage.slots.map((slot) =>
                slot.label === "Le théorème"
                  ? { ...slot, label: "**Théorème attendu**" }
                  : slot,
              ),
            }
          : stage,
      ),
    }));
    renderPreview(richLabelResult);
    fireEvent.click(screen.getByRole("button", { name: /thales-missing-length-1/ }));
    fireEvent.click(screen.getByRole("button", { name: "Intermédiaire" }));
    fireEvent.click(screen.getByRole("button", { name: "Emplacement : Théorème attendu" }));
    fireEvent.click(screen.getByRole("button", { name: /Pythagore/ }));

    expect(
      screen.getByRole("button", { name: "Retirer la carte de Théorème attendu" }),
    ).toBeDefined();
  });

  it("allows cancelling a selected card", () => {
    renderPreview();
    fireEvent.click(screen.getByRole("button", { name: /thales-missing-length-1/ }));
    fireEvent.click(screen.getByRole("button", { name: "Intermédiaire" }));
    const card = screen.getByRole("button", { name: /Pythagore/ });
    fireEvent.click(card);

    expect(card.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Annuler la sélection" }));

    expect(card.getAttribute("aria-pressed")).toBe("false");
    const liveRegion = document.querySelector(".live-feedback") as HTMLElement;
    expect(liveRegion.getAttribute("role")).toBe("status");
    expect(liveRegion.getAttribute("aria-live")).toBe("polite");
    expect(liveRegion.textContent).toContain("Sélection annulée.");
  });

  it("uses the rendered rich slot label to name the remove action", () => {
    const richLabelResult = updateExercise(fixtureResult, (exercise) => ({
      ...exercise,
      stages: exercise.stages.map((stage, stageIndex) =>
        stageIndex === 0
          ? {
              ...stage,
              slots: stage.slots.map((slot, slotIndex) =>
                slotIndex === 0 ? { ...slot, label: "**Longueur $EC$**" } : slot,
              ),
            }
          : stage,
      ),
    }));
    renderPreview(richLabelResult);
    fireEvent.click(screen.getByRole("button", { name: /thales-missing-length-1/ }));
    fireEvent.click(screen.getByRole("button", { name: "Intermédiaire" }));
    fireEvent.click(document.querySelector(".slot-target") as HTMLButtonElement);
    fireEvent.click(document.querySelector(".bank-card") as HTMLButtonElement);

    const removeButton = screen.getByRole("button", { name: /Retirer la carte de Longueur/ });
    expect(removeButton.getAttribute("aria-label")).toBeNull();
    expect(removeButton.getAttribute("aria-labelledby")).not.toBeNull();
  });

  it("can cancel a selected card before choosing a slot", () => {
    renderPreview();
    fireEvent.click(screen.getByRole("button", { name: /thales-missing-length-1/ }));
    fireEvent.click(screen.getByRole("button", { name: "Intermédiaire" }));
    const card = screen.getByRole("button", { name: /Théorème de Thalès/ });
    fireEvent.click(card);

    fireEvent.click(screen.getByRole("button", { name: "Annuler la sélection" }));

    expect(card.getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByText("Sélection annulée.")).toBeDefined();
  });

  it("reveals a guided solution without replacing cards already placed", () => {
    renderPreview();
    fireEvent.click(screen.getByRole("button", { name: /thales-missing-length-1/ }));
    fireEvent.click(screen.getByRole("button", { name: "Intermédiaire" }));
    fireEvent.click(screen.getByRole("button", { name: "Emplacement : Le théorème" }));
    fireEvent.click(screen.getByRole("button", { name: /Théorème de Thalès/ }));

    const theoremSlot = screen
      .getByRole("button", { name: "Emplacement : Le théorème" })
      .closest(".slot-card") as HTMLElement;
    expect(within(theoremSlot).getByText(/Théorème de Thalès/)).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Voir la solution" }));
    fireEvent.click(screen.getByRole("button", { name: "Afficher la solution" }));

    expect(screen.getByRole("heading", { name: "Une solution possible" })).toBeDefined();
    expect(within(theoremSlot).getByText(/Théorème de Thalès/)).toBeDefined();
    expect(screen.getByText("La solution ne modifie pas tes cartes.")).toBeDefined();
  });

  it("offers whole-exercise expert by default and reveals solutions without replacing work", () => {
    renderPreview();
    fireEvent.click(screen.getByRole("button", { name: /thales-missing-length-1/ }));
    fireEvent.click(screen.getByRole("button", { name: "Expert" }));

    expect(document.querySelectorAll(".player-panel .player-panel")).toHaveLength(0);
    expect(document.querySelectorAll(".stage-question")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Exercice complet" }).getAttribute("aria-pressed"))
      .toBe("true");
    expect(screen.queryByRole("button", { name: "Vérifier" })).toBeNull();
    expect(screen.getByText("À toi de jouer, sur une feuille.")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Voir la solution" }));
    fireEvent.click(screen.getByRole("button", { name: "Afficher la solution" }));
    expect(screen.getByRole("heading", { name: "Une solution possible" })).toBeDefined();
    expect(document.querySelector(".solution-panel")?.textContent).toContain("Donc");
    expect(document.querySelector(".solution-panel .katex")).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Une question à la fois" }));
    expect(screen.getByRole("heading", { name: "Choisir une méthode" })).toBeDefined();
    expect(screen.queryByRole("button", { name: "Vérifier" })).toBeNull();
    expect(screen.queryByRole("button", { name: /carte/i })).toBeNull();
  });

  it("moves focus to and from a revealed expert solution", () => {
    renderPreview();
    fireEvent.click(screen.getByRole("button", { name: /thales-missing-length-1/ }));
    fireEvent.click(screen.getByRole("button", { name: "Expert" }));
    fireEvent.click(screen.getByRole("button", { name: "Voir la solution" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Afficher la solution" }));
    fireEvent.click(screen.getByRole("button", { name: "Afficher la solution" }));

    const solutionHeading = screen.getByRole("heading", { name: "Une solution possible" });
    expect(document.activeElement).toBe(solutionHeading);

    fireEvent.click(screen.getByRole("button", { name: "Fermer la solution" }));

    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Voir la solution" }));
  });

  it("renders expert work inside one player panel", () => {
    renderPreview();
    fireEvent.click(screen.getByRole("button", { name: /thales-missing-length-1/ }));
    fireEvent.click(screen.getByRole("button", { name: "Expert" }));

    expect(document.querySelector(".player-panel .player-panel")).toBeNull();
  });

  it("uses each diagnostic for structured details and preserves duplicate multiline errors", () => {
    const invalidResult: PreviewLoadResult = {
      valid: false,
      notices: [],
      errors: [
        'exercises/3e-maths/broken.json item "broken" field "raw.field": raw validator text\nFurther detail.',
        'exercises/3e-maths/broken.json item "broken" field "raw.field": raw validator text\nFurther detail.',
      ],
      diagnostics: [
        {
          entityId: "first-item",
          field: "first.field",
          message: "first diagnostic message",
          fix: "first fix.",
        },
        {
          entityId: "second-item",
          field: "second.field",
          message: "second diagnostic message",
          fix: "second fix.",
        },
      ],
    };
    renderPreview(invalidResult);

    expect(screen.getByRole("heading", { name: "Le contenu doit être corrigé" })).toBeDefined();
    const errors = screen.getAllByRole("listitem");
    expect(errors).toHaveLength(2);
    expect(within(errors[0] as HTMLElement).getByText("exercises/3e-maths/broken.json")).toBeDefined();
    expect(within(errors[0] as HTMLElement).getByText("first-item")).toBeDefined();
    expect(within(errors[0] as HTMLElement).getByText("first.field")).toBeDefined();
    expect(within(errors[0] as HTMLElement).getByText("first diagnostic message")).toBeDefined();
    expect(within(errors[0] as HTMLElement).getByText("first fix.")).toBeDefined();
    expect(within(errors[0] as HTMLElement).getByText(/raw validator text\s+Further detail\./)).toBeDefined();
    expect(within(errors[1] as HTMLElement).getByText("second-item")).toBeDefined();
    expect(within(errors[1] as HTMLElement).getByText("second.field")).toBeDefined();
    expect(within(errors[1] as HTMLElement).getByText("second diagnostic message")).toBeDefined();
    expect(within(errors[1] as HTMLElement).getByText("second fix.")).toBeDefined();
    expect(screen.queryByRole("button", { name: /thales-missing-length-1/ })).toBeNull();
    expect(screen.queryByText("Rien n’est enregistré ni publié")).toBeNull();
  });

  it("keeps an expert announcement region mounted while its message changes", () => {
    renderPreview();
    fireEvent.click(screen.getByRole("button", { name: /thales-missing-length-1/ }));
    fireEvent.click(screen.getByRole("button", { name: "Expert" }));

    const liveRegion = document.querySelector(".visually-hidden[role='status']") as HTMLElement;
    expect(liveRegion).not.toBeNull();
    expect(liveRegion.getAttribute("aria-live")).toBe("polite");
    expect(liveRegion.textContent).toBe("");

    fireEvent.click(screen.getByRole("button", { name: "Voir la solution" }));
    expect(liveRegion.textContent).toContain("Confirmation");
  });

  it("preserves the selected exercise and level when the content page reloads", () => {
    const firstRender = renderPreview();
    const selectedExercise = screen.getByRole("button", { name: /thales-non-parallel-1/ });
    fireEvent.click(selectedExercise);
    fireEvent.click(screen.getByRole("button", { name: "Intermédiaire" }));
    firstRender.unmount();

    renderPreview(fixtureResult);

    expect(screen.getByRole("button", { name: /thales-non-parallel-1/ }).getAttribute("aria-current"))
      .toBe("page");
    expect(screen.getByRole("button", { name: "Intermédiaire" }).getAttribute("aria-pressed"))
      .toBe("true");
  });

  it("preserves question-at-a-time expert presentation when the content page reloads", () => {
    const firstRender = renderPreview();
    fireEvent.click(screen.getByRole("button", { name: /thales-missing-length-1/ }));
    fireEvent.click(screen.getByRole("button", { name: "Expert" }));
    fireEvent.click(screen.getByRole("button", { name: "Une question à la fois" }));
    firstRender.unmount();

    renderPreview();

    expect(screen.getByRole("button", { name: "Une question à la fois" }).getAttribute("aria-pressed"))
      .toBe("true");
  });

  it("preserves the selected exercise while invalid content is being corrected", () => {
    if (!fixtureResult.valid) throw new Error("The content fixture must be valid.");
    const preview = renderPreview();
    fireEvent.click(screen.getByRole("button", { name: /thales-non-parallel-1/ }));

    const invalidResult: PreviewLoadResult = {
      valid: false,
      notices: [],
      errors: ["Le contenu est invalide."],
      diagnostics: [],
    };
    preview.rerender(
      <AuthorPreview
        loadResult={invalidResult}
        repository={null}
        randomSource={() => 0.999}
      />,
    );
    preview.rerender(
      <AuthorPreview
        loadResult={fixtureResult}
        repository={new InMemoryContentRepository(fixtureResult.content)}
        randomSource={() => 0.999}
      />,
    );

    expect(screen.getByRole("button", { name: /thales-non-parallel-1/ }).getAttribute("aria-current"))
      .toBe("page");
  });

  it("renders every declared figure kind with an accessible slider", () => {
    renderPreview();
    fireEvent.click(screen.getByRole("button", { name: /thales-figure-all-kinds-draft/ }));

    const figure = screen.getByRole("figure", {
      name: "Points, droites, segments, cercle, polygone et courbe.",
    });
    expect(figure.textContent).toContain("Figure de démonstration.");
    expect(figure.querySelector("svg")).not.toBeNull();
    const slider = screen.getByRole("slider", { name: "t" });
    expect(slider).toBeDefined();
    fireEvent.change(slider, { target: { value: "1.5" } });
    expect(figure.querySelector("output")?.textContent).toBe("1,5");
    expect(figure.textContent).toContain("Thalès");
    expect(figure.textContent).toContain("2 cm");
    expect(figure.textContent).toContain("α");
  });

  it("uses the app theme for polygon borders and JSXGraph drawing attributes", () => {
    renderPreview();
    fireEvent.click(screen.getByRole("button", { name: /thales-figure-all-kinds-draft/ }));

    const board = currentFigureBoard();
    const polygon = (board.objectsList as JXG.GeometryElement[]).find(
      (element) => element.elType === "polygon",
    ) as (JXG.Polygon & { borders: JXG.Line[] }) | undefined;
    expect(polygon).toBeDefined();
    expect(polygon?.borders.map((border) => border.visProp.strokecolor)).toEqual([
      "#285247",
      "#285247",
      "#285247",
    ]);
    expect(
      polygon?.borders.map((border) => border.visProp.highlightstrokecolor),
    ).toEqual(["#285247", "#285247", "#285247"]);

    const svg = document.querySelector(".figure-board svg");
    expect(svg).not.toBeNull();
    const svgColors = [...svg!.querySelectorAll("[stroke], [fill]")].flatMap((element) => [
      element.getAttribute("stroke")?.toLowerCase(),
      element.getAttribute("fill")?.toLowerCase(),
    ]);
    expect(svgColors).not.toContain("#0000ff");
    expect(svgColors).not.toContain("#0080c0");
    expect(svgColors).not.toContain("#0072b2");

    const appPalette = new Set([
      "#1f3a33",
      "#285247",
      "#a9492a",
      "#fbeee6",
      "#566a60",
      "#ffffff",
      "#fff",
      "none",
      "transparent",
    ]);
    const boardColors = (board.objectsList as JXG.GeometryElement[]).flatMap((element) =>
      Object.entries(element.visProp)
        .filter(([name, value]) =>
          /^(?:highlight)?(?:stroke|fill)color$/i.test(name) && typeof value === "string",
        )
        .map(([name, value]) => ({
          element: element.elType,
          property: name,
          color: (value as string).toLowerCase(),
        })),
    );
    expect(boardColors.filter(({ color }) => !appPalette.has(color))).toEqual([]);
  });

  it("keeps angle and right-angle marks readable at the preview scale", () => {
    renderPreview();
    fireEvent.click(screen.getByRole("button", { name: /thales-figure-all-kinds-draft/ }));

    const board = currentFigureBoard();
    const curves = (board.objectsList as JXG.GeometryElement[])
      .filter((element): element is JXG.Curve => element.elType === "curve");

    expect(curves).toHaveLength(4);
    expect(curveScreenLength(curves[0]!)).toBeGreaterThanOrEqual(14);
    expect(curveScreenLength(curves[0]!)).toBeLessThanOrEqual(16);
    expect(curveScreenLength(curves[1]!)).toBeGreaterThanOrEqual(14);
    expect(curveScreenLength(curves[2]!)).toBeGreaterThanOrEqual(14);
  });

  it("does not draw an object for a valid parallelMarks figure element", () => {
    const withMarksPreview = renderPreview();
    fireEvent.click(screen.getByRole("button", { name: /thales-figure-all-kinds-draft/ }));
    const withMarksCount = currentFigureBoard().objectsList.length;
    withMarksPreview.unmount();

    const withoutMarksResult = updateFigure(fixtureResult, (figure) => ({
      ...figure,
      elements: figure.elements.filter((element) => element.kind !== "parallelMarks"),
    }));
    renderPreview(withoutMarksResult);
    fireEvent.click(screen.getByRole("button", { name: /thales-figure-all-kinds-draft/ }));

    expect(currentFigureBoard().objectsList).toHaveLength(withMarksCount);
  });

  it("keeps point labels outside the point markers", () => {
    renderPreview();
    fireEvent.click(screen.getByRole("button", { name: /thales-figure-all-kinds-draft/ }));

    const board = currentFigureBoard();
    const point = pointAt(board, -11, -6);
    const pointLabel = (board.objectsList as JXG.GeometryElement[])
      .find((element) =>
        element.elType === "text" &&
        (element as JXG.Text & { plaintext?: string }).plaintext === "A",
      ) as JXG.Text;
    const labelOffset = Math.hypot(
      (pointLabel.X() - point.X()) * board.unitX,
      (pointLabel.Y() - point.Y()) * board.unitY,
    );

    expect(labelOffset).toBeGreaterThan(10);
  });

  it("anchors a length label opposite the offset direction", () => {
    const defaultPreview = renderPreview();
    fireEvent.click(screen.getByRole("button", { name: /thales-figure-all-kinds-draft/ }));

    const defaultLengthLabel = (currentFigureBoard().objectsList as JXG.GeometryElement[])
      .find((element) =>
        element.elType === "text" &&
        (element as JXG.Text & { plaintext?: string }).plaintext === "2 cm",
      ) as JXG.Text;
    expect(defaultLengthLabel.visProp.anchorx).toBe("left");
    defaultPreview.unmount();

    const leftOffsetResult = updateFigure(fixtureResult, (figure) => ({
      ...figure,
      elements: figure.elements.map((element) =>
        element.kind === "lengthLabel" ? { ...element, points: ["T", "S"] } : element,
      ),
    }));
    renderPreview(leftOffsetResult);
    fireEvent.click(screen.getByRole("button", { name: /thales-figure-all-kinds-draft/ }));

    const lengthLabel = (currentFigureBoard().objectsList as JXG.GeometryElement[])
      .find((element) =>
        element.elType === "text" &&
        (element as JXG.Text & { plaintext?: string }).plaintext === "2 cm",
      ) as JXG.Text;

    expect(lengthLabel.visProp.anchorx).toBe("right");
  });

  it("keeps geometry marks the same screen size when the figure scale changes", () => {
    const defaultPreview = renderPreview();
    fireEvent.click(screen.getByRole("button", { name: /thales-figure-all-kinds-draft/ }));
    const defaultCurves = (currentFigureBoard().objectsList as JXG.GeometryElement[])
      .filter((element): element is JXG.Curve => element.elType === "curve");
    const defaultMarkLengths = defaultCurves.slice(0, 3).map((curve) => curveScreenLength(curve));
    defaultPreview.unmount();

    const scaledResult = updateFigure(fixtureResult, (figure) => ({
      ...figure,
      boundingBox: figure.boundingBox.map((coordinate) => coordinate * 10) as Figure["boundingBox"],
      elements: figure.elements.map((element) => {
        if (element.kind === "point" || element.kind === "text") {
          return {
            ...element,
            at: element.at.map((coordinate) => coordinate * 10) as [number, number],
          };
        }
        if (element.kind === "slider") {
          return {
            ...element,
            at: element.at.map((coordinate) => coordinate * 10) as [number, number],
            min: element.min * 10,
            max: element.max * 10,
            step: element.step * 10,
            value: element.value * 10,
          };
        }
        if (element.kind === "circle" && element.radius !== undefined) {
          return { ...element, radius: element.radius * 10 };
        }
        if (element.kind === "functionGraph" && element.domain) {
          return {
            ...element,
            domain: element.domain.map((coordinate) => coordinate * 10) as [number, number],
          };
        }
        return element;
      }),
    }));
    renderPreview(scaledResult);
    fireEvent.click(screen.getByRole("button", { name: /thales-figure-all-kinds-draft/ }));
    const scaledCurves = (currentFigureBoard().objectsList as JXG.GeometryElement[])
      .filter((element): element is JXG.Curve => element.elType === "curve");
    const scaledMarkLengths = scaledCurves.slice(0, 3).map((curve) => curveScreenLength(curve));

    expect(scaledMarkLengths).toEqual(
      defaultMarkLengths.map((length) => expect.closeTo(length, 0)),
    );
  });

  it("draws angle arcs and their label using the screen-space angle when aspect ratio is free", () => {
    const nonUniformResult = updateFigure(fixtureResult, (figure) => ({
      ...figure,
      keepAspectRatio: false,
    }));
    renderPreview(nonUniformResult);
    fireEvent.click(screen.getByRole("button", { name: /thales-figure-all-kinds-draft/ }));

    const board = currentFigureBoard();
    const curve = (board.objectsList as JXG.GeometryElement[])
      .find((element) => element.elType === "curve") as JXG.Curve;
    const arcPoints = curvePathPoints(curve);
    const vertex = pointAt(board, 4, -2);
    const firstSide = pointAt(board, 3.5, 0.5);
    const lastSide = pointAt(board, 2, -0.5);
    const vertexScreen = vertex.coords.scrCoords.slice(1);
    const firstArcPoint = arcPoints[0]!;
    const lastArcPoint = arcPoints.at(-1)!;
    const actualStart = Math.atan2(
      vertexScreen[1]! - firstArcPoint[1],
      firstArcPoint[0] - vertexScreen[0]!,
    );
    const actualEnd = Math.atan2(
      vertexScreen[1]! - lastArcPoint[1],
      lastArcPoint[0] - vertexScreen[0]!,
    );
    const expectedStart = screenAngle(vertex, firstSide);
    const expectedEnd = screenAngle(vertex, lastSide);
    const expectedMiddle = expectedStart + (
      (expectedEnd - expectedStart + 2 * Math.PI) % (2 * Math.PI)
    ) / 2;
    const angleLabel = [...document.querySelectorAll(".figure-board svg text")]
      .find((text) => text.textContent === "α") as SVGTextElement;
    const labelX = Number.parseFloat(angleLabel.getAttribute("x") ?? "");
    const labelY = Number.parseFloat(angleLabel.getAttribute("y") ?? "");
    const actualMiddle = Math.atan2(vertexScreen[1]! - labelY, labelX - vertexScreen[0]!);

    expect(angleDifference(actualStart, expectedStart)).toBeLessThan(0.05);
    expect(angleDifference(actualEnd, expectedEnd)).toBeLessThan(0.05);
    expect(angleDifference(actualMiddle, expectedMiddle)).toBeLessThan(0.12);
  });

  it("uses the visible board width for a graph without an explicit domain", () => {
    const defaultDomainResult = updateFigure(fixtureResult, (figure) => ({
      ...figure,
      elements: figure.elements.map((element) => {
        if (element.kind !== "functionGraph") return element;
        const withoutDomain = { ...element };
        delete withoutDomain.domain;
        return withoutDomain;
      }),
    }));
    renderPreview(defaultDomainResult);
    fireEvent.click(screen.getByRole("button", { name: /thales-figure-all-kinds-draft/ }));

    const board = currentFigureBoard();
    const visibleBox = board.getBoundingBox();
    const graph = (board.objectsList as JXG.GeometryElement[])
      .find((element) =>
        element.elType === "curve" &&
        (element as JXG.Curve).maxX() > 1,
      ) as JXG.Curve | undefined;
    const graphLabel = (board.objectsList as JXG.GeometryElement[])
      .find((element) =>
        element.elType === "text" &&
        (element as JXG.Text & { plaintext?: string }).plaintext === "f",
      ) as JXG.Text | undefined;

    expect(graph).toBeDefined();
    expect(graph?.maxX()).toBeCloseTo(visibleBox[2], 2);
    expect(graphLabel).toBeDefined();
    expect(graphLabel?.X()).toBeCloseTo((visibleBox[0] + visibleBox[2]) / 2, 2);
  });

  it("updates default graph bounds and screen-sized angle marks after resizing", () => {
    const defaultDomainResult = updateFigure(fixtureResult, (figure) => ({
      ...figure,
      elements: figure.elements.map((element) => {
        if (element.kind !== "functionGraph") return element;
        const withoutDomain = { ...element };
        delete withoutDomain.domain;
        return withoutDomain;
      }),
    }));
    renderPreview(defaultDomainResult);
    fireEvent.click(screen.getByRole("button", { name: /thales-figure-all-kinds-draft/ }));

    const board = currentFigureBoard();
    const beforeBox = board.getBoundingBox();
    const curves = (board.objectsList as JXG.GeometryElement[])
      .filter((element): element is JXG.Curve => element.elType === "curve");
    const angleArc = curves[0]!;
    const graph = curves.find((curve) => curve.maxX() > 1)!;
    const graphLabel = (board.objectsList as JXG.GeometryElement[])
      .find((element) =>
        element.elType === "text" &&
        (element as JXG.Text & { plaintext?: string }).plaintext === "f",
      ) as JXG.Text;
    const angleLabel = (board.objectsList as JXG.GeometryElement[])
      .find((element) =>
        element.elType === "text" &&
        (element as JXG.Text & { plaintext?: string }).plaintext === "α",
      ) as JXG.Text;
    const angleVertex = pointAt(board, 4, -2);
    const angleLabelRadius = () => Math.hypot(
      (angleLabel.X() - angleVertex.X()) * board.unitX,
      (angleLabel.Y() - angleVertex.Y()) * board.unitY,
    );
    const angleArcScreenRadius = () => {
      const [arcX, arcY] = curvePathPoints(angleArc)[0]!;
      const [vertexX, vertexY] = angleVertex.coords.scrCoords.slice(1);
      return Math.hypot(arcX! - vertexX!, arcY! - vertexY!);
    };
    const initialAngleLabelRadius = angleLabelRadius();
    const initialAngleArcRadius = angleArcScreenRadius();
    const slider = (board.objectsList as JXG.GeometryElement[])
      .find((element) => element.elType === "slider") as JXG.Slider & {
        point1: JXG.Point;
        point2: JXG.Point;
      };
    const sliderTrackLength = slider.point2.X() - slider.point1.X();
    const pointALabel = (board.objectsList as JXG.GeometryElement[])
      .find((element) =>
        element.elType === "text" &&
        (element as JXG.Text & { plaintext?: string }).plaintext === "A",
      ) as JXG.Text;
    const pointA = pointAt(board, -11, -6);

    act(() => {
      board.resizeContainer(900, 600, true);
      board.setBoundingBox([-17, 15, 19, -9]);
      board.update();
    });

    const afterBox = board.getBoundingBox();
    expect(afterBox).not.toEqual(beforeBox);
    expect(graph.minX()).toBeCloseTo(afterBox[0], 2);
    expect(graph.maxX()).toBeCloseTo(afterBox[2], 2);
    expect(graphLabel.X()).toBeCloseTo((afterBox[0] + afterBox[2]) / 2, 2);
    expect(angleArcScreenRadius()).toBeCloseTo(initialAngleArcRadius, 0);
    expect(angleLabelRadius()).toBeCloseTo(initialAngleLabelRadius, 0);
    expect(sliderTrackLength).toBeCloseTo(6, 2);
    expect(slider.point2.X() - slider.point1.X()).toBeCloseTo(sliderTrackLength, 2);
    expect(pointALabel.X() - pointA.X()).toBeCloseTo(30 * 0.02, 2);
  });

  it("keeps a slider track positive when its start is at the right edge", () => {
    const rightEdgeResult = updateFigure(fixtureResult, (figure) => ({
      ...figure,
      elements: figure.elements.map((element) =>
        element.kind === "slider" ? { ...element, at: [16, element.at[1]] } : element,
      ),
    }));
    renderPreview(rightEdgeResult);
    fireEvent.click(screen.getByRole("button", { name: /thales-figure-all-kinds-draft/ }));

    const slider = (currentFigureBoard().objectsList as JXG.GeometryElement[])
      .find((element) => element.elType === "slider") as JXG.Slider & {
        point1: JXG.Point;
        point2: JXG.Point;
      };

    expect(slider.point2.X()).toBeGreaterThan(slider.point1.X());
  });

  it("synchronizes the HTML slider and output after a board slider drag and release", () => {
    renderPreview();
    fireEvent.click(screen.getByRole("button", { name: /thales-figure-all-kinds-draft/ }));

    const sliderInput = screen.getByRole("slider", { name: "t" }) as HTMLInputElement;
    const board = currentFigureBoard();
    const slider = (board.objectsList as JXG.GeometryElement[])
      .find((element) => element.elType === "slider") as JXG.Slider & {
        triggerEventHandlers(events: string[], args: unknown[]): void;
      };
    act(() => {
      slider.setValue(1.5);
      board.update();
      slider.triggerEventHandlers(["drag"], []);
    });

    expect(sliderInput.value).toBe("1.5");
    expect(document.querySelector(".figure-slider-control output")?.textContent).toBe("1,5");

    act(() => {
      slider.setValue(1.7);
      board.update();
      slider.triggerEventHandlers(["up"], []);
    });

    expect(sliderInput.value).toBe("1.7");
    expect(document.querySelector(".figure-slider-control output")?.textContent).toBe("1,7");
  });

  it("keeps JSXGraph points inside the hidden board out of the tab order and hides infoboxes", () => {
    const accessibleFigureResult = updateFigure(fixtureResult, (figure) => ({
      ...figure,
      elements: figure.elements.map((element) =>
        element.id === "A" && element.kind === "point"
          ? { ...element, draggable: true }
          : element,
      ),
    }));
    renderPreview(accessibleFigureResult);
    fireEvent.click(screen.getByRole("button", { name: /thales-figure-all-kinds-draft/ }));

    const board = currentFigureBoard();
    const pointElements = (board.objectsList as JXG.GeometryElement[])
      .filter((element) => element.elType === "point");
    const focusableSvgPoints = [
      ...document.querySelectorAll('.figure-board[aria-hidden="true"] [tabindex="0"]'),
    ];

    expect(focusableSvgPoints).toHaveLength(0);
    expect(pointElements.every((element) => element.visProp.showinfobox === false)).toBe(true);
    expect(
      (board.objectsList as JXG.GeometryElement[])
        .filter((element) => element.elType === "slider")
        .every((element) => element.visProp.showinfobox === false),
    ).toBe(true);
  });

  it("hides the board and its controls when a figure cannot render", () => {
    const invalidFigureResult = updateFigure(fixtureResult, (figure) => ({
      ...figure,
      elements: figure.elements.map((element) =>
        element.kind === "functionGraph" ? { ...element, expr: "x + alert(1)" } : element,
      ),
    }));
    renderPreview(invalidFigureResult);
    fireEvent.click(screen.getByRole("button", { name: /thales-figure-all-kinds-draft/ }));

    expect(document.querySelector(".figure-board")?.hasAttribute("hidden")).toBe(true);
    expect(screen.queryByRole("slider", { name: "t" })).toBeNull();
    expect(screen.queryByRole("group", { name: "Point A" })).toBeNull();
    expect(document.querySelector(".figure-error")).not.toBeNull();
  });

  it("keeps the figure caption at the end and exposes the alt only once", () => {
    renderPreview();
    fireEvent.click(screen.getByRole("button", { name: /thales-figure-all-kinds-draft/ }));

    const figure = screen.getByRole("figure", {
      name: "Points, droites, segments, cercle, polygone et courbe.",
    });
    const caption = figure.querySelector(":scope > figcaption");

    expect(caption).not.toBeNull();
    expect(figure.lastElementChild).toBe(caption);
    expect(figure.getAttribute("aria-label")).toBe(
      "Points, droites, segments, cercle, polygone et courbe.",
    );
    expect(figure.hasAttribute("aria-describedby")).toBe(false);
    expect(figure.querySelector(".figure-description")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("renders configured axes without sending labels to JessieCode", () => {
    const parseJessieCode = vi.spyOn(JXG.JessieCode.prototype, "parse");
    const compileJessieCode = vi.spyOn(JXG.JessieCode.prototype, "snippet");
    const axesResult = updateFigure(fixtureResult, (figure) => ({ ...figure, axes: true }));
    renderPreview(axesResult);
    fireEvent.click(screen.getByRole("button", { name: /thales-figure-all-kinds-draft/ }));

    expect(document.querySelector(".figure-board svg")).not.toBeNull();
    expect(document.querySelector(".figure-error")).toBeNull();
    expect(parseJessieCode).not.toHaveBeenCalled();
    expect(compileJessieCode).not.toHaveBeenCalled();
  });

  it("moves a draggable point with both the click controls and arrow keys", () => {
    const draggableFigureResult = updateFigure(fixtureResult, (figure) => ({
      ...figure,
      elements: figure.elements.map((element) =>
        element.id === "A" && element.kind === "point"
          ? { ...element, draggable: true }
          : element,
      ),
    }));
    renderPreview(draggableFigureResult);
    fireEvent.click(screen.getByRole("button", { name: /thales-figure-all-kinds-draft/ }));

    const moveRight = screen.getByRole("button", { name: "Déplacer A vers la droite" });
    fireEvent.click(moveRight);
    const liveRegion = document.querySelector(".figure-live") as HTMLElement;
    const clickPosition = liveRegion.textContent;
    fireEvent.keyDown(moveRight, { key: "ArrowUp" });

    expect(clickPosition).toContain("Le point A est en");
    expect(liveRegion.textContent).not.toBe(clickPosition);
  });

  it("keeps a non-draggable pointOn attached when its line moves", () => {
    const movableAnchorResult = updateFigure(fixtureResult, (figure) => ({
      ...figure,
      elements: figure.elements.map((element) =>
        element.id === "A" && element.kind === "point"
          ? { ...element, draggable: true }
          : element,
      ),
    }));
    renderPreview(movableAnchorResult);
    fireEvent.click(screen.getByRole("button", { name: /thales-figure-all-kinds-draft/ }));

    const dLabel = [...document.querySelectorAll(".figure-board svg text")].find(
      (node) => node.textContent === "D",
    );
    expect(dLabel).toBeDefined();
    const initialX = dLabel?.getAttribute("x");
    fireEvent.click(screen.getByRole("button", { name: "Déplacer A vers la droite" }));
    const nextX = dLabel?.getAttribute("x");

    expect(nextX).not.toBe(initialX);
  });

  it("contains invalid graph expressions to the figure preview", () => {
    const invalidFigureResult = updateFigure(fixtureResult, (figure) => ({
      ...figure,
      elements: figure.elements.map((element) =>
        element.kind === "functionGraph"
          ? { ...element, expr: "x + alert(1)" }
          : element,
      ),
    }));
    renderPreview(invalidFigureResult);
    fireEvent.click(screen.getByRole("button", { name: /thales-figure-all-kinds-draft/ }));

    expect(screen.getByRole("heading", { name: "Figure de démonstration" })).toBeDefined();
    expect(document.querySelector(".figure-error")?.textContent).toContain(
      "Cette figure ne peut pas être affichée.",
    );
    expect(screen.getByRole("button", { name: "Vérifier" })).toBeDefined();
  });

  it("does not send graph callbacks through JSXGraph JessieCode", () => {
    const parseJessieCode = vi.spyOn(JXG.JessieCode.prototype, "parse");
    const compileJessieCode = vi.spyOn(JXG.JessieCode.prototype, "snippet");
    renderPreview();
    fireEvent.click(screen.getByRole("button", { name: /thales-figure-all-kinds-draft/ }));

    expect(parseJessieCode).not.toHaveBeenCalled();
    expect(compileJessieCode).not.toHaveBeenCalled();
  });

  it("renders hostile figure text literally without creating active HTML", () => {
    if (!fixtureResult.valid) throw new Error("The content fixture must be valid.");
    const hostileLabel = '<img src=x onerror="window.__figureXss = true"><value>1+1</value>';
    const hostileResult = updateFigure(fixtureResult, (figure) => ({
      ...figure,
      elements: figure.elements.map((element) =>
        element.id === "A" && element.kind === "point"
          ? { ...element, label: hostileLabel }
          : element,
      ),
    }));
    delete (window as typeof window & { __figureXss?: boolean }).__figureXss;

    renderPreview(hostileResult);
    fireEvent.click(screen.getByRole("button", { name: /thales-figure-all-kinds-draft/ }));

    const figure = screen.getByRole("figure", {
      name: "Points, droites, segments, cercle, polygone et courbe.",
    });
    expect(figure.textContent).toContain(hostileLabel);
    expect(figure.querySelector("img, value")).toBeNull();
    expect((window as typeof window & { __figureXss?: boolean }).__figureXss).toBeUndefined();
  });

  it("releases the JSXGraph board when its preview unmounts", () => {
    const preview = renderPreview();
    fireEvent.click(screen.getByRole("button", { name: /thales-figure-all-kinds-draft/ }));
    const boardCount = Object.keys(JXG.boards as Record<string, unknown>).length;

    preview.unmount();

    expect(Object.keys(JXG.boards as Record<string, unknown>)).toHaveLength(boardCount - 1);
  });
});
