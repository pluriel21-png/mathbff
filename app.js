"use strict";

const storageKey = "plans-possibles-mission-v1";
const home = document.querySelector("#home-view");
const mission = document.querySelector("#mission-view");
const content = document.querySelector("#step-content");
const feedback = document.querySelector("#feedback");
const hint = document.querySelector("#hint");
const checkButton = document.querySelector("#check-button");
const hintButton = document.querySelector("#hint-button");
const startButton = document.querySelector("#start-button");
const saveStatus = document.querySelector("#save-status");
let state = { step: 0, answer: "", hints: 0 };
let storageAvailable = true;
let awaitingContinue = false;

try {
  const saved = localStorage.getItem(storageKey);
  if (saved) {
    const parsed = JSON.parse(saved);
    if (Number.isInteger(parsed.step) && parsed.step >= 0 && parsed.step <= 3 &&
        typeof parsed.answer === "string" && Number.isInteger(parsed.hints) && parsed.hints >= 0) {
      state = parsed;
    } else {
      throw new Error("Progression invalide");
    }
  }
} catch (error) {
  storageAvailable = false;
  saveStatus.textContent = "Progression non chargée : la sauvegarde locale est indisponible ou invalide.";
}

const steps = [
  {
    title: "D’abord, on observe.",
    description: "Les conditions pour appliquer directement le théorème de Thalès sont-elles établies ?",
    choices: [
      ["yes", "Oui : les alignements et le parallélisme sont donnés."],
      ["no", "Non : au moins une condition est démontrée fausse."],
      ["unknown", "Impossible de savoir : une condition n’est pas encore établie."]
    ],
    answer: "yes",
    hints: ["Repère où se trouvent D et E, puis cherche ce qui est indiqué sur les droites (DE) et (BC).", "D est sur [AB], E est sur [AC] et les deux droites sont parallèles : les conditions sont établies."],
    wrong: "Regarde à nouveau les positions de D et E et l’information sur les droites parallèles.",
    correct: "Exact ! Les alignements et le parallélisme sont donnés : Thalès est applicable."
  },
  {
    title: "Relions les longueurs.",
    description: "Pour trouver AC, quelle égalité relie correctement les côtés correspondants ?",
    choices: [
      ["right", "AD / AB = AE / AC"],
      ["wrong1", "AD / DB = AE / AC"],
      ["wrong2", "AD / AC = AE / AB"]
    ],
    answer: "right",
    hints: ["Compare les côtés du petit triangle ADE aux côtés correspondants du grand triangle ABC.", "AD correspond à AB, et AE correspond à AC. Garde le même ordre dans les deux rapports."],
    wrong: "Compare petit triangle et grand triangle dans le même ordre. Attention : DB n’est qu’une partie de AB.",
    correct: "Bien vu ! On compare AD à AB et AE à AC, toujours dans le même ordre."
  },
  {
    title: "À toi de calculer.",
    description: "AB = AD + DB = 6 cm. Avec 4 / 6 = 6 / AC, on trouve AC = 9 cm. Quelle est alors la longueur EC ?",
    answer: "3",
    hints: ["E est entre A et C. Quelle opération permet de trouver la partie EC à partir de AC et AE ?", "EC = AC − AE = 9 − 6."],
    wrong: "Pas tout à fait. EC est la partie de AC qui reste après AE : essaie de soustraire.",
    correct: "Bravo ! EC = AC − AE = 9 − 6 = 3 cm."
  }
];

function save() {
  if (!storageAvailable) return;
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
    saveStatus.textContent = "Progression enregistrée sur cet appareil.";
  } catch (error) {
    storageAvailable = false;
    saveStatus.textContent = "Sauvegarde impossible : ta progression risque d’être perdue en quittant la page.";
  }
}

function updateStartButton() {
  startButton.firstChild.textContent = state.step === 3 ? "Revoir ma mission " : state.step > 0 ? "Reprendre ma mission " : "Entrer dans l’atelier ";
}

function showHome() {
  mission.hidden = true;
  home.hidden = false;
  updateStartButton();
  document.querySelector("#main").focus();
}

function showMission() {
  home.hidden = true;
  mission.hidden = false;
  render();
  document.querySelector("#main").focus();
}

