// @vitest-environment node

import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { GuidedSlotsExerciseSchema } from "@mathbff/content";
import {
  checkStage,
  getExerciseSolution,
  getSlotFeedback,
  getStageSolution,
  isStageValidated,
  placeCard,
  presentGuidedStage,
  presentWholeExerciseExpert,
  removeCard,
  requestHint,
  type GuidedStageState,
} from "../src/index.js";

const exercise = GuidedSlotsExerciseSchema.parse(
  JSON.parse(
    readFileSync(
      path.join(
        process.cwd(),
        "packages/content/fixtures/thales/exercises/3e-maths/thales-missing-length-1.json",
      ),
      "utf8",
    ),
  ),
);
const stage = exercise.stages[0]!;

function present(level: "easy" | "intermediate" | "expert", random = () => 0) {
  return presentGuidedStage(exercise, stage, level, random);
}

it("draws the configured distractor count, shuffles cards, and pre-places only easy fixed cards", () => {
  const easy = present("easy");
  expect(easy.kind).toBe("guided");
  if (easy.kind !== "guided") return;

  expect(easy.cards.map(({ id }) => id)).toEqual([
    "parallel",
    "thales",
    "ratio",
    "inverse",
    "perpendicular",
    "pythagoras",
    "wrong-ratio",
    "align",
  ]);
  expect(easy.state.placements.alignment).toBe("align");
  expect(easy.state.placements.parallel).toBeNull();

  const intermediate = present("intermediate");
  expect(intermediate.kind).toBe("guided");
  if (intermediate.kind !== "guided") return;
  expect(Object.values(intermediate.state.placements).every((cardId) => cardId === null)).toBe(
    true,
  );
});

it("shows only the stage question and relevant statement in expert mode", () => {
  const expert = present("expert");
  expect(expert.kind).toBe("expert-stage");
  if (expert.kind !== "expert-stage") return;
  expect(expert.statement).toEqual(exercise.statement);
  expect(expert.figure).toEqual(exercise.figure);
  expect(expert.question).toEqual({
    title: stage.title,
    description: stage.description,
  });
  expect(expert).not.toHaveProperty("cards");
  expect(expert).not.toHaveProperty("slots");
});

it("keeps a later stage's given block in its standalone expert question", () => {
  const stageWithGiven = { ...stage, given: "Déjà établi à l’étape précédente." };
  const expert = presentGuidedStage(exercise, stageWithGiven, "expert", () => 0);
  expect(expert.kind).toBe("expert-stage");
  if (expert.kind !== "expert-stage") return;

  expect(expert.question).toEqual({
    title: stage.title,
    description: stage.description,
    given: "Déjà établi à l’étape précédente.",
  });
  expect(expert).not.toHaveProperty("slots");
  expect(expert).not.toHaveProperty("cards");
});

it("keeps whole-exercise expert presentation separate from guided stages", () => {
  const whole = presentWholeExerciseExpert(exercise);
  expect(whole.kind).toBe("whole-expert");
  expect(whole.statement).toEqual(exercise.statement);
  expect(whole.figure).toEqual(exercise.figure);
  expect(whole).not.toHaveProperty("slots");
  expect(whole).not.toHaveProperty("cards");
  expect(getExerciseSolution(exercise)).toEqual(exercise.solution);
});

it("locks fixed cards in easy mode and moves a card without duplicating it", () => {
  const easy = present("easy");
  if (easy.kind !== "guided") return;
  const fixed = removeCard(stage, easy.state, "alignment");
  expect(fixed.placements.alignment).toBe("align");
  const movedFixed = placeCard(stage, easy.state, "parallel", "align");
  expect(movedFixed.placements).toEqual(easy.state.placements);
  const replacedFixed = placeCard(stage, easy.state, "alignment", "parallel");
  expect(replacedFixed.placements).toEqual(easy.state.placements);

  const intermediate = present("intermediate");
  if (intermediate.kind !== "guided") return;
  const firstMove = placeCard(stage, intermediate.state, "parallel", "pythagoras");
  const secondMove = placeCard(stage, firstMove, "theorem", "pythagoras");

  expect(firstMove.placements.parallel).toBe("pythagoras");
  expect(secondMove.placements.parallel).toBeNull();
  expect(secondMove.placements.theorem).toBe("pythagoras");
  expect(Object.values(secondMove.placements).filter((id) => id === "pythagoras")).toHaveLength(
    1,
  );
});

