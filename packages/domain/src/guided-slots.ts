type SlotInput = {
  id: string;
  accept: readonly string[];
  fixed?: string | undefined;
  hints: readonly [string, string, string];
  wide?: boolean | undefined;
};

type CardInput = { id: string; text: string };
type DistractorInput = CardInput & { diagnostic: string | readonly string[] };

type StageInput = {
  id: string;
  title: string;
  description: string;
  given?: string | undefined;
  solution: readonly string[];
  graphDescription?: string | undefined;
  edges?: readonly (readonly [string, string])[] | undefined;
  slots: readonly SlotInput[];
  cards: readonly CardInput[];
  distractors: readonly DistractorInput[];
  distractorCount?: number | undefined;
};

type ExerciseStatementInput = {
  title: string;
  text: string;
  known: readonly string[];
  goal: string;
};

type ExerciseInput = {
  id: string;
  statement: ExerciseStatementInput;
  figure?: unknown;
  stages: readonly StageInput[];
  solution: readonly string[];
};

type ExercisePresentationInput<
  TStatement extends ExerciseStatementInput,
  TFigure,
> = {
  id: string;
  statement: TStatement;
  figure?: TFigure | undefined;
};

export type ExerciseLevel = "easy" | "intermediate" | "expert";
export type RandomSource = () => number;

export type GuidedStageState = {
  level: "easy" | "intermediate";
  availableCardIds: string[];
  placements: Record<string, string | null>;
  hintCounts: Record<string, number>;
  checkResult: null | { wrongSlotIds: string[]; stale: boolean };
};

export type GuidedSlotFeedback = {
  hintCount: number;
  hints: string[];
  diagnostic?: string;
  canRequestHint: boolean;
};

export type StagePresentation<
  TStatement = ExerciseInput["statement"],
  TFigure = unknown,
  TSlot = SlotInput,
> =
  | {
      kind: "guided";
      level: "easy" | "intermediate";
      exerciseId: string;
      stageId: string;
      statement: TStatement;
      figure?: TFigure;
      title: string;
      description: string;
      given?: string;
      graphDescription?: string;
      edges?: readonly (readonly [string, string])[];
      slots: readonly TSlot[];
      cards: readonly CardInput[];
      state: GuidedStageState;
    }
  | {
      kind: "expert-stage";
      exerciseId: string;
      stageId: string;
      statement: TStatement;
      figure?: TFigure;
      question: { title: string; description: string; given?: string };
    };

export type WholeExerciseExpertPresentation<
  TStatement = ExerciseInput["statement"],
  TFigure = unknown,
> = {
  kind: "whole-expert";
  exerciseId: string;
  statement: TStatement;
  figure?: TFigure;
};

function shuffle<T>(values: readonly T[], randomSource: RandomSource): T[] {
  const shuffled = [...values];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const sample = randomSource();
    if (!Number.isFinite(sample) || sample < 0 || sample >= 1) {
      throw new RangeError("Random source must return a finite number in [0, 1).");
    }
    const otherIndex = Math.floor(sample * (index + 1));
    [shuffled[index], shuffled[otherIndex]] = [shuffled[otherIndex]!, shuffled[index]!];
  }
  return shuffled;
}

function hintKey(slotId: string, cardId: string | null): string {
  return `${slotId}|${cardId ?? "empty"}`;
}

function changedState(state: GuidedStageState, placements: Record<string, string | null>): GuidedStageState {
  return {
    ...state,
    placements,
    checkResult: state.checkResult
      ? { ...state.checkResult, stale: true }
      : null,
  };
}

export function presentGuidedStage<
  TStatement extends ExerciseStatementInput,
  TFigure,
  TStage extends StageInput,
>(
  exercise: ExercisePresentationInput<TStatement, TFigure>,
  stage: TStage,
  level: ExerciseLevel,
  randomSource: RandomSource,
): StagePresentation<
  TStatement,
  TFigure,
  TStage["slots"][number]
> {
  const base = {
    exerciseId: exercise.id,
    stageId: stage.id,
    statement: exercise.statement,
    ...(exercise.figure === undefined ? {} : { figure: exercise.figure }),
  };

  if (level === "expert") {
    return {
      kind: "expert-stage",
      ...base,
      question: {
        title: stage.title,
        description: stage.description,
        ...(stage.given === undefined ? {} : { given: stage.given }),
      },
    };
  }

  const distractorCount = stage.distractorCount ?? 3;
  const distractors = shuffle(stage.distractors, randomSource).slice(0, distractorCount);
  const cards = shuffle([...stage.cards, ...distractors], randomSource);
  const state: GuidedStageState = {
    level,
    availableCardIds: cards.map((card) => card.id),
    placements: Object.fromEntries(
      stage.slots.map((slot) => [
        slot.id,
        level === "easy" ? slot.fixed ?? null : null,
      ]),
    ),
    hintCounts: {},
    checkResult: null,
  };

  return {
    kind: "guided",
    level,
    ...base,
    title: stage.title,
    description: stage.description,
    ...(stage.given === undefined ? {} : { given: stage.given }),
    ...(stage.graphDescription === undefined
      ? {}
      : { graphDescription: stage.graphDescription }),
    ...(stage.edges === undefined ? {} : { edges: stage.edges }),
    slots: stage.slots,
    cards,
    state,
  };
}

