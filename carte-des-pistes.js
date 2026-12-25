"use strict";

const storageKey = "plans-possibles-carte-v1";
const cards = [
  { id: "parallel", text: "(DE) parallèle à (BC)" },
  { id: "wholeAC", text: "AC = AE + EC", requires: ["pointE"] },
  { id: "db", text: "DB = 2 cm" },
  { id: "ratio2", text: "DB / AB = EC / AC", requires: ["pointD", "pointE", "parallel", "thales"] },
  { id: "pointD", text: "D est sur [AB]" },
  { id: "badSum", text: "EC = AC + AE", requires: ["wholeAC"] },
  { id: "ae", text: "AE = 6 cm" },
  { id: "thales", text: "Théorème de Thalès" },
  { id: "pythagoras", text: "Théorème de Pythagore" },
  { id: "wholeAB", text: "AB = AD + DB", requires: ["pointD"] },
  { id: "lengthAB", text: "AB = 6 cm", requires: ["wholeAB"] },
  { id: "badRatio", text: "AD / DB = AE / AC", requires: ["pointD", "pointE", "parallel", "thales"] },
  { id: "pointE", text: "E est sur [AC]" },
  { id: "ad", text: "AD = 4 cm" },
  { id: "ratio1", text: "AD / AB = AE / AC", requires: ["pointD", "pointE", "parallel", "thales"] },
  { id: "difference", text: "EC = AC − AE", requires: ["wholeAC"] }
];
const linkGroups = [
  ["pointD", "ad", "db", "wholeAB", "lengthAB"],
  ["pointE", "ae", "wholeAC", "difference", "badSum"],
  ["pointD", "pointE", "parallel", "thales", "ratio1", "ratio2", "badRatio", "ad", "db", "ae", "lengthAB", "wholeAC", "difference", "badSum"],
  ["thales", "pythagoras"]
];
const categories = ["Non classée", "Donnée", "À déduire", "Outil envisagé"];
const helpIds = ["segments", "triangles", "thales", "example"];
const initialState = () => ({ version: 1, selected: [], personal: [], categories: {}, links: [], positions: {}, notes: "", answer: "", help: [], counter: 0 });
const el = (selector) => document.querySelector(selector);
const palette = el("#palette");
const board = el("#board");
const status = el("#save-status");
const review = el("#review");
const notes = el("#notes");
const answer = el("#answer");
let state = initialState();
let history = [];
let saveFailed = false;
let protectedInvalidSave = false;
let linkSource = null;
let movingId = null;
let gesture = null;
let suppressClick = false;

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
}

function validState(data) {
  if (!data || typeof data !== "object" || data.version !== 1 ||
      !Array.isArray(data.selected) || !Array.isArray(data.personal) || !Array.isArray(data.links) ||
      !Array.isArray(data.help) || !data.categories || typeof data.categories !== "object" || Array.isArray(data.categories) ||
      typeof data.notes !== "string" || data.notes.length > 5000 ||
      typeof data.answer !== "string" || data.answer.length > 40 ||
      !Number.isSafeInteger(data.counter) || data.counter < 0 || data.counter > 1000000 ||
      data.personal.length > 100 || data.links.length > 200) return false;
  if (!data.personal.every((card) => card && typeof card.id === "string" && /^p[1-9]\d*$/.test(card.id) &&
      Number(card.id.slice(1)) <= data.counter && typeof card.text === "string" && card.text.trim() && card.text.length <= 120)) return false;
  const allIds = [...cards.map((card) => card.id), ...data.personal.map((card) => card.id)];
  if (new Set(allIds).size !== allIds.length || !data.selected.every((id) => allIds.includes(id)) ||
      new Set(data.selected).size !== data.selected.length) return false;
  if (!Object.entries(data.categories).every(([id, category]) => data.selected.includes(id) && categories.includes(category))) return false;
  if (!data.links.every((link) => link && data.selected.includes(link.from) && data.selected.includes(link.to) &&
      link.from !== link.to && ["allows", "uses", "related"].includes(link.kind))) return false;
  if (data.positions !== undefined && (!data.positions || typeof data.positions !== "object" || Array.isArray(data.positions) ||
      !Object.entries(data.positions).every(([id, point]) => data.selected.includes(id) && point &&
        Number.isFinite(point.x) && Number.isFinite(point.y) && point.x >= 0 && point.x <= 10000 && point.y >= 0 && point.y <= 20000))) return false;
  return data.help.every((item) => helpIds.includes(item)) && new Set(data.help).size === data.help.length;
}

