"use strict";

const storageKey = "plans-possibles-trois-chemins-v1";
const levelNames = { beginner: "Débutant", intermediate: "Intermédiaire", expert: "Expert" };
const specs = [
  {
    title: "Reconnaître Thalès",
    description: "Quelles données permettent d’utiliser un théorème et d’écrire une proportion ?",
    graph: "Les alignements et le parallélisme conduisent à Thalès ; Thalès conduit à une proportion.",
    edges: [["alignment", "theorem"], ["parallel", "theorem"], ["theorem", "ratio"]],
    slots: [
      { id: "alignment", label: "Les alignements", accept: ["align"], hints: ["Observe les points situés sur les côtés du triangle.", "Quels trois points sont sur [AB] ? Et sur [AC] ?", "A, D, B sont alignés et A, E, C sont alignés."] },
      { id: "parallel", label: "Les droites", accept: ["parallel"], hints: ["Cherche la relation donnée entre deux droites.", "Quelle relation relie (DE) et (BC) ?", "Les droites (DE) et (BC) sont parallèles."] },
      { id: "theorem", label: "Le théorème", accept: ["thales"], fixed: "thales", wide: true, hints: ["Quel résultat relie ces données à des proportions ?", "Pense aux alignements et aux droites parallèles.", "Ces conditions permettent d’utiliser le théorème de Thalès."] },
      { id: "ratio", label: "Une proportion", accept: ["ratio", "inverse"], wide: true, hints: ["Compare les côtés correspondants des deux triangles.", "Garde le même ordre : petit sur grand, ou grand sur petit, dans les deux rapports.", "AD / AB = AE / AC, ou en inversant les deux rapports : AB / AD = AC / AE."] }
    ],
    cards: [
      { id: "align", text: "A, D, B alignés et A, E, C alignés" },
      { id: "parallel", text: "(DE) parallèle à (BC)" },
      { id: "thales", text: "Théorème de Thalès" },
      { id: "ratio", text: "AD / AB = AE / AC" },
      { id: "inverse", text: "AB / AD = AC / AE" }
    ],
    distractors: [
      { id: "wrongAlign", text: "A, D, E alignés", diagnostic: "L’énoncé place D et E sur deux côtés du triangle. Cet alignement n’est pas donné." },
      { id: "perpendicular", text: "(DE) perpendiculaire à (BC)", diagnostic: "Compare la relation de cette carte à celle qui est donnée entre les droites." },
      { id: "pythagoras", text: "Théorème de Pythagore", diagnostic: "Aucun angle droit n’est indiqué ; on ne peut donc pas appliquer le théorème de Pythagore ici." },
      { id: "wrongRatio", text: "AD / AE = AC / AB", diagnostic: "Vérifie l’ordre des longueurs dans les deux rapports." },
      { id: "midpoint", text: "D est le milieu de [AB]", diagnostic: "Pour être le milieu, D doit partager [AB] en deux longueurs égales. Compare AD et DB." }
    ]
  },
  {
    title: "Construire l’équation",
    description: "Exprime les côtés entiers, puis remplace les longueurs dans la proportion.",
    graph: "AE et AB servent à remplacer les longueurs connues ; l’expression de AC et cette première substitution conduisent à l’équation.",
    edges: [["ae", "substitution"], ["ab", "substitution"], ["ac", "equation"], ["substitution", "equation"]],
    slots: [
      { id: "ae", label: "La valeur de AE", accept: ["ae"], fixed: "ae", hints: ["Cherche cette longueur dans l’énoncé.", "AE est donnée directement ; garde l’unité.", "L’énoncé indique AE = 6 cm."] },
      { id: "ab", label: "Calculer AB", accept: ["ab"], hints: ["Observe les deux morceaux de [AB].", "D est sur [AB] : additionne les morceaux.", "AB = AD + DB = 4 + 2 = 6 cm."] },
      { id: "ac", label: "Exprimer AC", accept: ["ac"], wide: true, hints: ["Observe les deux morceaux de [AC].", "E est sur [AC] : utilise AE et EC.", "AC = AE + EC = 6 + EC."] },
      { id: "substitution", label: "Remplacer AD, AB et AE", accept: ["substitution"], wide: true, hints: ["Repars de la proportion et des longueurs connues.", "Dans AD / AB = AE / AC, remplace AD, AB et AE par leurs valeurs.", "La première substitution est 4 / 6 = 6 / AC."] },
      { id: "equation", label: "Remplacer AC par son expression", accept: ["equation"], wide: true, hints: ["Reprends la première substitution et l’expression de AC.", "Remplace AC au dénominateur par son expression.", "On obtient 4 / 6 = 6 / (6 + EC)."] }
    ],
    cards: [
      { id: "ae", text: "AE = 6 cm" }, { id: "ab", text: "AB = AD + DB = 6 cm" },
      { id: "ac", text: "AC = AE + EC = 6 + EC" }, { id: "substitution", text: "4 / 6 = 6 / AC" },
      { id: "equation", text: "4 / 6 = 6 / (6 + EC)" }
    ],
    distractors: [
      { id: "ab8", text: "AB = 8 cm", diagnostic: "Vérifie la somme des deux longueurs données sur [AB]." },
      { id: "abMinus", text: "AB = AD − DB = 2 cm", diagnostic: "D est sur [AB] : vérifie si retirer un morceau donne la longueur entière." },
      { id: "acMinus", text: "AC = AE − EC = 6 − EC", diagnostic: "E est sur [AC] : comment les deux morceaux composent-ils la longueur entière ?" },
      { id: "reversed", text: "4 / 6 = AC / 6", diagnostic: "Vérifie que l’ordre des longueurs est le même dans les deux rapports." },
      { id: "wrongDenominator", text: "4 / 6 = 6 / (4 + EC)", diagnostic: [
        "Quel segment le dénominateur remplace-t-il ?",
        "AC est composé de AE et EC. Quelle longueur connue correspond à AE ?",
        "E est sur [AC], donc AC = AE + EC = 6 + EC. La longueur 4 cm est AD, pas AE."
      ] }
    ]
  },
  {
    title: "Résoudre l’équation",
    description: "Avance une opération à la fois, puis donne la longueur en centimètres.",
    graph: "L’équation conduit au produit en croix, puis au développement, à l’isolation et à la réponse.",
    edges: [["cross", "develop"], ["develop", "isolate"], ["isolate", "answer"]],
    slots: [
      { id: "cross", label: "Multiplier les deux membres", accept: ["cross"], wide: true, hints: [
        "Comment supprimer les dénominateurs sans changer l’égalité ?",
        "Multiplie les deux membres par 6(6 + EC) : (4 / 6) × 6(6 + EC) = (6 / (6 + EC)) × 6(6 + EC). À gauche, le 6 se simplifie ; à droite, les (6 + EC) se simplifient : il reste 6 × 6. Que devient l’égalité ?",
        "On obtient 4(6 + EC) = 6 × 6 = 36."
      ] },
      { id: "develop", label: "Développer", accept: ["develop"], wide: true, hints: ["Comment multiplier par chacun des deux termes ?", "Calcule 4 × 6 et 4 × EC, puis conserve le membre de droite.", "On obtient 24 + 4EC = 36."] },
      { id: "isolate", label: "Isoler le terme en EC", accept: ["isolate"], wide: true, hints: ["Quelle même opération enlève le nombre ajouté à 4EC ?", "Soustrais 24 aux deux membres de 24 + 4EC = 36.", "4EC = 12 car 36 − 24 = 12."] },
      { id: "answer", label: "Trouver EC", accept: ["answer"], wide: true, hints: ["Quelle opération inverse retrouve EC à partir de 4EC ?", "Dans 4EC = 12, divise par 4, puis indique l’unité.", "EC = 3 cm car 12 ÷ 4 = 3."] }
    ],
    cards: [
      { id: "cross", text: "4(6 + EC) = 36" }, { id: "develop", text: "24 + 4EC = 36" },
      { id: "isolate", text: "4EC = 12" }, { id: "answer", text: "EC = 3 cm" }
    ],
    distractors: [
      { id: "cross12", text: "4(6 + EC) = 12", diagnostic: "Regarde le membre de droite : quels deux nombres restent à multiplier ?" },
      { id: "develop12", text: "24 + 4EC = 12", diagnostic: "Développer à gauche ne change pas à lui seul l’autre membre." },
      { id: "isolate36", text: "4EC = 36", diagnostic: "Que faire à droite quand on retire 24 à gauche ?" },
      { id: "answer12", text: "EC = 12 cm", diagnostic: "Comment passer de 4EC à EC ?" },
      { id: "answer6", text: "EC = 6 cm", diagnostic: "Vérifie la dernière division et le coefficient devant EC." }
    ]
  }
];

