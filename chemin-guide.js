"use strict";

const storageKey = "plans-possibles-chemin-guide-v1";
const steps = [
  {
    title: "Reconnaître Thalès", description: "Quelles informations te permettent de choisir un théorème ?",
    cards: [
      { id: "d", text: "D est sur [AB]" }, { id: "pyth", text: "Théorème de Pythagore", note: "Aucun angle droit n’est indiqué : Pythagore n’est pas l’outil attendu ici." },
      { id: "e", text: "E est sur [AC]" }, { id: "reverse", text: "Réciproque de Thalès", note: "La réciproque est un théorème vrai, mais le parallélisme est déjà donné." },
      { id: "parallel", text: "(DE) // (BC)" }, { id: "falseTriangle", text: "Dans tout triangle AB + AC = BC", error: "Dans un triangle non aplati, la somme de deux côtés n’est pas égale au troisième." },
      { id: "thales", text: "Théorème de Thalès" }, { id: "colour", text: "Triangle colorié", note: "La couleur du triangle n’est pas nécessaire ici." }
    ],
    required: ["d", "e", "parallel", "thales"], links: [["d", "thales"], ["e", "thales"], ["parallel", "thales"]],
    hints: ["Quels sont les deux points placés sur les côtés du triangle ? Que sait-on des droites (DE) et (BC) ?", "Relie chacune de ces trois données au théorème que tu peux utiliser."]
  },
  {
    title: "Trouver AB puis AC", description: "Calcule la longueur entière AB et choisis un rapport de Thalès pour trouver AC.",
    cards: [
      { id: "sum", text: "AB = AD + DB" }, { id: "ab", text: "AB", value: 6 },
      { id: "ratio", text: "AD / AB = AE / AC" }, { id: "badRatio", text: "AD / DB = AE / AC", error: "AD / DB = 4 / 2 = 2, alors que AE / AC ≤ 1 puisque E est sur [AC]." },
      { id: "inverse", text: "AB / AD = AC / AE" }, { id: "ac", text: "AC", value: 9 },
      { id: "badAB", text: "AB = AD − DB", error: "D est sur [AB] : les deux parties AD et DB s’additionnent pour former AB." },
      { id: "perimeter", text: "Périmètre ABC", note: "Le périmètre n’est pas nécessaire pour trouver AC ici." }
    ],
    required: ["sum", "ab", "ac"], links: [["sum", "ab"], ["ab", "ac"]],
    hints: ["D partage [AB] en deux parties. Comment retrouver la longueur entière ?", "Additionne les parties de [AB], puis compare les côtés correspondants des triangles ADE et ABC.", "Tu peux utiliser AD / AB = AE / AC avec AD = 4, AB = 6 et AE = 6.", "Dans une proportion, pense au produit en croix. Quelle opération permet ensuite d’isoler AC ?"]
  },
  {
    title: "Retrouver EC", description: "Utilise la longueur AC et la position de E pour trouver la partie manquante.",
    cards: [
      { id: "e", text: "E est sur [AC]" }, { id: "ac", text: "AC = 9 cm" },
      { id: "ae", text: "AE = 6 cm" }, { id: "difference", text: "EC = AC − AE" },
      { id: "ec", text: "EC", value: 3 }, { id: "badEC", text: "EC = AC + AE", error: "EC est une partie de AC : on enlève AE de la longueur entière AC." },
      { id: "angle", text: "Mesurer l’angle ABC", note: "Mesurer cet angle n’est pas nécessaire pour trouver EC." }
    ],
    required: ["e", "ac", "ae", "difference", "ec"], links: [["e", "difference"], ["ac", "difference"], ["ae", "difference"], ["difference", "ec"]],
    hints: ["EC est une partie de la longueur entière AC. Où se situe E ?", "Comme E est sur [AC], on peut écrire AC = AE + EC.", "Pour isoler EC : EC = AC − AE. Utilise les deux longueurs connues."]
  }
];

const $ = (selector) => document.querySelector(selector);
const makeStep = () => ({ selected: [], links: [], values: {}, hint: 0, calculation: false, validated: false });
const initialState = () => ({ version: 1, current: 0, steps: steps.map(makeStep) });
let state = initialState();
let protectedSave = false;
let editing = false;
let source = null;
let feedback = null;
let stale = false;
let dragged = null;
let suppressClick = false;