function render() {
  const done = state.step === 3;
  awaitingContinue = false;
  checkButton.innerHTML = "Vérifier ma réponse <span aria-hidden=\"true\">→</span>";
  document.querySelector("#progress-text").textContent = done ? "3 / 3" : `${state.step + 1} / 3`;
  document.querySelector("#progress-bar").setAttribute("aria-valuenow", state.step);
  document.querySelector("#progress-fill").style.width = `${state.step / 3 * 100}%`;
  document.querySelector("#step-badge").textContent = done ? "MISSION TERMINÉE" : `ÉTAPE 0${state.step + 1} / 03`;
  feedback.hidden = true;
  hint.hidden = true;
  checkButton.hidden = done;
  hintButton.hidden = done;

  if (done) {
    content.innerHTML = `<div class="success-icon" aria-hidden="true">✓</div><h2 class="step-title" id="step-title" tabindex="-1">La passerelle prend forme !</h2><p class="step-description">Tu as repéré les conditions, associé les bons côtés et trouvé la longueur manquante.</p><div class="success-summary"><strong>À retenir</strong><br>Avec les alignements et les droites parallèles, Thalès donne AD / AB = AE / AC.<br>Comme AC = 9 cm et AE = 6 cm, <strong>EC = 3 cm</strong>.</div><button type="button" class="button button-light" id="restart-button">Recommencer la mission ↺</button>`;
    document.querySelector("#restart-button").addEventListener("click", () => {
      state = { step: 0, answer: "", hints: 0 };
      save();
      render();
      document.querySelector("#step-title").focus();
    });
  } else {
    const step = steps[state.step];
    const choices = step.choices
      ? `<fieldset class="choices"><legend>Choisis ta réponse</legend>${step.choices.map(([value, label]) => `<label class="choice"><input type="radio" name="answer" value="${value}"><span>${label}</span></label>`).join("")}</fieldset>`
      : `<div class="input-wrap"><label for="answer-input">La longueur EC est égale à :</label><div class="input-row"><input id="answer-input" type="text" inputmode="decimal" autocomplete="off" placeholder="Ta réponse"><span>cm</span></div></div>`;
    content.innerHTML = `<h2 class="step-title" id="step-title" tabindex="-1">${step.title}</h2><p class="step-description">${step.description}</p>${choices}`;
    if (step.choices) {
      content.querySelectorAll('input[name="answer"]').forEach((input) => {
        input.checked = input.value === state.answer;
        input.addEventListener("change", () => { state.answer = input.value; answerChanged(); });
      });
    } else {
      const input = document.querySelector("#answer-input");
      input.value = state.answer;
      input.addEventListener("input", () => { state.answer = input.value; answerChanged(); });
      input.addEventListener("keydown", (event) => { if (event.key === "Enter") checkButton.click(); });
    }
    if (state.hints > 0) {
      hint.textContent = step.hints[Math.min(state.hints, step.hints.length) - 1];
      hint.hidden = false;
    }
    hintButton.innerHTML = state.hints >= step.hints.length ? "✧ Revoir l’indice" : "✧ Besoin d’un indice ?";
  }
}

function answerChanged() {
  awaitingContinue = false;
  checkButton.innerHTML = "Vérifier ma réponse <span aria-hidden=\"true\">→</span>";
  feedback.hidden = true;
  save();
}

checkButton.addEventListener("click", () => {
  if (awaitingContinue) {
    state = { step: state.step + 1, answer: "", hints: 0 };
    save();
    render();
    document.querySelector("#step-title").focus();
    return;
  }
  const step = steps[state.step];
  const answer = state.answer.trim().replace(",", ".");
  const numericAnswer = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(answer) ? Number(answer) : null;
  feedback.hidden = false;
  if (!answer) {
    feedback.className = "feedback try";
    feedback.textContent = "Choisis ou écris une réponse avant de vérifier. Tu peux aussi demander un indice.";
  } else if (state.step === 2 && numericAnswer === null) {
    feedback.className = "feedback try";
    feedback.textContent = "Format non reconnu : écris la longueur sous forme d’un nombre décimal.";
  } else if (state.step === 2 ? numericAnswer === 3 : answer === step.answer) {
    feedback.className = "feedback good";
    feedback.textContent = step.correct;
    checkButton.innerHTML = "Continuer <span aria-hidden=\"true\">→</span>";
    awaitingContinue = true;
  } else {
    feedback.className = "feedback try";
    feedback.textContent = step.wrong;
  }
});

hintButton.addEventListener("click", () => {
  const step = steps[state.step];
  state.hints = Math.min(state.hints + 1, step.hints.length);
  hint.textContent = step.hints[state.hints - 1];
  hint.hidden = false;
  hintButton.textContent = state.hints === step.hints.length ? "✧ Revoir l’indice" : "✧ Un autre indice";
  save();
});

startButton.addEventListener("click", showMission);
document.querySelector("#back-home").addEventListener("click", showHome);
document.querySelector("#home-link").addEventListener("click", (event) => { event.preventDefault(); showHome(); });
updateStartButton();