const $ = (selector) => document.querySelector(selector);
const escapeText = (value) => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const shuffle = (items) => {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
};
const emptyData = () => ({ version: 1, parts: { beginner: null, intermediate: null, expert: null } });

function makeGuided(level) {
  return {
    step: 0,
    steps: specs.map((spec) => ({
      order: shuffle([...spec.cards, ...shuffle(spec.distractors).slice(0, 3)]).map((card) => card.id),
      placed: Object.fromEntries(spec.slots.map((slot) => [slot.id, level === "beginner" && slot.fixed ? slot.fixed : null])),
      hints: {}, correspondence: false, validated: false
    }))
  };
}
const makeExpert = () => ({ writing: "", finished: false, solution: false });
let data = emptyData();
let active = null;
let selectedSlot = null;
let result = null;
let resultStale = false;
let protectedSave = false;
let savingUnavailable = false;
let drag = null;
let suppressClick = false;

function getCard(spec, id) { return [...spec.cards, ...spec.distractors].find((item) => item.id === id); }
function guided() { return data.parts[active]; }
function stepData() { return guided().steps[guided().step]; }
function currentSpec() { return specs[guided().step]; }
function currentSlot(id) { return currentSpec().slots.find((slot) => slot.id === id); }
function errorsFor(spec, item) { return spec.slots.filter((slot) => !slot.accept.includes(item.placed[slot.id])); }
function hintKey(slot, placed) { return `${slot.id}|${placed || "empty"}`; }

