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
export { InMemoryBackupFolderProbe } from "./in-memory-backup-folder-probe.ts";
export type { InMemoryBackupFolderProbeOptions } from "./in-memory-backup-folder-probe.ts";
export type {
  BackupFolderProbe,
  BackupFolderProbeFailure,
  BackupFolderProbeResult,
  ContentRepository,
} from "./ports.ts";