let saved;
try {
  saved = localStorage.getItem(storageKey);
  if (saved) {
    const parsed = JSON.parse(saved);
    if (!validState(parsed)) throw new Error("Sauvegarde invalide");
    state = { ...parsed, positions: parsed.positions || {} };
    status.textContent = "Partie retrouvée dans ce navigateur.";
  }
} catch (error) {
  saveFailed = true;
  protectedInvalidSave = typeof saved === "string";
  status.textContent = protectedInvalidSave
    ? "La sauvegarde existante est invalide et ne sera pas remplacée automatiquement. Exporte ta nouvelle carte avant de quitter, ou choisis Recommencer."
    : "Impossible de charger la sauvegarde. Exporte ton travail avant de quitter ; l’enregistrement peut être indisponible.";
}

function save() {
  if (protectedInvalidSave) return;
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
    saveFailed = false;
    status.textContent = "Enregistré dans ce navigateur sur cet appareil.";
  } catch (error) {
    saveFailed = true;
    status.textContent = "Enregistrement impossible. Exporte ta partie avant de quitter pour éviter de perdre ton travail.";
  }
}

function checkpoint() {
  history.push(JSON.stringify(state));
  if (history.length > 30) history.shift();
}

function changed() {
  review.hidden = true;
  el("#palette-message").textContent = "";
  renderBoard();
  save();
}

function allCards() {
  return [...cards, ...state.personal];
}

function cardText(id) {
  return allCards().find((card) => card.id === id)?.text || "";
}

function availableCards() {
  return cards.filter((card) => !state.selected.includes(card.id) &&
    (!card.requires || card.requires.every((id) => state.selected.includes(id))));
}

function renderBoard() {
  const available = availableCards();
  palette.innerHTML = available.map((card) =>
    `<button type="button" class="palette-card" data-add="${card.id}" aria-label="Ajouter : ${escapeHtml(card.text)}"><span>${escapeHtml(card.text)}</span><span aria-hidden="true">+</span></button>`
  ).join("");
  el("#palette-empty").hidden = available.length > 0;
  el("#card-count").textContent = `${state.selected.length} carte${state.selected.length === 1 ? "" : "s"}`;
  if (state.selected.length === 0) {
    board.innerHTML = '<div class="empty-board"><b aria-hidden="true">✳</b>Ta carte est encore vide.<br>Ajoute une première idée pour commencer.</div>';
    board.style.height = "440px";
    board.style.minWidth = "";
  } else {
    board.innerHTML = state.selected.map((id) => {
      const text = cardText(id);
      const options = categories.map((category) => `<option ${state.categories[id] === category ? "selected" : ""}>${escapeHtml(category)}</option>`).join("");
      const target = linkSource && id !== linkSource;
      return `<div class="board-card${id === linkSource ? " is-source" : ""}${target ? " is-target" : ""}" data-card="${id}"><div class="board-card-title"><span>${escapeHtml(text)}</span><button type="button" class="remove-card" data-remove="${id}" aria-label="Retirer : ${escapeHtml(text)}">×</button></div><label>Classer « ${escapeHtml(text)} »<select data-category="${id}">${options}</select></label><div class="board-card-actions"><button type="button" data-move="${id}" aria-label="Déplacer : ${escapeHtml(text)}">✥ Déplacer</button>${target ? `<button type="button" data-target="${id}" aria-label="Choisir comme arrivée : ${escapeHtml(text)}">Choisir comme arrivée</button>` : `<button type="button" data-connect="${id}" aria-label="Relier cette carte : ${escapeHtml(text)}">↗ Relier cette carte</button>`}</div></div>`;
    }).join("");
    layoutCards();
  }
  const options = '<option value="">Choisir une carte</option>' + state.selected.map((id) => `<option value="${id}">${escapeHtml(cardText(id))}</option>`).join("");
  for (const selector of ["#link-from", "#link-to"]) {
    const select = el(selector);
    const previous = select.value;
    select.innerHTML = options;
    select.value = state.selected.includes(previous) ? previous : "";
  }
  el("#links-list").innerHTML = state.links.map((link, index) =>
    `<li><span>${escapeHtml(cardText(link.from))} → ${escapeHtml(cardText(link.to))}${link.kind === "related" ? "" : ` (ancien lien : ${link.kind === "allows" ? "permet de" : "utilise"})`}${state.personal.some((card) => card.id === link.from || card.id === link.to) ? " (lien non vérifiable)" : ""}</span><button type="button" class="remove-link" data-unlink="${index}" aria-label="Supprimer le lien ${escapeHtml(cardText(link.from))} vers ${escapeHtml(cardText(link.to))}">×</button></li>`
  ).join("");
  el("#undo-button").disabled = history.length === 0;
  requestAnimationFrame(drawConnections);
}