function validGuided(part, level) {
  if (!part || !Number.isInteger(part.step) || part.step < 0 || part.step >= specs.length ||
      !Array.isArray(part.steps) || part.steps.length !== specs.length) return false;
  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i], item = part.steps[i];
    if (!item || !Array.isArray(item.order) || !item.placed || typeof item.placed !== "object" || Array.isArray(item.placed) ||
        !item.hints || typeof item.hints !== "object" || Array.isArray(item.hints) ||
        typeof item.validated !== "boolean" || typeof item.correspondence !== "boolean") return false;
    if (item.order.length !== spec.cards.length + 3 || new Set(item.order).size !== item.order.length ||
        !spec.cards.every((card) => item.order.includes(card.id)) ||
        item.order.filter((id) => spec.distractors.some((card) => card.id === id)).length !== 3 ||
        !item.order.every((id) => !!getCard(spec, id))) return false;
    if (Object.keys(item.placed).length !== spec.slots.length || !spec.slots.every((slot) =>
      Object.hasOwn(item.placed, slot.id) && (item.placed[slot.id] === null || item.order.includes(item.placed[slot.id])) &&
      (level !== "beginner" || !slot.fixed || item.placed[slot.id] === slot.fixed))) return false;
    const placed = Object.values(item.placed).filter((value) => value !== null);
    if (new Set(placed).size !== placed.length) return false;
    for (const [key, count] of Object.entries(item.hints)) {
      const [slotId, cardId, extra] = key.split("|");
      if (extra !== undefined || !spec.slots.some((slot) => slot.id === slotId) ||
          cardId !== "empty" && !item.order.includes(cardId) || !Number.isInteger(count) || count < 0 || count > 3) return false;
    }
    if (item.validated && (errorsFor(spec, item).length || i > 0 && !part.steps[i - 1].validated)) return false;
  }
  return part.step === 0 || part.steps[part.step - 1].validated;
}

function validData(candidate) {
  if (!candidate || candidate.version !== 1 || !candidate.parts || typeof candidate.parts !== "object") return false;
  const parts = candidate.parts;
  if (parts.beginner !== null && !validGuided(parts.beginner, "beginner")) return false;
  if (parts.intermediate !== null && !validGuided(parts.intermediate, "intermediate")) return false;
  return parts.expert === null || !!parts.expert && typeof parts.expert.writing === "string" &&
    parts.expert.writing.length <= 10000 && typeof parts.expert.finished === "boolean" && typeof parts.expert.solution === "boolean";
}