it("reports every wrong or empty slot and validates only when every slot is accepted", () => {
  const initial = present("intermediate");
  if (initial.kind !== "guided") return;
  const emptyCheck = checkStage(stage, initial.state);
  expect(emptyCheck.checkResult).not.toBeNull();
  if (!emptyCheck.checkResult) return;
  expect(emptyCheck.checkResult.wrongSlotIds).toEqual([
    "alignment",
    "parallel",
    "theorem",
    "ratio",
  ]);
  expect(isStageValidated(emptyCheck)).toBe(false);

  let completed: GuidedStageState = initial.state;
  for (const slot of stage.slots) {
    completed = placeCard(stage, completed, slot.id, slot.accept[0]!);
  }
  const checked = checkStage(stage, completed);
  expect(checked.checkResult).toEqual({ wrongSlotIds: [], stale: false });
  expect(isStageValidated(checked)).toBe(true);
});

it("accepts any configured alternative card for a slot", () => {
  const initial = present("intermediate");
  if (initial.kind !== "guided") return;

  let completed = initial.state;
  for (const slot of stage.slots) {
    const acceptedCard = slot.id === "ratio" ? "inverse" : slot.accept[0]!;
    completed = placeCard(stage, completed, slot.id, acceptedCard);
  }

  const checked = checkStage(stage, completed);
  expect(checked.checkResult).toEqual({ wrongSlotIds: [], stale: false });
  expect(isStageValidated(checked)).toBe(true);
});

it("shows a distractor diagnostic on check and advances it with that slot's hints", () => {
  const progressiveExercise = GuidedSlotsExerciseSchema.parse({
    ...exercise,
    stages: [
      {
        ...stage,
        distractors: stage.distractors.map((distractor) =>
          distractor.id === "pythagoras"
            ? { ...distractor, diagnostic: ["Observe.", "Compare.", "Conclude."] }
            : distractor,
        ),
      },
    ],
  });
  const progressiveStage = progressiveExercise.stages[0]!;
  const presentation = presentGuidedStage(
    progressiveExercise,
    progressiveStage,
    "intermediate",
    () => 0,
  );
  if (presentation.kind !== "guided") return;
  const placed = placeCard(
    progressiveStage,
    presentation.state,
    "theorem",
    "pythagoras",
  );
  let checked = checkStage(progressiveStage, placed);
  expect(getSlotFeedback(progressiveStage, checked, "theorem")?.diagnostic).toBe(
    "Observe.",
  );

  for (const diagnostic of ["Compare.", "Conclude.", "Conclude."]) {
    checked = requestHint(progressiveStage, checked, "theorem");
    expect(getSlotFeedback(progressiveStage, checked, "theorem")?.diagnostic).toBe(
      diagnostic,
    );
  }
  expect(getSlotFeedback(progressiveStage, checked, "theorem")?.hintCount).toBe(3);
});

it("marks a check stale after placement changes and hides its feedback until rechecked", () => {
  const presentation = present("intermediate");
  if (presentation.kind !== "guided") return;
  const placed = placeCard(stage, presentation.state, "theorem", "pythagoras");
  const checked = checkStage(stage, placed);
  const changed = placeCard(stage, checked, "theorem", "thales");
  expect(changed.checkResult).not.toBeNull();
  if (!changed.checkResult) return;

  expect(changed.checkResult.stale).toBe(true);
  expect(isStageValidated(changed)).toBe(false);
  expect(getSlotFeedback(stage, changed, "theorem")).toBeUndefined();
  const rechecked = checkStage(stage, changed);
  expect(rechecked.checkResult).toEqual({
    wrongSlotIds: ["alignment", "parallel", "ratio"],
    stale: false,
  });
});

it("removes a placed card and returns an independent stage solution", () => {
  const presentation = present("intermediate");
  if (presentation.kind !== "guided") return;
  const placed = placeCard(stage, presentation.state, "theorem", "thales");
  const removed = removeCard(stage, placed, "theorem");
  expect(removed.placements.theorem).toBeNull();
  expect(presentation.state.placements.theorem).toBeNull();
  expect(getStageSolution(stage)).toEqual(stage.solution);
});