function overlaps(point, size, other) {
  const gap = 6;
  return point.x < other.x + other.width + gap && point.x + size.width + gap > other.x &&
    point.y < other.y + other.height + gap && point.y + size.height + gap > other.y;
}

function freePosition(desired, size, occupied, allowAdjust = true) {
  const width = board.clientWidth;
  const point = { x: Math.max(12, Math.min(desired.x, width - size.width - 12)), y: Math.max(12, Math.min(desired.y, 19500)) };
  if (!occupied.some((other) => overlaps(point, size, other))) return point;
  if (!allowAdjust) return null;
  const maxHeight = Math.max(size.height, ...occupied.map((other) => other.height));
  const columns = Math.max(1, Math.floor((width - 24) / (size.width + 12)));
  const candidates = [];
  for (let row = 0; row <= state.selected.length; row++) {
    for (let column = 0; column < columns; column++) {
      const candidate = { x: 12 + column * (size.width + 18), y: 12 + row * (maxHeight + 18) };
      if (candidate.x + size.width <= width - 12 && candidate.y <= 19500 &&
          !occupied.some((other) => overlaps(candidate, size, other))) candidates.push(candidate);
    }
  }
  candidates.sort((a, b) => Math.hypot(a.x - point.x, a.y - point.y) - Math.hypot(b.x - point.x, b.y - point.y));
  return candidates[0] || null;
}

function layoutCards() {
  const occupied = [];
  const elements = [...board.querySelectorAll(".board-card")];
  board.style.minWidth = `${Math.max(720, ...elements.map((card) =>
    (state.positions[card.dataset.card]?.x || 0) + card.offsetWidth + 12
  ))}px`;
  for (const [index, card] of elements.entries()) {
    const id = card.dataset.card;
    const size = { width: card.offsetWidth, height: card.offsetHeight };
    const columns = Math.max(1, Math.floor((board.clientWidth - 24) / (size.width + 18)));
    const desired = state.positions[id] || { x: 12 + (index % columns) * (size.width + 18), y: 12 + Math.floor(index / columns) * (size.height + 18) };
    const point = freePosition(desired, size, occupied);
    if (!point) {
      el("#interaction-message").textContent = "Le plateau est plein : retire une carte pour continuer.";
      continue;
    }
    state.positions[id] = point;
    card.style.left = `${point.x}px`;
    card.style.top = `${point.y}px`;
    occupied.push({ ...point, ...size });
  }
  board.style.height = `${Math.max(440, ...occupied.map((item) => item.y + item.height + 240))}px`;
}