function persist(candidate = data) {
  if (protectedSave) return false;
  try {
    localStorage.setItem(storageKey, JSON.stringify(candidate));
    if (savingUnavailable) $("#global-status").textContent = "La sauvegarde fonctionne à nouveau dans ce navigateur.";
    savingUnavailable = false;
    $("#save-status").textContent = "Enregistré dans ce navigateur sur cet appareil.";
    return true;
  } catch (error) {
    savingUnavailable = true;
    $("#save-status").textContent = "Enregistrement impossible : ton travail risque d’être perdu en quittant la page.";
    $("#global-status").textContent = "Enregistrement impossible : ton travail risque d’être perdu en quittant la page.";
    return false;
  }
}

try {
  const saved = localStorage.getItem(storageKey);
  if (saved !== null) {
    const parsed = JSON.parse(saved);
    if (!validData(parsed)) throw new Error("Sauvegarde invalide");
    data = parsed;
    $("#global-status").textContent = "Tes parties ont été retrouvées dans ce navigateur.";
  }
} catch (error) {
  protectedSave = true;
  $("#global-status").textContent = "Impossible de lire la sauvegarde : elle ne sera pas remplacée. Le travail de cette séance ne sera pas enregistré.";
  $("#save-status").textContent = "Sauvegarde inaccessible ou invalide : elle ne sera pas remplacée. Le travail actuel ne sera pas enregistré.";
}

function commitDestructive(candidate) {
  if (protectedSave) {
    $("#global-status").textContent = "Opération impossible : la sauvegarde existante est protégée car elle ne peut pas être lue.";
    return false;
  }
  if (!persist(candidate)) return false;
  data = candidate;
  return true;
}

function chooseLevel(level) {
  if (!data.parts[level]) {
    data.parts[level] = level === "expert" ? makeExpert() : makeGuided(level);
    persist();
  }
  active = level; selectedSlot = null; result = null; resultStale = false;
  render(); $("#activity-title").focus();
}

function resetLevel() {
  if (!confirm(`Recommencer le niveau ${levelNames[active]} ? Son travail sera effacé. Les autres niveaux seront conservés.`)) return;
  const candidate = structuredClone(data);
  candidate.parts[active] = active === "expert" ? makeExpert() : makeGuided(active);
  if (!commitDestructive(candidate)) return;
  selectedSlot = null; result = null; resultStale = false;
  render(); $("#activity-title").focus();
}

function changePlacement(slotId, cardId) {
  const part = guided(), item = stepData(), spec = currentSpec();
  const slot = currentSlot(slotId);
  if (!slot || active === "beginner" && slot.fixed || cardId && !item.order.includes(cardId) || item.placed[slotId] === cardId) return false;
  if (cardId) {
    const other = spec.slots.find((entry) => item.placed[entry.id] === cardId);
    if (other) {
      if (active === "beginner" && other.fixed) return false;
      item.placed[other.id] = null;
    }
  }
  item.placed[slotId] = cardId;
  for (let i = part.step; i < specs.length; i++) part.steps[i].validated = false;
  if (result !== null) resultStale = true;
  selectedSlot = null;
  persist(); render();
  return true;
}

function drawArrows() {
  if (!active || active === "expert" || $("#guided").hidden) return;
  const container = $("#slots"), spec = currentSpec(), bounds = container.getBoundingClientRect();
  container.querySelector(".slot-lines")?.remove();
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.classList.add("slot-lines");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = '<defs><marker id="slot-arrow" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path d="M0 0 L7 3.5 L0 7 Z" fill="#c56c4e"/></marker></defs>';
  for (const [fromId, toId] of spec.edges) {
    const a = container.querySelector(`[data-slot-box="${fromId}"]`).getBoundingClientRect();
    const b = container.querySelector(`[data-slot-box="${toId}"]`).getBoundingClientRect();
    const line = document.createElementNS("http://www.w3.org/2000/svg", "path");
    const longEdge = b.top - a.bottom > 60;
    if (longEdge) {
      const right = a.left + a.width / 2 > bounds.left + bounds.width / 2 + 1;
      const lane = right ? bounds.width - 9 : 9;
      const startX = (right ? a.right : a.left) - bounds.left;
      const endX = (right ? b.right + 2 : b.left - 2) - bounds.left;
      const startY = a.top + a.height / 2 - bounds.top;
      const endY = b.top + b.height / 2 - bounds.top;
      line.setAttribute("d", `M ${startX} ${startY} L ${lane} ${startY} L ${lane} ${endY} L ${endX} ${endY}`);
    } else {
      line.setAttribute("d", `M ${a.left + a.width / 2 - bounds.left} ${a.bottom - bounds.top} L ${b.left + b.width / 2 - bounds.left} ${b.top - bounds.top - 2}`);
    }
    line.setAttribute("fill", "none");
    line.setAttribute("stroke", "#c56c4e");
    line.setAttribute("stroke-width", "2");
    line.setAttribute("marker-end", "url(#slot-arrow)");
    svg.append(line);
  }
  container.prepend(svg);
}