function isValidState(data) {
  if (!data || data.version !== 1 || !Number.isInteger(data.current) || data.current < 0 || data.current >= steps.length ||
      !Array.isArray(data.steps) || data.steps.length !== steps.length) return false;
  for (let i = 0; i < steps.length; i++) {
    const saved = data.steps[i], spec = steps[i];
    if (!saved || !Array.isArray(saved.selected) || !Array.isArray(saved.links) || !saved.values ||
        typeof saved.values !== "object" || Array.isArray(saved.values) || typeof saved.validated !== "boolean" ||
        typeof saved.calculation !== "boolean" || (i !== 1 && saved.calculation) ||
        !Number.isInteger(saved.hint) || saved.hint < 0 || saved.hint > spec.hints.length) return false;
    const ids = spec.cards.map((card) => card.id);
    if (new Set(saved.selected).size !== saved.selected.length || !saved.selected.every((id) => ids.includes(id))) return false;
    if (!Object.entries(saved.values).every(([id, value]) => spec.cards.some((card) => card.id === id && card.value !== undefined) &&
      typeof value === "string" && value.length <= 40)) return false;
    const pairs = new Set();
    for (const link of saved.links) {
      if (!link || !saved.selected.includes(link.from) || !saved.selected.includes(link.to) || link.from === link.to) return false;
      const key = `${link.from}:${link.to}`;
      if (pairs.has(key)) return false;
      pairs.add(key);
    }
    if (saved.validated && i > 0 && !data.steps[i - 1].validated) return false;
  }
  return data.current === 0 || data.steps[data.current - 1].validated;
}

function save() {
  if (protectedSave) return;
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
    $("#save-status").textContent = "Enregistré dans ce navigateur sur cet appareil.";
  } catch (error) {
    $("#save-status").textContent = "Enregistrement impossible : ton travail risque d’être perdu en quittant la page.";
  }
}

try {
  const saved = localStorage.getItem(storageKey);
  if (saved !== null) {
    const parsed = JSON.parse(saved);
    if (!isValidState(parsed)) throw new Error("Sauvegarde invalide");
    const previous = state;
    state = parsed;
    if (state.steps.some((step, index) => step.validated && evaluate(index).errors.length)) {
      state = previous;
      throw new Error("Validation incohérente");
    }
    $("#save-status").textContent = "Partie retrouvée dans ce navigateur.";
  }
} catch (error) {
  protectedSave = true;
  $("#save-status").textContent = "Impossible de lire la sauvegarde. Elle ne sera pas remplacée automatiquement ; ton travail actuel ne sera pas enregistré. Recommencer supprime uniquement la sauvegarde de cette maquette.";
}

function esc(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}
function card(id, index = state.current) { return steps[index].cards.find((item) => item.id === id); }
function label(id, index = state.current) {
  const item = card(id, index);
  return item.value === undefined ? item.text : `${item.text} = [champ] cm`;
}
function current() { return state.steps[state.current]; }
function locked() { return current().validated && !editing; }

function invalidate() {
  for (let i = state.current; i < steps.length; i++) state.steps[i].validated = false;
  if (feedback) stale = true;
}

function changed() {
  invalidate();
  save();
  render();
}

function evaluate(index) {
  const spec = steps[index], data = state.steps[index], errors = [], notes = [];
  for (const id of spec.required) if (!data.selected.includes(id)) errors.push(`Ajoute la carte « ${label(id, index)} ».`);
  for (const item of spec.cards) {
    if (!data.selected.includes(item.id)) continue;
    if (item.error) errors.push(`Revois « ${item.text} » : ${item.error} Retire cette carte pour continuer.`);
    if (item.note) notes.push(`« ${item.text} » : ${item.note} Tu peux la laisser ou la retirer.`);
    if (item.value !== undefined) {
      const value = (data.values[item.id] || "").trim();
      if (!value) errors.push(`Complète le champ de la carte « ${label(item.id, index)} ».`);
      else if (!/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(value)) errors.push(`Dans la carte « ${label(item.id, index)} », saisis un nombre avec une virgule ou un point, sans unité.`);
      else if (Number(value.replace(",", ".")) !== item.value) errors.push(`Revois le nombre saisi dans la carte « ${label(item.id, index)} ». Tu peux utiliser un indice.`);
    }
  }
  let requiredLinks = [...spec.links];
  if (index === 1) {
    const ratios = ["ratio", "inverse"].filter((id) => data.selected.includes(id));
    if (!ratios.length) errors.push("Ajoute au moins un rapport : « AD / AB = AE / AC » ou « AB / AD = AC / AE ».");
    else if (!ratios.some((id) => data.links.some((link) => link.from === id && link.to === "ac"))) {
      requiredLinks.push([ratios[0], "ac"]);
    }
  }
  const missing = requiredLinks.find(([from, to]) => data.selected.includes(from) && data.selected.includes(to) &&
    !data.links.some((link) => link.from === from && link.to === to));
  if (missing) errors.push(`Relie « ${label(missing[0], index)} » à « ${label(missing[1], index)} ».`);
  const accepted = [...spec.links];
  if (index === 1) accepted.push(["ratio", "ac"], ["inverse", "ac"]);
  const extra = data.links.some((link) => !accepted.some(([from, to]) => link.from === from && link.to === to));
  return { errors, notes, extra };
}