function moveCard(id, desired, adjust = true) {
  const card = board.querySelector(`[data-card="${id}"]`);
  if (!card) return false;
  const size = { width: card.offsetWidth, height: card.offsetHeight };
  const occupied = state.selected.filter((other) => other !== id).map((other) => {
    const element = board.querySelector(`[data-card="${other}"]`);
    return { ...state.positions[other], width: element.offsetWidth, height: element.offsetHeight };
  });
  const point = freePosition(desired, size, occupied, adjust);
  if (!point || (point.x === state.positions[id].x && point.y === state.positions[id].y)) {
    el("#interaction-message").textContent = "Impossible ici : une autre carte ou le bord bloque le passage.";
    return false;
  }
  checkpoint();
  state.positions[id] = point;
  changed();
  el("#interaction-message").textContent = `Carte déplacée : ${cardText(id)}.`;
  return true;
}

function drawConnections() {
  board.querySelector(".board-lines")?.remove();
  if (!state.links.length) return;
  const namespace = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(namespace, "svg");
  svg.classList.add("board-lines");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = '<defs><marker id="arrow" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto" markerUnits="strokeWidth"><path d="M0 0 L7 3.5 L0 7 Z" fill="#d77e5d"/></marker></defs>';
  const bounds = board.getBoundingClientRect();
  for (const link of state.links) {
    const from = board.querySelector(`[data-card="${link.from}"]`)?.getBoundingClientRect();
    const to = board.querySelector(`[data-card="${link.to}"]`)?.getBoundingClientRect();
    if (!from || !to) continue;
    const x1 = from.left + from.width / 2 - bounds.left;
    const y1 = from.top + from.height / 2 - bounds.top;
    const x2 = to.left + to.width / 2 - bounds.left;
    const y2 = to.top + to.height / 2 - bounds.top;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const start = Math.min(dx ? from.width / 2 / Math.abs(dx) : Infinity, dy ? from.height / 2 / Math.abs(dy) : Infinity);
    const end = Math.min(dx ? to.width / 2 / Math.abs(dx) : Infinity, dy ? to.height / 2 / Math.abs(dy) : Infinity);
    const line = document.createElementNS(namespace, "line");
    line.setAttribute("x1", x1 + dx * start);
    line.setAttribute("y1", y1 + dy * start);
    line.setAttribute("x2", x2 - dx * (end + 0.02));
    line.setAttribute("y2", y2 - dy * (end + 0.02));
    line.setAttribute("stroke", "#d77e5d");
    line.setAttribute("stroke-width", "2");
    line.setAttribute("marker-end", "url(#arrow)");
    svg.append(line);
  }
  board.prepend(svg);
}

if (typeof ResizeObserver !== "undefined") new ResizeObserver(drawConnections).observe(board);
else window.addEventListener("resize", drawConnections);

function addCard(id, point) {
  if (!availableCards().some((card) => card.id === id)) return;
  const before = new Set(availableCards().map((card) => card.id));
  checkpoint();
  state.selected.push(id);
  state.categories[id] = categories[0];
  if (point) state.positions[id] = point;
  changed();
  el("#palette-message").textContent = availableCards().some((card) => !before.has(card.id))
    ? "De nouvelles cartes sont disponibles." : "";
  board.querySelector(`[data-category="${id}"]`).focus();
}

palette.addEventListener("click", (event) => {
  const button = event.target.closest("[data-add]");
  if (button) addCard(button.dataset.add);
});

