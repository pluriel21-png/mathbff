export { evaluateCheck, evaluateExpression, validateExpression } from "./expression.ts";
export {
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
} from "./guided-slots.ts";
export type {
  ExerciseLevel,
  GuidedSlotFeedback,
  GuidedStageState,
  RandomSource,
  StagePresentation,
  WholeExerciseExpertPresentation,
} from "./guided-slots.ts";
export type { ContentRepository } from "./ports.ts";