function renderFeedback() {
  const box = $("#feedback");
  if (!feedback) { box.hidden = true; return; }
  box.hidden = false;
  box.className = `feedback${!stale && !feedback.errors.length ? " success" : ""}`;
  if (stale) { box.textContent = "Retour à actualiser : vérifie à nouveau."; return; }
  const success = state.current === steps.length - 1 ? "Éléments requis présents. Compare ton chemin à la solution, seule ou avec un adulte." : "Éléments requis présents. Tu peux continuer.";
  box.innerHTML = `${feedback.errors.length ? "<strong>Quelques pistes à revoir :</strong>" : `<strong>${success}</strong>`}${feedback.errors.length ? `<ul>${feedback.errors.map((message) => `<li>${esc(message)}</li>`).join("")}</ul>` : ""}${feedback.notes.map((note) => `<p>${esc(note)}</p>`).join("")}${feedback.extra ? "<p>Les liens supplémentaires n’ont pas été vérifiés.</p>" : ""}`;
}

function drawLinks() {
  const board = $("#board");
  board.querySelector(".guide-lines")?.remove();
  if (!current().links.length) return;
  const bounds = board.getBoundingClientRect();
  const namespace = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(namespace, "svg");
  svg.classList.add("guide-lines");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = '<defs><marker id="arrow" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path d="M0 0 L7 3.5 L0 7 Z" fill="#c56c4e"/></marker></defs>';
  for (const link of current().links) {
    const from = board.querySelector(`[data-card="${link.from}"]`).getBoundingClientRect();
    const to = board.querySelector(`[data-card="${link.to}"]`).getBoundingClientRect();
    const a = { x: from.left + from.width / 2, y: from.top + from.height / 2 };
    const b = { x: to.left + to.width / 2, y: to.top + to.height / 2 };
    const dx = b.x - a.x, dy = b.y - a.y;
    const edge = (rect) => Math.min(dx ? rect.width / 2 / Math.abs(dx) : Infinity, dy ? rect.height / 2 / Math.abs(dy) : Infinity);
    const start = edge(from), end = edge(to);
    const line = document.createElementNS(namespace, "line");
    line.setAttribute("x1", a.x + dx * start - bounds.left);
    line.setAttribute("y1", a.y + dy * start - bounds.top);
    line.setAttribute("x2", b.x - dx * end - bounds.left);
    line.setAttribute("y2", b.y - dy * end - bounds.top);
    line.setAttribute("stroke", "#c56c4e");
    line.setAttribute("stroke-width", "2");
    line.setAttribute("marker-end", "url(#arrow)");
    svg.append(line);
  }
  board.prepend(svg);
}