board.addEventListener("click", (event) => {
  const connect = event.target.closest("[data-connect]");
  if (connect) {
    startLink(connect.dataset.connect);
    return;
  }
  const target = event.target.closest("[data-target]");
  if (target) {
    chooseDestination(target.dataset.target);
    return;
  }
  const move = event.target.closest("[data-move]");
  if (move) {
    cancelLink(false);
    movingId = move.dataset.move;
    el("#move-title").textContent = `Déplacer : ${cardText(movingId)}. Utilise les flèches ou glisse la poignée.`;
    el("#move-controls").hidden = false;
    el("#move-controls [data-direction]").focus();
    return;
  }
  const button = event.target.closest("[data-remove]");
  if (!button) {
    const card = event.target.closest("[data-card]");
    if (card && linkSource && card.dataset.card !== linkSource && !event.target.closest("button,select,label")) chooseDestination(card.dataset.card);
    return;
  }
  const id = button.dataset.remove;
  const count = state.links.filter((link) => link.from === id || link.to === id).length;
  if (count && !confirm(`Retirer cette carte supprimera aussi ${count} lien(s). Continuer ?`)) return;
  checkpoint();
  state.selected = state.selected.filter((selected) => selected !== id);
  state.links = state.links.filter((link) => link.from !== id && link.to !== id);
  delete state.categories[id];
  delete state.positions[id];
  state.personal = state.personal.filter((card) => card.id !== id);
  if (linkSource === id) cancelLink(false);
  if (movingId === id) closeMoveControls();
  changed();
  const replacement = palette.querySelector(`[data-add="${id}"]`);
  (replacement || el("#carte-title")).focus();
});

function closeMoveControls() {
  movingId = null;
  el("#move-controls").hidden = true;
}

el("#move-controls").addEventListener("click", (event) => {
  const button = event.target.closest("[data-direction]");
  if (!button || !movingId) return;
  const delta = { up: [0, -30], down: [0, 30], left: [-30, 0], right: [30, 0] }[button.dataset.direction];
  const point = state.positions[movingId];
  moveCard(movingId, { x: point.x + delta[0], y: point.y + delta[1] }, false);
  button.focus();
});

el("#move-done").addEventListener("click", () => {
  const id = movingId;
  closeMoveControls();
  if (id) board.querySelector(`[data-move="${id}"]`)?.focus();
});

board.addEventListener("change", (event) => {
  const select = event.target.closest("[data-category]");
  if (!select || !categories.includes(select.value)) return;
  checkpoint();
  state.categories[select.dataset.category] = select.value;
  changed();
  board.querySelector(`[data-category="${select.dataset.category}"]`).focus();
});

el("#link-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const from = el("#link-from").value;
  const to = el("#link-to").value;
  if (!from || !to || from === to) {
    el("#link-message").textContent = "Choisis deux cartes différentes pour créer un lien.";
    return;
  }
  linkSource = from;
  chooseDestination(to);
});

function startLink(id) {
  if (state.selected.length < 2) {
    el("#interaction-message").textContent = "Pose au moins deux cartes pour les relier.";
    return;
  }
  closeMoveControls();
  linkSource = id;
  el("#cancel-selection").hidden = false;
  el("#interaction-message").textContent = `Départ : ${cardText(id)}. Choisis la carte d’arrivée.`;
  renderBoard();
  const firstTarget = board.querySelector("[data-target]");
  if (firstTarget) firstTarget.focus();
}

function cancelLink(restoreFocus = true) {
  const source = linkSource;
  linkSource = null;
  el("#cancel-selection").hidden = true;
  el("#interaction-message").textContent = "";
  el("#link-message").textContent = "";
  renderBoard();
  if (restoreFocus && source) board.querySelector(`[data-connect="${source}"]`)?.focus();
}

function chooseDestination(id) {
  if (!linkSource || id === linkSource || !state.selected.includes(id)) {
    el("#interaction-message").textContent = "Choisis deux cartes différentes.";
    return;
  }
  const from = linkSource;
  const to = id;
  const personal = state.personal.some((card) => card.id === from || card.id === to);
  if (!personal && !linkGroups.some((group) => group.includes(from) && group.includes(to))) {
    el("#cancel-selection").hidden = false;
    el("#interaction-message").textContent = `Départ : ${cardText(from)}. Choisis une autre carte d’arrivée.`;
    renderBoard();
    el("#link-error").showModal();
    return;
  }
  if (state.links.some((link) => link.from === from && link.to === to)) {
    cancelLink(false);
    el("#interaction-message").textContent = "Ce lien existe déjà.";
    board.querySelector(`[data-connect="${from}"]`)?.focus();
    return;
  }
  if (state.links.length >= 200) {
    cancelLink(false);
    el("#interaction-message").textContent = "La limite de liens est atteinte.";
    board.querySelector(`[data-connect="${from}"]`)?.focus();
    return;
  }
  checkpoint();
  state.links.push({ from, to, kind: "related" });
  linkSource = null;
  el("#cancel-selection").hidden = true;
  el("#interaction-message").textContent = personal
    ? "Lien créé avec une ancienne carte personnelle : ce lien ne peut pas être vérifié."
    : "Lien créé. Cela ne vérifie pas si le lien est juste en mathématiques.";
  el("#link-message").textContent = "";
  changed();
  board.querySelector(`[data-connect="${to}"]`)?.focus();
}

