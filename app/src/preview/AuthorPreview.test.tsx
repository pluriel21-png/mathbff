import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { InMemoryContentRepository } from "@mathbff/content";
import { validateContentDirectory } from "@mathbff/content/directory-validator";
import type { PreviewLoadResult } from "@mathbff/content/preview";
import type { GuidedSlotsExercise } from "@mathbff/content";
import AuthorPreview from "./AuthorPreview";

const fixtureResult = validateContentDirectory(
  path.resolve(process.cwd(), "packages/content/fixtures/thales"),
);

afterEach(() => {
  cleanup();
  sessionStorage.clear();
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
    expect(screen.getByRole("status").textContent).toContain("Sélection annulée.");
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

    const liveRegion = screen.getByRole("status");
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

  it("keeps a figure caption available to assistive technology", () => {
    renderPreview();

    const figure = screen.getByRole("figure", { name: "Aperçu de figure indisponible" });
    expect(figure.getAttribute("aria-describedby")).toContain("figure-placeholder-caption");
    expect(figure.textContent).toContain("Figure de démonstration.");
    expect(screen.queryByRole("img", { name: /Figure en attente de rendu/ })).toBeNull();
  });
});