function render() {
  const spec = steps[state.current], data = current(), isLocked = locked();
  $("#step-nav").innerHTML = steps.map((step, i) => `<li><button type="button" data-step="${i}" ${i === state.current ? 'aria-current="step"' : ""} ${i > 0 && !state.steps[i - 1].validated ? "disabled" : ""}><span>ÉTAPE 0${i + 1} ${state.steps[i].validated ? "· VALIDÉE" : ""}</span>${esc(step.title)}</button></li>`).join("");
  $("#step-kicker").textContent = `ÉTAPE 0${state.current + 1} / 03`;
  $("#step-title").textContent = spec.title;
  $("#step-description").textContent = spec.description;
  $("#step-status").textContent = data.validated ? "✓ Étape validée" : "À explorer";
  $("#locked-notice").hidden = !isLocked;
  $("#palette").innerHTML = spec.cards.map((item) => `<button type="button" class="palette-card" data-add="${item.id}" ${isLocked || data.selected.includes(item.id) ? "disabled" : ""}><span>${esc(label(item.id))}</span><span aria-hidden="true">${data.selected.includes(item.id) ? "✓" : "+"}</span></button>`).join("");
  $("#card-count").textContent = `${data.selected.length} carte${data.selected.length === 1 ? "" : "s"}`;
  const board = $("#board");
  board.classList.toggle("empty", data.selected.length === 0);
  board.innerHTML = data.selected.length ? data.selected.map((id) => {
    const item = card(id), target = source && source !== id;
    return `<article class="idea-card${source === id ? " source" : ""}" data-card="${id}">${isLocked ? "" : `<span class="drag-handle" data-grab="${id}" aria-hidden="true">⋮⋮ Déplacer</span>`}<p>${esc(item.value === undefined ? item.text : `${item.text} = ... cm`)}</p>${item.value === undefined ? "" : `<label for="value-${id}">${esc(item.text)} = <input id="value-${id}" data-value="${id}" type="text" inputmode="decimal" maxlength="40" autocomplete="off" value="${esc(data.values[id] || "")}" ${isLocked ? "disabled" : ""}> cm</label>`}<div class="idea-actions"><button class="small-button" type="button" data-remove="${id}" ${isLocked ? "disabled" : ""}>Retirer</button>${target ? `<button class="small-button" type="button" data-target="${id}">Choisir comme arrivée</button>` : `<button class="small-button" type="button" data-connect="${id}" ${isLocked ? "disabled" : ""}>Relier cette carte ↗</button>`}</div></article>`;
  }).join("") : "Ton chemin est encore vide. Choisis une première carte !";
  $("#interaction").textContent = source ? `Carte de départ : ${label(source)}. Choisis une carte d’arrivée.` : "";
  $("#cancel-link").hidden = !source;
  $("#links").innerHTML = data.links.length ? data.links.map((link, index) => `<li><span>${esc(label(link.from))} → ${esc(label(link.to))}</span><button type="button" class="small-button" data-unlink="${index}" aria-label="Supprimer le lien ${esc(label(link.from))} vers ${esc(label(link.to))}" ${isLocked ? "disabled" : ""}>Supprimer</button></li>`).join("") : "<li>Aucun lien pour le moment.</li>";
  $("#hints").innerHTML = spec.hints.slice(0, data.hint).map((hint, i) => `<p><strong>Indice ${i + 1}.</strong> ${esc(hint)}</p>`).join("");
  $("#hint-button").hidden = data.hint >= spec.hints.length;
  $("#calculation-help").hidden = state.current !== 1 || data.hint < spec.hints.length || data.calculation;
  $("#calculation-answer").hidden = !data.calculation;
  $("#verify").disabled = isLocked;
  $("#previous").disabled = state.current === 0;
  $("#next").hidden = state.current === steps.length - 1;
  $("#next").disabled = !data.validated;
  renderFeedback();
  requestAnimationFrame(drawLinks);
}

function goTo(index) {
  if (index < 0 || index >= steps.length || index > 0 && !state.steps[index - 1].validated) return;
  state.current = index;
  editing = false; source = null; feedback = null; stale = false;
  save(); render(); $("#step-title").focus();
}

