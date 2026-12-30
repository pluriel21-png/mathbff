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
export { InMemoryAppUpdater } from "./in-memory-app-updater.ts";
export type { InMemoryAppUpdaterOptions } from "./in-memory-app-updater.ts";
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
  AppUpdater,
  AppUpdateCheckFailure,
  AppUpdateCheckResult,
  AppUpdateInstallFailure,
  AppUpdateInstallResult,
  ContentRepository,
} from "./ports.ts";