export function presentWholeExerciseExpert<
  TStatement extends ExerciseStatementInput,
  TFigure,
>(
  exercise: ExercisePresentationInput<TStatement, TFigure>,
): WholeExerciseExpertPresentation<TStatement, TFigure> {
  return {
    kind: "whole-expert",
    exerciseId: exercise.id,
    statement: exercise.statement,
    ...(exercise.figure === undefined ? {} : { figure: exercise.figure }),
  };
}

export function placeCard<TStage extends StageInput>(
  stage: TStage,
  state: GuidedStageState,
  slotId: string,
  cardId: string,
): GuidedStageState {
  const target = stage.slots.find((slot) => slot.id === slotId);
  if (
    !target ||
    state.level === "easy" && target.fixed ||
    !state.availableCardIds.includes(cardId) ||
    state.placements[slotId] === cardId
  ) {
    return state;
  }

  const source = stage.slots.find((slot) => state.placements[slot.id] === cardId);
  if (state.level === "easy" && source?.fixed) return state;

  const placements = { ...state.placements };
  if (source) placements[source.id] = null;
  placements[slotId] = cardId;
  return changedState(state, placements);
}

export function removeCard<TStage extends StageInput>(
  stage: TStage,
  state: GuidedStageState,
  slotId: string,
): GuidedStageState {
  const slot = stage.slots.find((candidate) => candidate.id === slotId);
  if (
    !slot ||
    state.placements[slotId] === null ||
    state.placements[slotId] === undefined ||
    state.level === "easy" && slot.fixed
  ) {
    return state;
  }

  return changedState(state, { ...state.placements, [slotId]: null });
}

export function checkStage<TStage extends StageInput>(
  stage: TStage,
  state: GuidedStageState,
): GuidedStageState {
  const wrongSlotIds = stage.slots
    .filter((slot) => !slot.accept.includes(state.placements[slot.id] ?? ""))
    .map((slot) => slot.id);
  return {
    ...state,
    checkResult: { wrongSlotIds, stale: false },
  };
}

export function isStageValidated(state: GuidedStageState): boolean {
  return state.checkResult !== null &&
    !state.checkResult.stale &&
    state.checkResult.wrongSlotIds.length === 0;
}

export function requestHint<TStage extends StageInput>(
  stage: TStage,
  state: GuidedStageState,
  slotId: string,
): GuidedStageState {
  const checkResult = state.checkResult;
  if (
    !checkResult ||
    checkResult.stale ||
    !checkResult.wrongSlotIds.includes(slotId)
  ) {
    return state;
  }
  const slot = stage.slots.find((candidate) => candidate.id === slotId);
  if (!slot) return state;

  const cardId = state.placements[slotId] ?? null;
  const key = hintKey(slotId, cardId);
  const count = state.hintCounts[key] ?? 0;
  if (count >= slot.hints.length) return state;

  return {
    ...state,
    hintCounts: { ...state.hintCounts, [key]: count + 1 },
  };
}

export function getSlotFeedback<TStage extends StageInput>(
  stage: TStage,
  state: GuidedStageState,
  slotId: string,
): GuidedSlotFeedback | undefined {
  const checkResult = state.checkResult;
  if (
    !checkResult ||
    checkResult.stale ||
    !checkResult.wrongSlotIds.includes(slotId)
  ) {
    return undefined;
  }
  const slot = stage.slots.find((candidate) => candidate.id === slotId);
  if (!slot) return undefined;

  const cardId = state.placements[slotId] ?? null;
  const hintCount = state.hintCounts[hintKey(slotId, cardId)] ?? 0;
  const distractor = stage.distractors.find((candidate) => candidate.id === cardId);
  const diagnostic = distractor?.diagnostic;
  return {
    hintCount,
    hints: slot.hints.slice(0, hintCount),
    ...(diagnostic === undefined
      ? {}
      : {
          diagnostic: Array.isArray(diagnostic)
            ? diagnostic[Math.min(hintCount, diagnostic.length - 1)]!
            : diagnostic,
        }),
    canRequestHint: hintCount < slot.hints.length,
  };
}

export function getStageSolution<TStage extends StageInput>(
  stage: TStage,
): string[] {
  return [...stage.solution];
}

export function getExerciseSolution<TExercise extends ExerciseInput>(
  exercise: TExercise,
): string[] {
  return [...exercise.solution];
}