document.addEventListener("click", (event) => {
  if (suppressClick) { event.preventDefault(); return; }
  const button = event.target.closest("button");
  if (!button) return;
  const data = current();
  if (button.dataset.step !== undefined) return goTo(Number(button.dataset.step));
  if (button.id === "previous") return goTo(state.current - 1);
  if (button.id === "next") return goTo(state.current + 1);
  if (button.id === "edit-step") {
    if (confirm("La première modification de cette étape invalidera cette étape et les suivantes, sans effacer ton travail. Continuer ?")) { editing = true; render(); }
    return;
  }
  if (button.dataset.add && !locked()) {
    const id = button.dataset.add;
    data.selected.push(id); changed(); $(`[data-connect="${id}"]`).focus(); return;
  }
  if (button.dataset.remove && !locked()) {
    const id = button.dataset.remove;
    if (data.links.some((link) => link.from === id || link.to === id) && !confirm("Retirer cette carte supprimera aussi ses liens. Continuer ?")) return;
    data.selected = data.selected.filter((item) => item !== id);
    data.links = data.links.filter((link) => link.from !== id && link.to !== id);
    source = null; changed(); $(`[data-add="${id}"]`).focus(); return;
  }
  if (button.dataset.connect && !locked()) { source = button.dataset.connect; render(); ($("#board [data-target]") || $("#cancel-link")).focus(); return; }
  if (button.id === "cancel-link") { const id = source; source = null; render(); $(`[data-connect="${id}"]`).focus(); return; }
  if (button.dataset.target && source && !locked()) {
    const id = source;
    if (!data.links.some((link) => link.from === source && link.to === button.dataset.target)) {
      data.links.push({ from: source, to: button.dataset.target }); source = null; changed();
    } else { source = null; render(); $("#interaction").textContent = "Ce lien existe déjà."; }
    $(`[data-connect="${id}"]`).focus();
    return;
  }
  if (button.dataset.unlink !== undefined && !locked()) { data.links.splice(Number(button.dataset.unlink), 1); changed(); ($("#links [data-unlink]") || $("#verify")).focus(); return; }
  if (button.id === "verify" && !locked()) {
    feedback = evaluate(state.current); stale = false;
    if (!feedback.errors.length) { data.validated = true; editing = false; source = null; save(); }
    render(); return;
  }
  if (button.id === "hint-button") { data.hint++; save(); render(); return; }
  if (button.id === "calculation-help") {
    if (confirm("Cette aide montre le calcul et le résultat de AC. Veux-tu les afficher ?")) { data.calculation = true; save(); render(); }
    return;
  }
  if (button.id === "show-solution") { $("#solution").hidden = false; button.hidden = true; return; }
  if (button.id === "reset" && confirm("Recommencer ? Cela effacera uniquement la progression de cette troisième maquette.")) {
    try {
      localStorage.removeItem(storageKey);
      protectedSave = false; state = initialState(); source = null; feedback = null; stale = false; editing = false;
      save(); render(); $("#step-title").focus();
    } catch (error) { $("#save-status").textContent = "Impossible de supprimer la sauvegarde. Ton travail actuel n’a pas été effacé."; }
  }
});

document.addEventListener("input", (event) => {
  const input = event.target;
  if (!input.matches("[data-value]") || locked()) return;
  current().values[input.dataset.value] = input.value;
  invalidate(); save(); renderFeedback();
  $("#step-status").textContent = "À explorer";
  $("#next").disabled = true;
  for (let i = 0; i < steps.length; i++) {
    const nav = $(`[data-step="${i}"]`);
    nav.disabled = i > 0 && !state.steps[i - 1].validated;
    nav.querySelector("span").textContent = `ÉTAPE 0${i + 1} ${state.steps[i].validated ? "· VALIDÉE" : ""}`;
  }
});

document.addEventListener("pointerdown", (event) => {
  const item = event.target.closest("[data-add]:not(:disabled), [data-grab]");
  if (!item || locked() || event.button !== 0) return;
  dragged = { id: item.dataset.add || item.dataset.grab, fromPalette: !!item.dataset.add, pointer: event.pointerId, x: event.clientX, y: event.clientY, active: false, ghost: null };
});
document.addEventListener("pointermove", (event) => {
  if (!dragged || event.pointerId !== dragged.pointer) return;
  if (!dragged.active && Math.hypot(event.clientX - dragged.x, event.clientY - dragged.y) > 8) {
    dragged.active = true;
    dragged.ghost = document.createElement("div");
    dragged.ghost.className = "drag-ghost";
    dragged.ghost.textContent = label(dragged.id);
    document.body.append(dragged.ghost);
  }
  if (dragged.active) {
    event.preventDefault();
    dragged.ghost.style.left = `${event.clientX + 12}px`;
    dragged.ghost.style.top = `${event.clientY + 12}px`;
  }
});
function finishDrag(event) {
  if (!dragged || event.pointerId !== dragged.pointer) return;
  const move = dragged;
  dragged = null;
  move.ghost?.remove();
  if (!move.active) return;
  suppressClick = true;
  setTimeout(() => { suppressClick = false; }, 0);
  const drop = document.elementFromPoint(event.clientX, event.clientY);
  if (event.type === "pointercancel" || !drop || !$("#board").contains(drop) || locked()) return;
  const data = current(), target = drop.closest("[data-card]")?.dataset.card;
  if (move.fromPalette && !data.selected.includes(move.id)) data.selected.push(move.id);
  else if (!move.fromPalette && target && target !== move.id) {
    data.selected.splice(data.selected.indexOf(move.id), 1);
    data.selected.splice(data.selected.indexOf(target), 0, move.id);
    save(); render(); return;
  } else return;
  if (target) {
    data.selected.splice(data.selected.indexOf(move.id), 1);
    data.selected.splice(data.selected.indexOf(target), 0, move.id);
  }
  changed();
}
document.addEventListener("pointerup", finishDrag);
document.addEventListener("pointercancel", finishDrag);
window.addEventListener("resize", drawLinks);

render();