function renderHints() {
  const container = $("#hints");
  if (!result || resultStale || result.length === 0) { container.innerHTML = ""; return; }
  const spec = currentSpec(), item = stepData();
  container.innerHTML = result.map((slotId) => {
    const slot = currentSlot(slotId), id = item.placed[slotId], chosen = id ? getCard(spec, id) : null;
    const count = item.hints[hintKey(slot, id)] || 0;
    const diagnostic = chosen && !slot.accept.includes(id)
      ? chosen.diagnostic || "Cette carte ne correspond pas au rôle demandé par cet emplacement. Compare son contenu avec son intitulé et ses flèches."
      : "";
    const diagnosisText = Array.isArray(diagnostic) ? diagnostic[Math.max(0, count - 1)] : diagnostic;
    const showCorrespondence = guided().step === 0 && slotId === "ratio";
    return `<section class="hint-card"><h4>${escapeText(slot.label)}</h4>${count && diagnosisText ? `<p><strong>À regarder :</strong> ${escapeText(diagnosisText)}</p>` : ""}${slot.hints.slice(0, count).map((hint, i) => `<p><strong>Indice ${i + 1}.</strong> ${escapeText(hint)}</p>`).join("")}${count < 3 ? `<button type="button" class="small-button" data-hint="${slotId}">${count ? "Indice suivant" : "Demander un indice"}</button>` : "<p>Tous les indices ont été consultés.</p>"}${showCorrespondence ? `<button type="button" class="small-button" id="correspondence">${item.correspondence ? "Masquer les correspondances" : "Comprendre les correspondances"}</button>${item.correspondence ? "<p>Compare les triangles ADE et ABC : A ↔ A, D ↔ B, E ↔ C. AD, côté du petit triangle, correspond à AB, côté du grand triangle. De même, AE correspond à AC. Garde le même ordre dans les deux rapports.</p>" : ""}` : ""}</section>`;
  }).join("");
}