el("#close-link-error").addEventListener("click", () => el("#link-error").close());
el("#link-error").addEventListener("close", () => {
  if (linkSource) board.querySelector(`[data-connect="${linkSource}"]`)?.focus();
});
el("#cancel-selection").addEventListener("click", () => cancelLink());

document.addEventListener("pointerdown", (event) => {
  if (event.button !== 0 || gesture) return;
  const control = event.target.closest("[data-add], [data-move], [data-connect]");
  if (!control || control.disabled) return;
  const kind = control.dataset.add ? "add" : control.dataset.move ? "move" : "connect";
  const id = control.dataset.add || control.dataset.move || control.dataset.connect;
  gesture = { kind, id, control, pointerId: event.pointerId, x: event.clientX, y: event.clientY, dragging: false };
  control.setPointerCapture(event.pointerId);
});

document.addEventListener("pointermove", (event) => {
  if (!gesture || event.pointerId !== gesture.pointerId) return;
  const dx = event.clientX - gesture.x;
  const dy = event.clientY - gesture.y;
  if (!gesture.dragging && Math.hypot(dx, dy) < 8) return;
  if (!gesture.dragging) {
    gesture.dragging = true;
    if (gesture.kind === "add") {
      gesture.ghost = document.createElement("div");
      gesture.ghost.className = "drag-ghost";
      gesture.ghost.textContent = cardText(gesture.id);
      document.body.append(gesture.ghost);
    } else if (gesture.kind === "move") {
      gesture.card = board.querySelector(`[data-card="${gesture.id}"]`);
      gesture.card.classList.add("dragging-card");
    } else {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.classList.add("drag-line-layer");
      svg.setAttribute("aria-hidden", "true");
      svg.innerHTML = '<defs><marker id="drag-arrow" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path d="M0 0 L7 3.5 L0 7 Z" fill="#d77e5d"/></marker></defs><line stroke="#d77e5d" stroke-width="2" stroke-dasharray="5 4" marker-end="url(#drag-arrow)"/>';
      board.append(svg);
      gesture.ghost = svg;
    }
  }
  if (gesture.kind === "add") {
    gesture.ghost.style.left = `${event.clientX + 12}px`;
    gesture.ghost.style.top = `${event.clientY + 12}px`;
  } else if (gesture.kind === "move") {
    gesture.card.style.transform = `translate(${dx}px, ${dy}px)`;
    drawConnections();
  } else {
    const bounds = board.getBoundingClientRect();
    const source = board.querySelector(`[data-card="${gesture.id}"]`).getBoundingClientRect();
    const line = gesture.ghost.querySelector("line");
    line.setAttribute("x1", source.left + source.width / 2 - bounds.left);
    line.setAttribute("y1", source.top + source.height / 2 - bounds.top);
    line.setAttribute("x2", event.clientX - bounds.left);
    line.setAttribute("y2", event.clientY - bounds.top);
  }
});

