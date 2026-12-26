import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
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
} from "@mathbff/domain";
import type {
  ExerciseLevel,
  GuidedStageState,
  RandomSource,
  StagePresentation,
} from "@mathbff/domain";
import type { ContentListItem, GuidedSlotsExercise } from "@mathbff/content";
import type { PreviewLoadResult } from "@mathbff/content/preview";
import type { ContentRepository } from "@mathbff/domain";
import FigureRenderer from "./FigureRenderer";
import RichText from "./RichText";

type AuthorPreviewProps = {
  loadResult: PreviewLoadResult;
  repository: ContentRepository<ContentListItem, GuidedSlotsExercise> | null;
  randomSource: RandomSource;
};

type ExpertPresentationMode = "whole" | "question";
type StageViewMap = Record<string, StagePresentation>;
type SavedPreviewState = {
  selectedId?: string;
  level?: ExerciseLevel;
  expertMode?: ExpertPresentationMode;
};

const previewStateKey = "mathbff-author-preview-state";

const levelOptions: { value: ExerciseLevel; label: string }[] = [
  { value: "easy", label: "Facile" },
  { value: "intermediate", label: "Intermédiaire" },
  { value: "expert", label: "Expert" },
];

const statusLabels = {
  draft: "brouillon",
  published: "publié",
  retired: "retiré",
} as const;

function readSavedPreviewState(): SavedPreviewState {
  try {
    const saved: unknown = JSON.parse(
      window.sessionStorage.getItem(previewStateKey) ?? "null",
    );
    if (typeof saved !== "object" || saved === null) return {};
    const state = saved as Record<string, unknown>;
    return {
      ...(typeof state.selectedId === "string" ? { selectedId: state.selectedId } : {}),
      ...(levelOptions.some((option) => option.value === state.level)
        ? { level: state.level as ExerciseLevel }
        : {}),
      ...(state.expertMode === "whole" || state.expertMode === "question"
        ? { expertMode: state.expertMode }
        : {}),
    };
  } catch {
    return {};
  }
}

function savePreviewState(
  selectedId: string,
  level: ExerciseLevel,
  expertMode: ExpertPresentationMode,
): void {
  try {
    window.sessionStorage.setItem(
      previewStateKey,
      JSON.stringify({ selectedId, level, expertMode }),
    );
  } catch {
    // The preview remains usable when browser storage is unavailable.
  }
}

function isExerciseItem(item: ContentListItem): item is Extract<ContentListItem, { type: "exercise" }> {
  return item.type === "exercise";
}

function createStageViews(
  exercise: GuidedSlotsExercise,
  level: ExerciseLevel,
  randomSource: RandomSource,
): StageViewMap {
  return Object.fromEntries(
    exercise.stages.map((stage) => [
      stage.id,
      presentGuidedStage(exercise, stage, level, randomSource),
    ]),
  );
}

type ParsedError = {
  file: string;
  item: string;
  field: string;
  message: string;
  fix: string;
};