function render() {
  $("#levels").hidden = !!active;
  $("#activity").hidden = !active;
  for (const level of Object.keys(levelNames)) $(`#${level}-status`).textContent = data.parts[level] ? "Une partie est disponible." : "Nouvelle partie";
  if (!active) return;
  $("#activity-title").textContent = `Niveau ${levelNames[active]}`;
  $("#guided").hidden = active === "expert";
  $("#expert").hidden = active !== "expert";
  if (active === "expert") {
    const part = data.parts.expert;
    $("#expert-writing").value = part.writing;
    $("#expert-finish").hidden = !part.finished;
    $("#solution").hidden = !part.solution;
    return;
  }
  const part = guided(), item = stepData(), spec = currentSpec();
  $("#solution").hidden = true;
  $("#step-nav").innerHTML = specs.map((entry, index) => `<li><button type="button" data-step="${index}" ${index === part.step ? 'aria-current="step"' : ""} ${index > 0 && !part.steps[index - 1].validated ? "disabled" : ""}><span>ÉTAPE 0${index + 1}${part.steps[index].validated ? " · VALIDÉE" : ""}</span>${escapeText(entry.title)}</button></li>`).join("");
  $("#step-kicker").textContent = `ÉTAPE 0${part.step + 1} / 03`;
  $("#step-title").textContent = spec.title;
  $("#step-description").textContent = spec.description;
  $("#step-status").textContent = item.validated ? "✓ Étape validée" : "À explorer";
  $("#graph-description").textContent = spec.graph;
  $("#equation").hidden = part.step !== 2;
  const inverse = part.step === 1 && part.steps[0].placed.ratio === "inverse";
  $("#bridge").hidden = !inverse;
  $("#bridge").textContent = inverse ? "Tu as choisi AB / AD = AC / AE. Les longueurs sont positives : en inversant les deux rapports, on retrouve AD / AB = AE / AC." : "";
  $("#slots").innerHTML = spec.slots.map((slot) => {
    const id = item.placed[slot.id], fixed = active === "beginner" && !!slot.fixed;
    return `<article class="slot${slot.wide ? " wide" : ""}${selectedSlot === slot.id ? " selected" : ""}${fixed ? " fixed" : ""}" data-slot-box="${slot.id}"><span class="slot-label">${escapeText(slot.label)}${fixed ? " · carte déjà posée" : ""}</span><div class="slot-value${id ? "" : " empty"}">${id ? escapeText(getCard(spec, id).text) : "Emplacement vide"}</div><div class="slot-actions">${fixed ? "" : `<button class="small-button" type="button" data-select-slot="${slot.id}" aria-label="Choisir l’emplacement ${escapeText(slot.label)}${id ? " pour remplacer sa carte" : ""}" aria-pressed="${selectedSlot === slot.id}">${id ? "Choisir pour remplacer" : "Choisir cet emplacement"}</button>${id ? `<button class="small-button" type="button" data-remove-slot="${slot.id}" aria-label="Retirer la carte de ${escapeText(slot.label)}">Retirer</button>` : ""}`}</div></article>`;
  }).join("");
  const used = Object.values(item.placed);
  $("#cards").innerHTML = item.order.map((id) => {
    const card = getCard(spec, id), placed = used.includes(id);
    return `<button type="button" class="palette-card" data-card="${id}" aria-disabled="${placed}" aria-label="${escapeText(card.text)}${placed ? " — déjà posée" : ""}"><span>${escapeText(card.text)}</span><span aria-hidden="true">${placed ? "✓" : "+"}</span></button>`;
  }).join("");
  $("#interaction").textContent = selectedSlot ? `Emplacement choisi : ${currentSlot(selectedSlot).label}. Choisis une carte.` : "";
  $("#cancel-selection").hidden = !selectedSlot;
  $("#previous").disabled = part.step === 0;
  $("#next").hidden = part.step === specs.length - 1;
  $("#next").disabled = !item.validated;
  $("#guided-finish").hidden = part.step !== specs.length - 1 || !item.validated;
  const feedback = $("#feedback");
  feedback.hidden = result === null;
  if (resultStale) {
    feedback.className = "feedback";
    feedback.textContent = "Réponses modifiées : vérifie à nouveau pour obtenir une aide adaptée.";
  } else if (result) {
    feedback.className = `feedback${result.length ? "" : " success"}`;
    feedback.innerHTML = result.length ? `<strong>À compléter ou à revoir :</strong><ul>${result.map((id) => `<li>${escapeText(currentSlot(id).label)}</li>`).join("")}</ul><p>Tes cartes restent en place. Tu peux demander un indice ci-dessous.</p>` : "<strong>Éléments requis présents. Étape validée.</strong>";
  }
  renderHints();
  requestAnimationFrame(drawArrows);
}