function finishGesture(event, cancelled = false) {
  if (!gesture || event.pointerId !== gesture.pointerId) return;
  const current = gesture;
  gesture = null;
  if (!current.dragging) return;
  suppressClick = true;
  setTimeout(() => { suppressClick = false; }, 0);
  current.ghost?.remove();
  if (current.card) {
    current.card.style.transform = "";
    current.card.classList.remove("dragging-card");
  }
  if (cancelled) {
    drawConnections();
    el("#interaction-message").textContent = "Action annulée.";
    return;
  }
  const viewport = el("#board-viewport").getBoundingClientRect();
  const inside = event.clientX >= viewport.left && event.clientX <= viewport.right &&
    event.clientY >= viewport.top && event.clientY <= viewport.bottom;
  if (current.kind === "add") {
    if (inside) {
      const bounds = board.getBoundingClientRect();
      addCard(current.id, { x: event.clientX - bounds.left - 120, y: event.clientY - bounds.top - 40 });
    } else el("#interaction-message").textContent = "Dépose la carte dans l’espace de réflexion.";
  } else if (current.kind === "move") {
    if (inside) {
      const original = state.positions[current.id];
      moveCard(current.id, { x: original.x + event.clientX - current.x, y: original.y + event.clientY - current.y });
      board.querySelector(`[data-move="${current.id}"]`)?.focus();
    } else {
      drawConnections();
      el("#interaction-message").textContent = "Dépose la carte dans l’espace de réflexion.";
    }
  } else {
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest("[data-card]");
    if (inside && target && target.dataset.card !== current.id) {
      linkSource = current.id;
      chooseDestination(target.dataset.card);
    } else {
      drawConnections();
      el("#interaction-message").textContent = "Dépose la flèche sur une autre carte.";
    }
  }
}

document.addEventListener("pointerup", (event) => finishGesture(event));
document.addEventListener("pointercancel", (event) => finishGesture(event, true));
document.addEventListener("click", (event) => {
  if (suppressClick && event.detail !== 0) {
    event.preventDefault();
    event.stopPropagation();
  }
}, true);
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  if (el("#link-error").open) {
    event.preventDefault();
    el("#link-error").close();
    return;
  }
  if (gesture?.dragging) finishGesture({ pointerId: gesture.pointerId }, true);
  else if (linkSource) cancelLink();
  else if (movingId) {
    const id = movingId;
    closeMoveControls();
    board.querySelector(`[data-move="${id}"]`)?.focus();
  }
});

el("#links-list").addEventListener("click", (event) => {
  const button = event.target.closest("[data-unlink]");
  if (!button) return;
  checkpoint();
  state.links.splice(Number(button.dataset.unlink), 1);
  changed();
  el("#link-form button").focus();
});

el("#undo-button").addEventListener("click", () => {
  if (!history.length) return;
  if (linkSource) cancelLink(false);
  closeMoveControls();
  const previous = JSON.parse(history.pop());
  previous.notes = state.notes;
  previous.answer = state.answer;
  previous.help = state.help;
  state = previous;
  changed();
  el("#interaction-message").textContent = "Dernière action annulée.";
  (history.length ? el("#undo-button") : el("#review-button")).focus();
});

el("#review-button").addEventListener("click", () => {
  const messages = [];
  if (state.selected.includes("badSum")) messages.push("<strong>EC = AC + AE :</strong> AC est composé de AE et EC. Donc AC = AE + EC ; pour trouver EC, on soustrait AE à AC.");
  if (state.selected.includes("badRatio")) messages.push("<strong>AD / DB = AE / AC :</strong> Dans AD / DB, les longueurs correspondantes sont AE et EC : AD / DB = AE / EC. Pour AE / AC, utilise AD / AB.");
  if (state.selected.includes("pythagoras")) messages.push("<strong>Théorème de Pythagore :</strong> Aucun angle droit n’est indiqué : on ne peut pas appliquer Pythagore ici.");
  if (state.selected.includes("ratio1")) messages.push("<strong>AD / AB = AE / AC :</strong> Cette proportion est utilisable avec les alignements et le parallélisme donnés. Vérifie comment tu l’utilises dans ton raisonnement.");
  if (state.selected.includes("ratio2")) messages.push("<strong>DB / AB = EC / AC :</strong> Cette proportion est utilisable dans cette figure. Vérifie comment tu l’utilises dans ton raisonnement.");
  if (!messages.length) messages.push("Aucune des cartes que je sais repérer n’est présente. Ce retour ne permet pas de juger ta piste.");
  messages.push("Ce retour ne vérifie pas les autres cartes, les liens, les catégories, les cartes personnelles ou le carnet. Même sans erreur repérée, il ne valide pas ton raisonnement complet.");
  review.innerHTML = messages.map((message) => `<p>${message}</p>`).join("");
  review.hidden = false;
});