function parseErrorLocation(
  message: string | undefined,
  diagnostic: PreviewLoadResult["diagnostics"][number] | undefined,
): ParsedError {
  const firstLine = message?.split(/\r?\n/, 1)[0] ?? "";
  const match = firstLine.match(/^(.*?)\s+(?:item "[^"]*"\s+)?field "[^"]*":/);
  return {
    file: match?.[1] || "contenu",
    item: diagnostic?.entityId || "contenu",
    field: diagnostic?.field || "validation",
    message: diagnostic?.message || "erreur de validation",
    fix: diagnostic?.fix || "corrige les erreurs indiquées dans le fichier.",
  };
}

function ValidationErrors({ result }: { result: PreviewLoadResult }) {
  const rows = result.errors.map((displayMessage, index) => ({
    ...parseErrorLocation(displayMessage, result.diagnostics[index]),
    displayMessage,
  }));

  return (
    <main className="validation-page">
      <section className="validation-card" aria-labelledby="validation-title">
        <p className="eyebrow">Vérification du contenu</p>
        <h1 id="validation-title">Le contenu doit être corrigé</h1>
        <p>
          L’aperçu reste fermé tant que les fichiers ne sont pas valides. Corrige les
          éléments ci-dessous : la page se rechargera après la modification.
        </p>
        <ol className="validation-list">
          {rows.map((error, index) => (
            <li key={`${error.file}-${error.item}-${error.field}-${index}`}>
              <dl>
                <div>
                  <dt>Fichier</dt>
                  <dd>{error.file}</dd>
                </div>
                <div>
                  <dt>Élément</dt>
                  <dd>{error.item}</dd>
                </div>
                <div>
                  <dt>Champ</dt>
                  <dd>{error.field}</dd>
                </div>
                <div>
                  <dt>Correction</dt>
                  <dd>{error.fix}</dd>
                </div>
                <div>
                  <dt>Message</dt>
                  <dd>{error.message}</dd>
                </div>
              </dl>
              <p className="validation-message">{error.displayMessage}</p>
            </li>
          ))}
        </ol>
      </section>
    </main>
  );
}

function FigureView({ exercise }: { exercise: GuidedSlotsExercise }) {
  return exercise.figure
    ? <FigureRenderer key={exercise.id} figure={exercise.figure} />
    : null;
}

function ExerciseStatement({ exercise }: { exercise: GuidedSlotsExercise }) {
  return (
    <section className="statement-card" aria-labelledby="statement-title">
      <p className="eyebrow">Énoncé</p>
      <h2 id="statement-title">
        <RichText value={exercise.statement.title} />
      </h2>
      <p className="rich-text">
        <RichText value={exercise.statement.text} />
      </p>
      {exercise.statement.known.length > 0 && (
        <ul className="known-values" aria-label="Données connues">
          {exercise.statement.known.map((value, index) => (
            <li key={`${index}-${value}`}>
              <RichText value={value} />
            </li>
          ))}
        </ul>
      )}
      <p className="goal">
        <strong>Objectif :</strong> <RichText value={exercise.statement.goal} />
      </p>
      <FigureView exercise={exercise} />
    </section>
  );
}

function GivenBlock({ value }: { value: string }) {
  return (
    <aside className="given-block">
      <strong>Ce qui est déjà établi :</strong> <RichText value={value} />
    </aside>
  );
}

function Confirmation({
  onConfirm,
  onCancel,
}: {
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <section className="solution-confirmation" aria-label="Confirmation de la solution">
      <p>Cette solution dévoile le résultat et une démarche possible. L’afficher ?</p>
      <div className="button-row">
        <button
          id="confirm-solution"
          className="button button-primary"
          type="button"
          onClick={onConfirm}
        >
          Afficher la solution
        </button>
        <button className="button button-secondary" type="button" onClick={onCancel}>
          Continuer à chercher
        </button>
      </div>
    </section>
  );
}

function SolutionPanel({
  steps,
  onClose,
}: {
  steps: readonly string[];
  onClose: () => void;
}) {
  return (
    <section className="solution-panel" aria-labelledby="solution-title" aria-live="polite">
      <div className="panel-heading">
        <h3 id="solution-title" tabIndex={-1}>Une solution possible</h3>
        <button className="text-button" type="button" onClick={onClose}>
          Fermer la solution
        </button>
      </div>
      <ol>
        {steps.map((step, index) => (
          <li key={`${index}-${step}`}>
            <RichText value={step} />
          </li>
        ))}
      </ol>
      <p>Une autre démarche peut aussi être correcte.</p>
    </section>
  );
}

function ExpertPrompt() {
  return (
    <section className="paper-prompt">
      <span className="paper-icon" aria-hidden="true">
        ✎
      </span>
      <h3>À toi de jouer, sur une feuille.</h3>
      <p>
          Écris ta démarche et tes calculs, puis compare avec la réponse.
      </p>
      <p className="muted">
        Écrire n’est pas obligatoire et rien n’est corrigé automatiquement.
      </p>
    </section>
  );
}

function StageNavigation({
  exercise,
  stageIndex,
  onNavigate,
}: {
  exercise: GuidedSlotsExercise;
  stageIndex: number;
  onNavigate: (index: number) => void;
}) {
  if (exercise.stages.length <= 1) return null;

  return (
    <nav className="stage-navigation" aria-label="Étapes de l’exercice">
      <ol>
        {exercise.stages.map((stage, index) => (
          <li key={stage.id}>
            <button
              type="button"
              aria-current={index === stageIndex ? "step" : undefined}
              onClick={() => onNavigate(index)}
            >
              <span>Étape {index + 1}</span>
              <RichText value={stage.title} />
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

function SlotCard({
  exercise,
  stageIndex,
  presentation,
  selectedSlotId,
  selectedCardId,
  onSelect,
  onHint,
  onRemove,
}: {
  exercise: GuidedSlotsExercise;
  stageIndex: number;
  presentation: Extract<StagePresentation, { kind: "guided" }>;
  selectedSlotId: string | null;
  selectedCardId: string | null;
  onSelect: (slotId: string) => void;
  onHint: (slotId: string) => void;
  onRemove: (slotId: string) => void;
}) {
  const stage = exercise.stages[stageIndex]!;
  const wrongSlotIds = presentation.state.checkResult?.wrongSlotIds ?? [];
  const isChecked = presentation.state.checkResult !== null &&
    !presentation.state.checkResult.stale;

  return (
    <div className="slots-grid">
      {stage.slots.map((slot) => {
        const slotLabelId = `slot-label-${exercise.id}-${stage.id}-${slot.id}`;
        const slotValueId = `slot-value-${exercise.id}-${stage.id}-${slot.id}`;
        const slotTargetId = `slot-target-${exercise.id}-${stage.id}-${slot.id}`;
        const cardId = presentation.state.placements[slot.id] ?? null;
        const card = presentation.cards.find((candidate) => candidate.id === cardId) ??
          stage.cards.find((candidate) => candidate.id === cardId) ??
          stage.distractors.find((candidate) => candidate.id === cardId);
        const feedback = getSlotFeedback(stage, presentation.state, slot.id);
        const checked = isChecked;
        const correct = checked && !wrongSlotIds.includes(slot.id);
        const fixed = presentation.state.level === "easy" && slot.fixed !== undefined;

        return (
          <article
            className={[
              "slot-card",
              slot.wide ? "slot-wide" : "",
              fixed ? "slot-fixed" : "",
              selectedSlotId === slot.id ? "slot-selected" : "",
              checked && !correct ? "slot-wrong" : "",
              correct ? "slot-correct" : "",
            ].filter(Boolean).join(" ")}
            key={slot.id}
          >
            <div className="slot-title-row">
              <span
                className="visually-hidden"
                id={`${slotLabelId}-prefix`}
              >
                Emplacement :
              </span>
              <h4 id={slotLabelId}>
                <RichText value={slot.label} />
              </h4>
              {fixed && <span className="slot-state">Déjà posée · non retirable</span>}
              {checked && !correct && <span className="slot-state">✕ À revoir</span>}
              {correct && <span className="slot-state">✓ Correct</span>}
              {!fixed && cardId && (
                <button
                  className="text-button remove-card"
                  type="button"
                  onClick={() => onRemove(slot.id)}
                  aria-labelledby={`${slotLabelId}-remove-prefix ${slotLabelId}`}
                >
                  <span className="visually-hidden" id={`${slotLabelId}-remove-prefix`}>
                    Retirer la carte de
                  </span>
                  Retirer
                </button>
              )}
            </div>
            <button
              id={slotTargetId}
              className={`slot-target${card ? "" : " slot-empty"}`}
              type="button"
              onClick={() => onSelect(slot.id)}
              aria-pressed={selectedSlotId === slot.id}
              aria-labelledby={`${slotLabelId}-prefix ${slotLabelId}`}
              aria-describedby={slotValueId}
              disabled={fixed}
            >
              {card ? (
                <span id={slotValueId} className="rich-text">
                  <RichText value={card.text} />
                </span>
              ) : (
                <span id={slotValueId}>
                  {selectedCardId ? "Carte choisie : sélectionne cet emplacement" : "Emplacement vide"}
                </span>
              )}
            </button>
            {checked && !correct && (
              <div className="slot-feedback">
                {feedback?.diagnostic ? (
                  <p className="diagnostic">
                    <strong>À examiner :</strong> <RichText value={feedback.diagnostic} />
                  </p>
                ) : !card ? (
                  <p className="diagnostic">Aucune carte n’est placée pour cet emplacement.</p>
                ) : (
                  <p className="diagnostic">Cette carte ne correspond pas à cet emplacement.</p>
                )}
                {feedback?.hints.map((hint, index) => (
                  <p className="hint-text" key={`${index}-${hint}`}>
                    <strong>Indice {index + 1} :</strong> <RichText value={hint} />
                  </p>
                ))}
                {feedback?.canRequestHint && (
                  <button
                    className="button button-hint"
                    type="button"
                    onClick={() => onHint(slot.id)}
                  >
                    Voir l’indice {feedback.hintCount + 1}/3
                  </button>
                )}
              </div>
            )}
          </article>
        );
      })}
      {isChecked && isStageValidated(presentation.state) && (
        <p className="feedback-success" role="status" aria-live="polite">
          ✓ Étape validée : tous les emplacements contiennent une carte acceptable.
        </p>
      )}
    </div>
  );
}

function GuidedWork({
  exercise,
  stageIndex,
  presentation,
  selectedSlotId,
  selectedCardId,
  onSelectSlot,
  onSelectCard,
  onRemoveCard,
  onCheck,
  onHint,
  onShowSolution,
  showSolution,
  confirmSolution,
  solution,
  onConfirmSolution,
  onCancelSolution,
  onCloseSolution,
  liveMessage,
}: {
  exercise: GuidedSlotsExercise;
  stageIndex: number;
  presentation: Extract<StagePresentation, { kind: "guided" }>;
  selectedSlotId: string | null;
  selectedCardId: string | null;
  onSelectSlot: (slotId: string) => void;
  onSelectCard: (cardId: string) => void;
  onRemoveCard: (slotId: string) => void;
  onCheck: () => void;
  onHint: (slotId: string) => void;
  onShowSolution: () => void;
  showSolution: boolean;
  confirmSolution: boolean;
  solution: readonly string[];
  onConfirmSolution: () => void;
  onCancelSolution: () => void;
  onCloseSolution: () => void;
  liveMessage: string;
}) {
  const stage = exercise.stages[stageIndex]!;
  const placedCards = new Set(Object.values(presentation.state.placements).filter(
    (cardId): cardId is string => cardId !== null,
  ));
  const lockedCardIds = new Set(
    stage.slots
      .filter((slot) => presentation.state.level === "easy" && slot.fixed !== undefined)
      .map((slot) => slot.fixed!),
  );
  const result = presentation.state.checkResult;

  return (
    <>
      <div className="work-heading">
        <div>
          <p className="eyebrow">Ton travail</p>
          <h2><RichText value={stage.title} /></h2>
          <p className="rich-text">
            <RichText value={stage.description} />
          </p>
        </div>
      </div>
      {stage.given && <GivenBlock value={stage.given} />}
      {stage.graphDescription && (
        <p className="graph-description">
          <strong>Relations entre les idées :</strong>{" "}
          <RichText value={stage.graphDescription} />
        </p>
      )}
      <div className="guided-work">
        <section className="slots-panel" aria-labelledby="slots-title">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">Les emplacements</p>
              <h3 id="slots-title">Construis ton raisonnement</h3>
            </div>
            <span aria-hidden="true">✳</span>
          </div>
          <SlotCard
            exercise={exercise}
            stageIndex={stageIndex}
            presentation={presentation}
            selectedSlotId={selectedSlotId}
            selectedCardId={selectedCardId}
            onSelect={onSelectSlot}
            onHint={onHint}
            onRemove={onRemoveCard}
          />
          {(selectedSlotId || selectedCardId) && (
            <button
              className="text-button cancel-selection"
              type="button"
              onClick={() => onSelectSlot("")}
            >
              Annuler la sélection
            </button>
          )}
          {selectedCardId && (
            <p className="selection-notice" role="status" aria-live="polite">
              Carte sélectionnée. Choisis un emplacement.
            </p>
          )}
          {result?.stale && (
            <p className="stale-notice" role="status" aria-live="polite">
              Le résultat précédent n’est plus à jour. Vérifie à nouveau.
            </p>
          )}
          <p className="live-feedback" role="status" aria-live="polite">
            {liveMessage}
          </p>
          <div className="button-row guided-actions">
            <button className="button button-primary" type="button" onClick={onCheck}>
              Vérifier
            </button>
            <button
              id="solution-request"
              className="button button-secondary"
              type="button"
              onClick={onShowSolution}
            >
              Voir la solution
            </button>
          </div>
          <p className="paper-advice">
            Avant d’ouvrir une solution, tu peux écrire ton raisonnement sur une feuille.
          </p>
          {confirmSolution && !showSolution && (
            <Confirmation onConfirm={onConfirmSolution} onCancel={onCancelSolution} />
          )}
          {showSolution && (
            <>
              <SolutionPanel steps={solution} onClose={onCloseSolution} />
              <p className="solution-work-notice">La solution ne modifie pas tes cartes.</p>
            </>
          )}
        </section>
        <section className="card-bank" aria-labelledby="cards-title">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">La banque de cartes</p>
              <h3 id="cards-title">Choisis une carte</h3>
            </div>
            <span aria-hidden="true">✳</span>
          </div>
          <p>Certaines cartes ne servent pas. Une carte peut être posée à un seul endroit.</p>
          <ul>
            {presentation.cards.map((card) => {
              const isPlaced = placedCards.has(card.id);
              const isLocked = lockedCardIds.has(card.id);
              return (
                <li key={card.id}>
                  <button
                    className={`bank-card${isPlaced ? " bank-card-placed" : ""}${selectedCardId === card.id ? " bank-card-selected" : ""}`}
                    type="button"
                    aria-pressed={selectedCardId === card.id}
                    disabled={isLocked}
                    onClick={() => onSelectCard(card.id)}
                  >
                    <span className="rich-text">
                      <RichText value={card.text} />
                    </span>
                    <span className="bank-card-state">
                      {isLocked ? "fixée" : isPlaced ? "posée" : "choisir"}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
      {result && !result.stale && !isStageValidated(presentation.state) && (
        <p className="feedback-summary" role="status" aria-live="polite">
          {result.wrongSlotIds.length} emplacement
          {result.wrongSlotIds.length === 1 ? "" : "s"} à revoir. Tes cartes restent en place.
        </p>
      )}
    </>
  );
}

function ExpertWork({
  exercise,
  stage,
  wholeExercise,
  showSolution,
  confirmSolution,
  onRequestSolution,
  onConfirmSolution,
  onCancelSolution,
  onCloseSolution,
}: {
  exercise: GuidedSlotsExercise;
  stage: GuidedSlotsExercise["stages"][number] | undefined;
  wholeExercise: boolean;
  showSolution: boolean;
  confirmSolution: boolean;
  onRequestSolution: () => void;
  onConfirmSolution: () => void;
  onCancelSolution: () => void;
  onCloseSolution: () => void;
}) {
  const wholePresentation = presentWholeExerciseExpert(exercise);
  const title = wholeExercise
    ? "Exercice complet"
    : stage?.title ?? "Question";
  const prompt = wholeExercise
    ? wholePresentation.statement.goal
    : stage?.description ?? "";
  const given = wholeExercise ? undefined : stage?.given;
  const solution = wholeExercise
    ? getExerciseSolution(exercise)
    : stage
      ? getStageSolution(stage)
      : [];

  return (
    <section className="expert-work" aria-labelledby="player-title">
      <p className="eyebrow">À toi de jouer</p>
      <h2 id="player-title"><RichText value={title} /></h2>
      <p className="stage-question rich-text"><RichText value={prompt} /></p>
      {given && <GivenBlock value={given} />}
      <ExpertPrompt />
      {confirmSolution && !showSolution && (
        <Confirmation onConfirm={onConfirmSolution} onCancel={onCancelSolution} />
      )}
      {!showSolution && !confirmSolution && (
        <button
          id="solution-request"
          className="button button-primary reveal-button"
          type="button"
          onClick={onRequestSolution}
        >
          Voir la solution
        </button>
      )}
      {showSolution && <SolutionPanel steps={solution} onClose={onCloseSolution} />}
      {showSolution && (
        <p className="solution-work-notice">
          La solution ne modifie pas ton travail.
        </p>
      )}
    </section>
  );
}

function GuidedPlayer({
  exercise,
  level,
  expertMode,
  randomSource,
}: {
  exercise: GuidedSlotsExercise;
  level: ExerciseLevel;
  expertMode: ExpertPresentationMode;
  randomSource: RandomSource;
}) {
  const [stageIndex, setStageIndex] = useState(0);
  const [stageViews, setStageViews] = useState<StageViewMap>(() =>
    createStageViews(exercise, level, randomSource),
  );
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [confirmSolution, setConfirmSolution] = useState(false);
  const [showSolution, setShowSolution] = useState(false);
  const [liveMessage, setLiveMessage] = useState("");
  const focusTargetAfterRemoval = useRef<string | null>(null);
  const focusTargetAfterSolution = useRef<string | null>(null);
  const stage = exercise.stages[stageIndex];
  const currentStageId = stage?.id;
  const presentation = stage ? stageViews[stage.id] : undefined;
  const guidedPresentation = presentation?.kind === "guided" ? presentation : undefined;
  const isExpertWhole = level === "expert" && expertMode === "whole";

  useLayoutEffect(() => {
    const targetId = focusTargetAfterRemoval.current;
    if (!targetId) return;
    document.getElementById(targetId)?.focus();
    focusTargetAfterRemoval.current = null;
  }, [stageViews]);

  useLayoutEffect(() => {
    const targetId = focusTargetAfterSolution.current;
    if (!targetId) return;
    document.getElementById(targetId)?.focus();
    focusTargetAfterSolution.current = null;
  }, [showSolution, confirmSolution]);

  function updateGuided(
    update: (stageState: GuidedStageState, currentStage: GuidedSlotsExercise["stages"][number]) => GuidedStageState,
  ) {
    if (!stage || !guidedPresentation) return;
    const nextState = update(guidedPresentation.state, stage);
    setStageViews((previous) => ({
      ...previous,
      [stage.id]: { ...guidedPresentation, state: nextState },
    }));
  }

  function selectSlot(slotId: string) {
    if (slotId === "") {
      setSelectedSlotId(null);
      setSelectedCardId(null);
      setLiveMessage("Sélection annulée.");
      return;
    }
    if (selectedCardId) {
      updateGuided((state, currentStage) =>
        placeCard(currentStage, state, slotId, selectedCardId),
      );
      setSelectedCardId(null);
      setSelectedSlotId(null);
      setLiveMessage("Carte placée.");
      return;
    }
    setSelectedSlotId(slotId);
    setLiveMessage("Emplacement choisi. Choisis une carte dans la banque.");
  }

  function selectCard(cardId: string) {
    if (selectedSlotId) {
      updateGuided((state, currentStage) =>
        placeCard(currentStage, state, selectedSlotId, cardId),
      );
      setSelectedSlotId(null);
      setSelectedCardId(null);
      setLiveMessage("Carte placée.");
      return;
    }
    setSelectedCardId(cardId);
    setLiveMessage("Carte choisie. Sélectionne un emplacement.");
  }

  function onHint(slotId: string) {
    updateGuided((state, currentStage) => requestHint(currentStage, state, slotId));
    const feedback = guidedPresentation && stage
      ? getSlotFeedback(stage, guidedPresentation.state, slotId)
      : undefined;
    setLiveMessage(
      feedback?.canRequestHint
        ? `Indice ${feedback.hintCount + 1} affiché.`
        : "Dernier indice affiché.",
    );
  }

  function navigateToStage(index: number) {
    setStageIndex(index);
    setSelectedCardId(null);
    setSelectedSlotId(null);
    setConfirmSolution(false);
    setShowSolution(false);
    setLiveMessage("");
  }

  function checkCurrentStage() {
    if (!stage || !guidedPresentation) return;
    const result = checkStage(stage, guidedPresentation.state);
    setStageViews((previous) => ({
      ...previous,
      [stage.id]: { ...guidedPresentation, state: result },
    }));
    const missing = result.checkResult?.wrongSlotIds.length ?? 0;
    setLiveMessage(
      missing === 0
        ? "Vérification terminée : tous les emplacements sont corrects."
        : `Vérification terminée : ${missing} emplacement${missing === 1 ? "" : "s"} à revoir.`,
    );
  }

  function requestSolution() {
    focusTargetAfterSolution.current = "confirm-solution";
    setConfirmSolution(true);
    setLiveMessage("Confirmation : la solution dévoile le résultat.");
  }

  function confirmSolutionReveal() {
    focusTargetAfterSolution.current = "solution-title";
    setConfirmSolution(false);
    setShowSolution(true);
    setLiveMessage("Solution affichée. Ton travail reste inchangé.");
  }

  function closeSolution() {
    focusTargetAfterSolution.current = "solution-request";
    setShowSolution(false);
    setConfirmSolution(false);
    setLiveMessage("Solution fermée. Ton travail reste inchangé.");
  }

  return (
    <div className="exercise-preview">
      <ExerciseStatement exercise={exercise} />
      <section className="player-panel" aria-label="Lecteur de l’exercice">
        {level === "expert" && (
          <p className="visually-hidden" role="status" aria-live="polite">
            {liveMessage}
          </p>
        )}
        {!isExpertWhole && (
          <StageNavigation
            exercise={exercise}
            stageIndex={stageIndex}
            onNavigate={navigateToStage}
          />
        )}
        {guidedPresentation && (
          <GuidedWork
            exercise={exercise}
            stageIndex={stageIndex}
            presentation={guidedPresentation}
            selectedSlotId={selectedSlotId}
            selectedCardId={selectedCardId}
            onSelectSlot={selectSlot}
            onSelectCard={selectCard}
            onRemoveCard={(slotId) => {
              if (!currentStageId) return;
              focusTargetAfterRemoval.current =
                `slot-target-${exercise.id}-${currentStageId}-${slotId}`;
              updateGuided((state, currentStage) => removeCard(currentStage, state, slotId));
              setLiveMessage("Carte retirée et remise dans la banque.");
            }}
            onCheck={checkCurrentStage}
            onHint={onHint}
            onShowSolution={requestSolution}
            showSolution={showSolution}
            confirmSolution={confirmSolution}
            solution={getStageSolution(stage!)}
            onConfirmSolution={confirmSolutionReveal}
            onCancelSolution={() => {
              focusTargetAfterSolution.current = "solution-request";
              setConfirmSolution(false);
              setLiveMessage("La solution reste fermée.");
            }}
            onCloseSolution={closeSolution}
            liveMessage={liveMessage}
          />
        )}
        {level === "expert" && (
          <ExpertWork
            exercise={exercise}
            stage={stage}
            wholeExercise={isExpertWhole}
            showSolution={showSolution}
            confirmSolution={confirmSolution}
            onRequestSolution={requestSolution}
            onConfirmSolution={confirmSolutionReveal}
            onCancelSolution={() => {
              focusTargetAfterSolution.current = "solution-request";
              setConfirmSolution(false);
              setLiveMessage("La solution reste fermée.");
            }}
            onCloseSolution={closeSolution}
          />
        )}
      </section>
    </div>
  );
}

export default function AuthorPreview({
  loadResult,
  repository,
  randomSource,
}: AuthorPreviewProps) {
  const exercises = useMemo(
    () => repository?.listItems().filter(isExerciseItem) ?? [],
    [repository],
  );
  const [selectedId, setSelectedId] = useState(
    () => readSavedPreviewState().selectedId ?? exercises[0]?.id ?? "",
  );
  const [level, setLevel] = useState<ExerciseLevel>(
    () => readSavedPreviewState().level ?? "easy",
  );
  const [expertMode, setExpertMode] = useState<ExpertPresentationMode>(
    () => readSavedPreviewState().expertMode ?? "whole",
  );

  useEffect(() => {
    if (!loadResult.valid || !repository) return;
    if (selectedId && exercises.some((item) => item.id === selectedId)) return;
    setSelectedId(exercises[0]?.id ?? "");
  }, [exercises, loadResult.valid, repository, selectedId]);

  useEffect(() => {
    if (!loadResult.valid || !repository) return;
    savePreviewState(selectedId, level, expertMode);
  }, [expertMode, level, loadResult.valid, repository, selectedId]);

  if (!loadResult.valid || !repository) return <ValidationErrors result={loadResult} />;

  const selectedExercise = repository.getExercise(selectedId) ?? repository.getExercise(exercises[0]?.id ?? "");

  return (
    <div className="preview-shell">
      <header className="preview-header">
        <div className="preview-brand">
          <span className="brand-mark" aria-hidden="true">✳</span>
          <div>
            <h1>Aperçu auteur</h1>
            <p>Prévisualisation locale des fichiers de travail</p>
          </div>
        </div>
        <div className="preview-settings">
          <div className="level-switch" role="group" aria-labelledby="level-switch-title">
            <span id="level-switch-title">Niveau simulé</span>
            {levelOptions.map((option) => (
              <button
                key={option.value}
                className={`button switch-button${level === option.value ? " is-active" : ""}`}
                type="button"
                aria-pressed={level === option.value}
                onClick={() => setLevel(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>
          {level === "expert" && (
            <div className="expert-switch" role="group" aria-label="Présentation experte">
              <button
                className="button switch-button"
                type="button"
                aria-pressed={expertMode === "whole"}
                onClick={() => setExpertMode("whole")}
              >
                Exercice complet
              </button>
              <button
                className="button switch-button"
                type="button"
                aria-pressed={expertMode === "question"}
                onClick={() => setExpertMode("question")}
              >
                Une question à la fois
              </button>
            </div>
          )}
        </div>
        <p className="preview-notice">Rien n’est enregistré ni publié</p>
      </header>

      <div className="preview-content">
        <aside className="exercise-list" aria-label="Exercices">
          <p className="eyebrow">Éléments d’exercice</p>
          <ul>
            {exercises.map((item) => (
              <li key={item.id}>
                <button
                  className={`exercise-link${selectedId === item.id ? " selected" : ""}`}
                  type="button"
                  aria-current={selectedId === item.id ? "page" : undefined}
                  onClick={() => setSelectedId(item.id)}
                >
                  <span className="exercise-id">{item.id}</span>
                  <span className={`exercise-status status-${item.status}`}>
                    {statusLabels[item.status]}
                  </span>
                  <span className="exercise-name">
                    <RichText value={item.title} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {exercises.length === 0 && (
            <p className="empty-state">Aucun exercice guidé dans ces fichiers.</p>
          )}
        </aside>
        <main className="preview-main">
          {selectedExercise ? (
            <GuidedPlayer
              key={`${selectedExercise.id}-${level}-${expertMode}`}
              exercise={selectedExercise}
              level={level}
              expertMode={expertMode}
              randomSource={randomSource}
            />
          ) : (
            <section className="empty-preview">
              <h2>Aucun exercice à prévisualiser</h2>
              <p>Ajoute un exercice guidé aux fichiers de contenu pour commencer.</p>
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