document.addEventListener("click", (event) => {
  if (suppressClick) { event.preventDefault(); return; }
  const button = event.target.closest("button");
  if (!button) return;
  if (button.dataset.level) return chooseLevel(button.dataset.level);
  if (button.id === "home") { active = null; selectedSlot = null; result = null; render(); $("#levels h2").setAttribute("tabindex", "-1"); $("#levels h2").focus(); return; }
  if (!active) return;
  if (button.id === "reset") return resetLevel();
  if (button.hasAttribute("data-solution")) {
    if (confirm("Cette solution dévoile le résultat et une démarche possible. Veux-tu l’afficher ?")) {
      $("#solution").hidden = false;
      if (active === "expert") { data.parts.expert.solution = true; persist(); }
      $("#solution h3").setAttribute("tabindex", "-1"); $("#solution h3").focus();
    }
    return;
  }
  if (button.id === "hide-solution") {
    $("#solution").hidden = true;
    if (active === "expert") { data.parts.expert.solution = false; persist(); }
    (active === "expert" ? $("#expert [data-solution]") : $("#guided [data-solution]")).focus();
    return;
  }
  if (active === "expert") {
    if (button.id === "finish-expert") { data.parts.expert.finished = true; persist(); $("#expert-finish").hidden = false; }
    if (button.id === "fallback" && confirm("Recommencer en intermédiaire supprimera ta rédaction experte et ton ancienne partie intermédiaire. La partie débutant sera conservée. Continuer ?")) {
      const candidate = structuredClone(data);
      candidate.parts.expert = null;
      candidate.parts.intermediate = makeGuided("intermediate");
      if (!commitDestructive(candidate)) return;
      active = "intermediate"; selectedSlot = null; result = null; resultStale = false;
      render(); $("#activity-title").focus();
    }
    return;
  }
  const part = guided(), item = stepData(), spec = currentSpec();
  if (button.dataset.step !== undefined || button.id === "previous" || button.id === "next") {
    const next = button.dataset.step !== undefined ? Number(button.dataset.step) : part.step + (button.id === "previous" ? -1 : 1);
    if (next < 0 || next >= specs.length || next > 0 && !part.steps[next - 1].validated) return;
    part.step = next; selectedSlot = null; result = null; resultStale = false; persist(); render(); $("#step-title").focus(); return;
  }
  if (button.dataset.selectSlot) {
    selectedSlot = button.dataset.selectSlot; render(); $("#cards [data-card][aria-disabled=false]")?.focus(); return;
  }
  if (button.id === "cancel-selection") { const id = selectedSlot; selectedSlot = null; render(); $(`[data-select-slot="${id}"]`)?.focus(); return; }
  if (button.dataset.removeSlot) { const id = button.dataset.removeSlot; if (changePlacement(id, null)) $(`[data-select-slot="${id}"]`)?.focus(); return; }
  if (button.dataset.card) {
    if (!selectedSlot) { $("#interaction").textContent = "Choisis d’abord un emplacement, puis une carte."; return; }
    if (Object.values(item.placed).includes(button.dataset.card)) { $("#interaction").textContent = "Cette carte est déjà posée. Retire-la avant de la déplacer."; return; }
    const slot = selectedSlot;
    if (changePlacement(slot, button.dataset.card)) $(`[data-select-slot="${slot}"]`)?.focus();
    return;
  }
  if (button.id === "verify") {
    result = errorsFor(spec, item).map((slot) => slot.id); resultStale = false; selectedSlot = null;
    if (!result.length) item.validated = true;
    persist(); render(); return;
  }
  if (button.id === "correspondence" && result && !resultStale && result.includes("ratio")) {
    item.correspondence = !item.correspondence; persist(); renderHints(); $("#correspondence").focus(); return;
  }
  if (button.dataset.hint && result && !resultStale && result.includes(button.dataset.hint)) {
    const slot = currentSlot(button.dataset.hint), key = hintKey(slot, item.placed[slot.id]), count = item.hints[key] || 0;
    if (count >= 3 || count === 2 && !confirm("Cet indice révèle la réponse attendue. Veux-tu l’afficher ?")) return;
    item.hints[key] = count + 1; persist(); renderHints(); ($(`[data-hint="${slot.id}"]`) || $("#verify")).focus();
  }
});

$("#expert-writing").addEventListener("input", (event) => {
  if (active !== "expert") return;
  data.parts.expert.writing = event.target.value;
  data.parts.expert.finished = false;
  $("#expert-finish").hidden = true;
  persist();
});

document.addEventListener("pointerdown", (event) => {
  const button = event.target.closest("[data-card]");
  if (!button || !active || active === "expert" || button.getAttribute("aria-disabled") === "true" || event.button !== 0) return;
  drag = { id: button.dataset.card, pointer: event.pointerId, x: event.clientX, y: event.clientY, active: false, ghost: null };
});
document.addEventListener("pointermove", (event) => {
  if (!drag || drag.pointer !== event.pointerId) return;
  if (!drag.active && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 8) {
    drag.active = true; drag.ghost = document.createElement("div"); drag.ghost.className = "drag-ghost";
    drag.ghost.textContent = getCard(currentSpec(), drag.id).text; document.body.append(drag.ghost);
  }
  if (drag.active) { event.preventDefault(); drag.ghost.style.left = `${event.clientX + 12}px`; drag.ghost.style.top = `${event.clientY + 12}px`; }
});
function finishDrag(event) {
  if (!drag || drag.pointer !== event.pointerId) return;
  const moved = drag; drag = null; moved.ghost?.remove();
  if (!moved.active) return;
  suppressClick = true; setTimeout(() => { suppressClick = false; }, 0);
  const target = document.elementFromPoint(event.clientX, event.clientY)?.closest("[data-slot-box]");
  if (event.type !== "pointercancel" && target) changePlacement(target.dataset.slotBox, moved.id);
}
document.addEventListener("pointerup", finishDrag);
document.addEventListener("pointercancel", finishDrag);
window.addEventListener("resize", drawArrows);

render();