notes.value = state.notes;
notes.addEventListener("input", () => { state.notes = notes.value; save(); });
answer.value = state.answer;
answer.addEventListener("input", () => { state.answer = answer.value; el("#answer-feedback").textContent = ""; save(); });

el("#answer-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const input = state.answer.trim().replace(",", ".");
  const feedback = el("#answer-feedback");
  if (!input) feedback.textContent = "Écris une longueur avant de vérifier.";
  else if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(input)) feedback.textContent = "Format non reconnu : écris un nombre, par exemple 2,5. L’unité cm est déjà indiquée.";
  else if (Number(input) === 3) feedback.textContent = "EC = 3 cm : résultat correct ! Cela ne vérifie pas ton raisonnement.";
  else feedback.textContent = "Ce n’est pas la longueur attendue. Tu peux revoir ta piste, demander une aide ou réessayer.";
});

document.querySelectorAll("[data-help]").forEach((details) => {
  details.open = state.help.includes(details.dataset.help);
  details.addEventListener("toggle", () => {
    const id = details.dataset.help;
    if (details.open && !state.help.includes(id)) {
      state.help.push(id);
      save();
    }
  });
});

el("#example-check").addEventListener("click", () => {
  const value = el("#example-answer").value.trim().replace(",", ".");
  el("#example-feedback").textContent = /^\d+(?:\.\d*)?$/.test(value) && Number(value) === 6 ? "Oui ! PQ = PS + SQ = 3 + 3 = 6 cm." : "Pense aux deux parties de [PQ] : PS et SQ. Tu peux les additionner.";
});

el("#show-solution").addEventListener("click", () => {
  el("#solution").hidden = false;
  el("#show-solution").hidden = true;
});

el("#export-button").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "ma-carte-des-pistes.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

el("#import-file").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    if (file.size > 200000) throw new Error("Fichier trop volumineux");
    const imported = JSON.parse(await file.text());
    if (!validState(imported)) throw new Error("Format de partie invalide");
    if (!confirm(`Importer cette partie (${imported.selected.length} carte(s), ${imported.links.length} lien(s)) remplacera la partie actuelle. Exporte-la d’abord si tu veux la conserver. Continuer ?`)) return;
    state = { ...imported, positions: imported.positions || {} };
    protectedInvalidSave = false;
    history = [];
    linkSource = null;
    el("#cancel-selection").hidden = true;
    closeMoveControls();
    notes.value = state.notes;
    answer.value = state.answer;
    document.querySelectorAll("[data-help]").forEach((details) => { details.open = state.help.includes(details.dataset.help); });
    review.hidden = true;
    el("#answer-feedback").textContent = "";
    el("#palette-message").textContent = "";
    renderBoard();
    save();
  } catch (error) {
    status.textContent = `Import impossible : ${error.message}. Ta partie actuelle est conservée.`;
  } finally {
    event.target.value = "";
  }
});

el("#reset-button").addEventListener("click", () => {
  if (!confirm("Recommencer effacera la carte, les liens et les notes de cette maquette. Exporte ta partie d’abord si tu veux la conserver. Continuer ?")) return;
  state = initialState();
  protectedInvalidSave = false;
  history = [];
  linkSource = null;
  el("#cancel-selection").hidden = true;
  closeMoveControls();
  notes.value = "";
  answer.value = "";
  document.querySelectorAll("[data-help]").forEach((details) => { details.open = false; });
  el("#answer-feedback").textContent = "";
  el("#solution").hidden = true;
  el("#show-solution").hidden = false;
  el("#solution-details").open = false;
  changed();
});

window.addEventListener("beforeunload", (event) => {
  if (saveFailed) event.preventDefault();
});

renderBoard();
