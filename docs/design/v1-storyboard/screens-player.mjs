import { C, triangle } from "./lib.mjs";

const GUIDED = "C · Guided exercise (easy level)";
const LEVELS = "D · Intermediate and expert levels";
const OTHER = "E · Flashcards and figures";
const END = "F · Session end";

const queue = (c, left = 8) => c.sessionHeader("Séance du jour", `Encore ${left} questions`);

// Left column shared by every exercise screen: statement, data and figure stay visible.
function problem(c) {
  c.panel(20, 102, 330, 678);
  c.title(40, 140, "Une longueur à retrouver", 21);
  let y = c.para(40, 154, 290, "Dans le triangle ABC, D appartient au segment [AB] et E appartient au segment [AC]. Les droites (DE) et (BC) sont parallèles.", { size: 14 });
  let x = 40;
  for (const known of ["AD = 4 cm", "DB = 2 cm", "AE = 6 cm"]) x += c.chip(x, y + 10, known, { size: 13 }) + 8;
  y += 52;
  c.para(40, y, 290, "Objectif : trouver la longueur EC.", { size: 14, weight: 700, fill: C.ink });
  c.rect(34, 330, 302, 250, { rx: 9, fill: C.softer });
  triangle(c, 46, 342, 278, 226);
  c.text(40, 600, "Figure non nécessairement à l’échelle.", { size: 12, fill: C.muted });
  c.text(40, 624, "Description de la figure ▸", { size: 12, weight: 700, fill: C.primary });
}

const slotStyle = {
  empty: { stroke: "#7d9a85", dash: "6 5", fill: "#f9fcf6" },
  selected: { stroke: "#7d9a85", dash: "6 5", fill: "#f9fcf6" },
  filled: { stroke: "#7d9a85", fill: "#f9fcf6" },
  fixed: { stroke: C.primary, fill: C.soft },
  ok: { stroke: C.ok, fill: C.soft },
  bad: { stroke: C.accent, fill: C.accentSoft },
};

function slot(c, x, y, w, h, label, content, state = content ? "filled" : "empty") {
  const st = slotStyle[state];
  if (state === "selected") c.rect(x - 5, y - 5, w + 10, h + 10, { rx: 13, fill: "none", stroke: C.focus, sw: 3 });
  c.rect(x, y, w, h, { rx: 10, fill: st.fill, stroke: st.stroke, sw: 2, dash: st.dash });
  c.text(x + 12, y + 20, label, { size: 12, weight: 700, fill: C.ink, max: w - 24 });
  const tag = { fixed: "déjà posée", ok: "✓ correct", bad: "✕ à revoir", filled: "Retirer ✕" }[state];
  if (tag) c.text(x + w - 12, y + 20, state === "bad" && !content ? "✕ à compléter" : tag, { size: 11, weight: 700, fill: state === "bad" ? C.accent : C.ok, anchor: "end" });
  const inner = y + 28, ih = h - 36;
  if (content) {
    c.rect(x + 9, inner, w - 18, ih, { rx: 7, fill: C.surface, stroke: C.border });
    const th = c.height(w - 40, content, { size: 13, weight: 700, lh: 1.3 });
    c.para(x + 20, inner + (ih - th) / 2, w - 40, content, { size: 13, weight: 700, fill: C.ink, lh: 1.3, anchor: "middle" });
  } else {
    c.text(x + w / 2, inner + ih / 2 + 5, state === "selected" ? "Choisis une carte →" : "Emplacement vide", { size: 13, fill: C.muted, anchor: "middle", weight: state === "selected" ? 700 : 400 });
  }
}

const arrow = (c, d) => c.path(d, { stroke: "#b9603f", sw: 2, arrow: true });

function stageHead(c, title, description) {
  c.panel(366, 102, 580, 678);
  c.title(388, 138, title, 22);
  c.para(388, 148, 536, description, { size: 13.5 });
}

// Board of the "recognise" stage from the example exercise.
function board(c, { parallel, theorem, ratio, states = {}, y = 202 }) {
  slot(c, 388, y, 256, 92, "Les alignements", "A, D, B alignés et A, E, C alignés", states.alignment ?? "fixed");
  slot(c, 668, y, 256, 92, "Les droites", parallel, states.parallel ?? (parallel ? "filled" : "empty"));
  slot(c, 476, y + 120, 360, 80, "Le théorème", theorem, states.theorem ?? (theorem ? "filled" : "empty"));
  slot(c, 476, y + 228, 360, 92, "Une proportion", ratio, states.ratio ?? (ratio ? "filled" : "empty"));
  arrow(c, `M516 ${y + 92} V${y + 106} H600 V${y + 118}`);
  arrow(c, `M796 ${y + 92} V${y + 106} H712 V${y + 118}`);
  arrow(c, `M656 ${y + 200} V${y + 226}`);
}

const paper = "Conseil : avant de vérifier, écris ton raisonnement sur une feuille. Facultatif, non contrôlé par l’application.";

function footer(c, { verify = "primary" } = {}) {
  c.notice(388, 648, 536, paper, { tone: "plain", size: 12.5 });
  c.button(388, 718, 170, 44, "Vérifier", { kind: verify, key: "V" });
  c.button(570, 718, 190, 44, "Voir la solution");
}

const RECOGNISE_CARDS = [
  ["(DE) perpendiculaire à (BC)"], ["A, D, B alignés et A, E, C alignés", "used"], ["Théorème de Pythagore"],
  ["{AD/AB} = {AE/AC}"], ["(DE) parallèle à (BC)"], ["{AD/AE} = {AC/AB}"], ["Théorème de Thalès"], ["{AB/AD} = {AC/AE}"],
];

function cardBank(c, cards, { intro = "Certaines cartes ne servent pas.", h = 58 } = {}) {
  c.panel(962, 102, 298, 678);
  c.title(980, 136, "Cartes", 20);
  c.text(980, 158, intro, { size: 12.5, fill: C.muted, max: 260 });
  cards.forEach(([content, state], i) => {
    const y = 172 + i * (h + 8);
    const used = state === "used";
    if (state === "focus") c.rect(976, y - 4, 270, h + 8, { rx: 12, fill: "none", stroke: C.focus, sw: 3 });
    c.rect(980, y, 262, h, { rx: 9, fill: used ? "#eef1eb" : C.surface, stroke: used ? "#d5ddd2" : "#8aa891" });
    const th = c.height(210, content, { size: 13, weight: 700, lh: 1.25 });
    c.para(992, y + (h - th) / 2, 214, content, { size: 13, weight: 700, lh: 1.25, fill: used ? "#647268" : C.ink });
    // A neutral word, not a tick: a placed card is not necessarily correct.
    c.text(1232, y + h / 2 + (used ? 4 : 6), used ? "posée" : "+", { size: used ? 11 : 18, fill: used ? "#647268" : C.primary, anchor: "end" });
  });
}

const RATINGS = [
  ["1", "À revoir", "Je n’ai pas réussi seul, ou j’ai eu besoin de la réponse."],
  ["2", "Difficile", "J’ai réussi seul, avec effort."],
  ["3", "Bien", "J’ai réussi seul, avec quelques hésitations."],
  ["4", "Facile", "J’ai réussi seul, facilement."],
];

function ratingColumn(c, { x = 962, w = 298, chosen, intro, help = true } = {}) {
  c.panel(x, 102, w, 678);
  c.title(x + 18, 138, "Comment ça s’est passé ?", 20);
  let y = c.para(x + 18, 150, w - 36, intro ?? "C’est toi qui juges. Ta note sert à choisir la date de la prochaine révision.", { size: 13 }) + 12;
  for (const [key, name, text] of RATINGS) {
    const on = chosen === key;
    c.rect(x + 16, y, w - 32, 82, { rx: 10, fill: on ? C.soft : C.surface, stroke: on ? C.primary : "#8aa891", sw: on ? 2 : 1 });
    c.rect(x + 28, y + 12, 24, 24, { rx: 5, fill: "#eef1eb", stroke: "#9fb3a4" });
    c.text(x + 40, y + 29, key, { size: 13, weight: 700, fill: C.ink, anchor: "middle" });
    c.text(x + 64, y + 30, name, { size: 16, weight: 700, fill: C.ink });
    c.para(x + 64, y + 38, w - 92, text, { size: 12.5, lh: 1.35 });
    y += 92;
  }
  if (help) c.notice(x + 16, y + 8, w - 32, "Tu as eu besoin de la solution ou du 3ᵉ indice ? Choisis « À revoir ».", { tone: "plain", size: 12.5 });
}

const THALES_SOLUTION = [
  "A, D, B sont alignés et A, E, C sont alignés ; (DE) et (BC) sont parallèles.",
  "Le théorème de Thalès donne {AD/AB} = {AE/AC}.",
];

function givenBlock(c, y) {
  return c.notice(388, y, 536, "Ce qui est déjà établi : d’après le théorème de Thalès, {AD/AB} = {AE/AC}.", { tone: "info", size: 13.5 });
}

export default [
  {
    id: "08", file: "08-guided-easy", flow: GUIDED, title: "Placing cards",
    draw(c) {
      c.window();
      queue(c);
      problem(c);
      stageHead(c, "Choisir une méthode", "Quelles données permettent d’utiliser un théorème et d’écrire une proportion ?");
      board(c, { states: { parallel: "selected" } });
      c.text(656, 558, "Emplacement choisi : Les droites. Choisis une carte. (Échap pour annuler)", { size: 13, weight: 700, fill: C.ink, anchor: "middle", max: 536 });
      c.text(656, 582, "Tu peux aussi faire glisser une carte sur un emplacement.", { size: 12.5, fill: C.muted, anchor: "middle" });
      footer(c);
      cardBank(c, RECOGNISE_CARDS);
      c.marker(1, 336, 342).marker(2, 392, 204).marker(3, 920, 196).marker(4, 964, 200).marker(5, 370, 668).marker(6, 1088, 42);
    },
    notes: [
      "Statement, data and figure stay on screen: no scrolling between the data and the cards.",
      "Easy level: the fixed card is already placed and locked. No level name and no level buttons.",
      "Click or Enter on a slot, then on a card. Drag and drop is optional. Arrows are predefined.",
      "8 cards here: 5 correct or acceptable (one already placed) and 3 of the distractors, shuffled. A card fills one slot only.",
      "Paper-first prompt, always optional.",
      "Ends the session at any time. An unrated question keeps its draft and records no review.",
    ],
    next: "Vérifier → 09 (something to revise) or 11 (all correct).",
    questions: ["Q2"],
  },
  {
    id: "09", file: "09-guided-check", flow: GUIDED, title: "Check, hints and diagnostics",
    draw(c) {
      c.window();
      queue(c);
      problem(c);
      stageHead(c, "Choisir une méthode", "Quelles données permettent d’utiliser un théorème et d’écrire une proportion ?");
      board(c, { parallel: "(DE) parallèle à (BC)", theorem: "Théorème de Pythagore", states: { parallel: "ok", theorem: "bad", ratio: "bad" } });
      c.rect(388, 538, 536, 166, { rx: 10, fill: C.warn });
      c.text(406, 562, "2 emplacements à revoir. Tes cartes restent en place.", { size: 14, weight: 700, fill: C.warnText });
      c.text(406, 590, "Le théorème", { size: 12.5, weight: 700, fill: C.ink });
      c.para(406, 596, 340, "Aucun angle droit n’est indiqué ; on ne peut donc pas appliquer le théorème de Pythagore ici.", { size: 12.5, lh: 1.35 });
      c.button(768, 588, 140, 34, "Voir l’indice 1/3", { size: 12.5 });
      c.path("M406 638 h500", { stroke: "#e3c89b", sw: 1 });
      c.text(406, 660, "Une proportion · indice 1 sur 3", { size: 12.5, weight: 700, fill: C.ink });
      c.text(406, 682, "Compare les côtés correspondants des deux triangles.", { size: 12.5 });
      c.button(768, 656, 140, 34, "Voir l’indice 2/3", { size: 12.5 });
      c.button(388, 718, 170, 44, "Vérifier", { kind: "primary", key: "V" });
      c.button(570, 718, 190, 44, "Voir la solution");
      cardBank(c, RECOGNISE_CARDS.map(([t]) => [t, ["A, D, B alignés et A, E, C alignés", "(DE) parallèle à (BC)", "Théorème de Pythagore"].includes(t) ? "used" : undefined]));
      c.marker(1, 836, 322).marker(2, 370, 562).marker(3, 760, 590).marker(4, 760, 660);
    },
    notes: [
      "Each slot says ✓ or ✕ in words, not by colour alone. The arrows are not graded.",
      "Summary is announced (aria-live). A wrong card shows its diagnostic; an empty slot just offers a hint.",
      "Hints are per slot, three steps: observe, method, answer. They are not recorded.",
      "The button names the next hint, so the learner knows how many remain. Changing a card asks for a new check before showing fresh help.",
    ],
    next: "Fix and Vérifier again → 11. Or “Voir la solution” → 10.",
  },
  {
    id: "10", file: "10-solution", flow: GUIDED, title: "Solution opened",
    draw(c) {
      c.window();
      queue(c);
      problem(c);
      stageHead(c, "Choisir une méthode", "Quelles données permettent d’utiliser un théorème et d’écrire une proportion ?");
      board(c, { parallel: "(DE) parallèle à (BC)", theorem: "Théorème de Pythagore" });
      c.notice(388, 548, 536, "La solution ne modifie pas tes cartes : tu peux encore comparer et corriger.", { tone: "plain" });
      footer(c);
      c.panel(962, 102, 298, 678);
      c.title(980, 138, "Une solution", 20);
      c.text(1240, 137, "Fermer ✕", { size: 12, weight: 700, fill: C.primary, anchor: "end" });
      let y = 160;
      THALES_SOLUTION.forEach((step, i) => {
        c.circle(992, y + 16, 12, { fill: C.soft });
        c.text(992, y + 21, String(i + 1), { size: 12, weight: 700, fill: C.ink, anchor: "middle" });
        y = c.para(1014, y, 228, step, { size: 14 }) + 18;
      });
      c.para(980, y, 262, "Une autre démarche peut aussi être correcte.", { size: 12.5, fill: C.muted });
      c.button(980, 712, 262, 48, "Terminer et m’évaluer", { kind: "primary" });
      c.marker(1, 964, 140).marker(2, 374, 570).marker(3, 964, 736).marker(4, 764, 740);
    },
    notes: [
      "The solution takes the card-bank column, so the figure and the learner’s board stay visible.",
      "The learner’s work is never changed by opening it.",
      "Required path to rating after a solution: the learner chooses to finish the stage (spec 04). All four ratings stay available.",
      "As in the reference mockup, a short confirmation comes first: “Cette solution dévoile le résultat. L’afficher ?”",
    ],
    next: "Terminer et m’évaluer → 11. Fermer → back to the board.",
  },
  {
    id: "11", file: "11-rating", flow: GUIDED, title: "Stage validated: self-rating",
    draw(c) {
      c.window();
      queue(c);
      problem(c);
      stageHead(c, "Choisir une méthode", "Quelles données permettent d’utiliser un théorème et d’écrire une proportion ?");
      board(c, { parallel: "(DE) parallèle à (BC)", theorem: "Théorème de Thalès", ratio: "{AD/AB} = {AE/AC}", states: { alignment: "ok", parallel: "ok", theorem: "ok", ratio: "ok" } });
      c.notice(388, 556, 536, "✓ Éléments requis présents. Étape validée.", { tone: "info", size: 15 });
      c.button(388, 718, 190, 44, "Voir la solution");
      ratingColumn(c);
      c.marker(1, 374, 576).marker(2, 964, 214).marker(3, 964, 602);
    },
    notes: [
      "The board stays visible so the learner can reflect on what they built before judging.",
      "No rating is preselected or suggested. Keys 1 to 4. Focus moves to this panel and it is announced.",
      "Static advice only: the app does not infer the rating from hints or solution use.",
    ],
    next: "1 À revoir → next question. 2, 3, 4 → 12.",
    questions: ["Q3", "Q10"],
  },
  {
    id: "12", file: "12-independent", flow: GUIDED, title: "Independent-success question",
    draw(c) {
      c.window();
      queue(c);
      problem(c);
      stageHead(c, "Choisir une méthode", "Quelles données permettent d’utiliser un théorème et d’écrire une proportion ?");
      board(c, { parallel: "(DE) parallèle à (BC)", theorem: "Théorème de Thalès", ratio: "{AD/AB} = {AE/AC}", states: { alignment: "ok", parallel: "ok", theorem: "ok", ratio: "ok" } });
      c.panel(962, 102, 298, 678);
      c.chip(980, 120, "Ta note : Bien", { size: 12 });
      c.text(1242, 137, "Modifier", { size: 12, weight: 700, fill: C.primary, anchor: "end" });
      let y = c.para(980, 164, 262, "As-tu résolu cette question seul, avant de voir la réponse, sans cartes guidées, indices ni autre aide ?", { size: 18, fill: C.ink, serif: true, lh: 1.4 });
      c.button(980, y + 24, 125, 56, "Oui", { key: "O", size: 16 });
      c.button(1117, y + 24, 125, 56, "Non", { key: "N", size: 16 });
      y = c.para(980, y + 110, 262, "Ta réponse ne change pas ta note.", { size: 13 });
      c.para(980, y + 10, 262, "L’application ne vérifie pas ce que tu écris. « Appris » reste une estimation, pas une preuve.", { size: 12.5, fill: C.muted });
      c.marker(1, 964, 130).marker(2, 964, 190);
    },
    notes: [
      "Nothing is saved until this is answered, so the rating can still be changed and leaving here records no review. Then rating and card states are committed together.",
      "Asked after every successful rating, as written in spec 04. In easy mode the honest answer is “Non” because a card was pre-placed: see Q4.",
    ],
    next: "Saved → next question (13, 14, 17, 19…), or 20 / 21 when the queue is empty.",
    questions: ["Q4", "Q10"],
  },
  {
    id: "13", file: "13-guided-intermediate", flow: LEVELS, title: "Intermediate: a later stage alone",
    draw(c) {
      c.window();
      queue(c, 7);
      problem(c);
      stageHead(c, "Construire l’équation", "Exprime les côtés entiers, puis remplace les longueurs dans la proportion.");
      givenBlock(c, 196);
      slot(c, 388, 274, 164, 92, "La valeur de AE", null);
      slot(c, 574, 274, 164, 92, "Calculer AB", "AB = AD + DB = 6 cm");
      slot(c, 760, 274, 164, 92, "Exprimer AC", null);
      slot(c, 388, 400, 350, 80, "Remplacer AD, AB et AE", null);
      slot(c, 476, 514, 360, 80, "Remplacer AC par son expression", null);
      arrow(c, "M470 366 V398");
      arrow(c, "M656 366 V398");
      arrow(c, "M842 366 V512");
      arrow(c, "M563 480 V512");
      footer(c);
      cardBank(c, [
        ["4(6 + EC) = 36"], ["AE = 6 cm"], ["AB = 8 cm"], ["AC = AE + EC = 6 + EC"], ["{4/6} = {6/AC}"],
        ["AB = AD + DB = 6 cm", "used"], ["{4/6} = {6/(6 + EC)}"], ["AC = AE − EC = 6 − EC"],
      ], { h: 58 });
      c.marker(1, 374, 216).marker(2, 392, 278).marker(3, 966, 136);
    },
    notes: [
      "A stage reviewed on its own shows what earlier stages established (the “given” block).",
      "Intermediate: all slots start empty. Placing, checking, hints and solution work as in easy.",
      "Content taken from stage 2 of the reference mockup (trois-chemins). Its conversion to content files is milestone M1.",
    ],
    next: "Same as easy: 09 → 11 → 12.",
  },
  {
    id: "14", file: "14-expert-question", flow: LEVELS, title: "Expert: question only",
    draw(c) {
      c.window();
      queue(c, 5);
      problem(c);
      c.panel(366, 102, 894, 678);
      c.title(400, 148, "Construire l’équation", 26);
      c.para(400, 164, 620, "Exprime les côtés entiers, puis remplace les longueurs dans la proportion.", { size: 16 });
      givenBlock(c, 224);
      c.rect(400, 320, 826, 250, { rx: 12, fill: C.softer, stroke: "#8aa891", dash: "6 5" });
      c.text(813, 420, "✎", { size: 46, fill: C.primary, anchor: "middle" });
      c.text(813, 466, "À toi de jouer, sur une feuille.", { size: 22, serif: true, fill: C.ink, anchor: "middle" });
      c.text(813, 496, "Écris ta démarche et tes calculs, puis compare avec la réponse.", { size: 15, anchor: "middle", max: 700 });
      c.text(813, 522, "Écrire n’est pas obligatoire et rien n’est corrigé automatiquement.", { size: 13, fill: C.muted, anchor: "middle", max: 700 });
      c.button(673, 620, 280, 56, "Voir la réponse", { kind: "primary", focus: true, key: "Espace", size: 16 });
      c.text(813, 712, "Sans indice ni emplacement : ouvre la réponse quand tu as fini de chercher.", { size: 13, fill: C.muted, anchor: "middle", max: 700 });
      c.marker(1, 374, 244).marker(2, 402, 322).marker(3, 655, 648);
    },
    notes: [
      "Only the question, relevant statement, figure and “given”. No slots, cards or hints.",
      "No text box: there is no free-writing mode. The paper prompt takes the space instead.",
      "One action. Nothing is recorded until a rating; leaving keeps the question due.",
    ],
    next: "Voir la réponse → 15.",
  },
  {
    id: "15", file: "15-expert-answer", flow: LEVELS, title: "Expert: compare and rate",
    draw(c) {
      c.window();
      queue(c, 5);
      problem(c);
      stageHead(c, "Construire l’équation", "Exprime les côtés entiers, puis remplace les longueurs dans la proportion.");
      givenBlock(c, 196);
      c.text(388, 298, "Une réponse possible", { size: 18, serif: true, fill: C.ink });
      let y = 318;
      ["AE = 6 cm et AB = AD + DB = 4 + 2 = 6 cm.", "E est sur [AC], donc AC = AE + EC = 6 + EC.", "En remplaçant : {4/6} = {6/(6 + EC)}."].forEach((step, i) => {
        c.circle(402, y + 17, 13, { fill: C.soft });
        c.text(402, y + 22, String(i + 1), { size: 12, weight: 700, fill: C.ink, anchor: "middle" });
        y = c.para(428, y, 490, step, { size: 16 }) + 24;
      });
      c.notice(388, 690, 536, "Compare avec ta feuille. Une autre démarche peut être juste.", { tone: "plain" });
      ratingColumn(c);
      c.marker(1, 374, 292).marker(2, 964, 214);
    },
    notes: [
      "The stage answer is usable on its own.",
      "Same rating panel everywhere. After a success, the independent-success question (12) follows; this is where it can lead to “learnt”.",
    ],
    next: "Rating → 12 if successful, otherwise next question.",
    questions: ["Q10"],
  },
  {
    id: "16", file: "16-expert-whole", flow: LEVELS, title: "Whole expert exercise",
    draw(c) {
      c.window();
      queue(c, 4);
      problem(c);
      stageHead(c, "Exercice complet", "Trouve la longueur EC et justifie. Voici une réponse possible.");
      let y = 190;
      [
        "Avec D sur [AB], E sur [AC] et (DE) parallèle à (BC), le théorème de Thalès donne {AD/AB} = {AE/AC}.",
        "AB = 4 + 2 = 6 cm et AC = 6 + EC, donc {4/6} = {6/(6 + EC)}.",
        "6 + EC = AC > 0 car E est sur [AC]. On obtient 4(6 + EC) = 36.",
        "4 × EC = 12, donc EC = 3 cm.",
      ].forEach((step, i) => {
        c.circle(402, y + 17, 13, { fill: C.soft });
        c.text(402, y + 22, String(i + 1), { size: 12, weight: 700, fill: C.ink, anchor: "middle" });
        y = c.para(428, y, 490, step, { size: 15 }) + 20;
      });
      c.rect(388, 590, 536, 172, { rx: 10, fill: C.softer, stroke: C.line });
      c.eyebrow(408, 620, "Ta note s’appliquera à 3 compétences");
      ["Reconnaître une configuration de Thalès", "Construire l’équation", "Résoudre l’équation"].forEach((s, i) => {
        c.text(408, 652 + i * 30, `• ${s}`, { size: 14, fill: C.ink });
      });
      ratingColumn(c, { intro: "Une seule note pour tout l’exercice : juge-le d’après ton étape la plus difficile.", help: false });
      c.marker(1, 374, 160).marker(2, 374, 620).marker(3, 964, 172);
    },
    notes: [
      "Before the reveal this looks like 14, with the whole exercise as the question and no stage titles.",
      "Names the skills affected, so one button is not a surprise. Some may not be due yet.",
      "Weakest-step rule, stated next to the buttons. The next question asks about every step: “As-tu résolu toutes les étapes seul… ?”",
    ],
    next: "Rating → 12 (all steps) if successful, otherwise next question.",
    questions: ["Q10"],
  },
  {
    id: "17", file: "17-flashcard-front", flow: OTHER, title: "Flashcard: question",
    draw(c) {
      c.window();
      queue(c, 3);
      c.panel(290, 130, 700, 440);
      c.eyebrow(326, 172, "Carte · Calcul littéral");
      c.para(326, 290, 628, "Développer (a + b)².", { size: 34, serif: true, fill: C.ink, anchor: "middle" });
      c.text(640, 470, "Cherche la réponse dans ta tête ou sur une feuille.", { size: 14, fill: C.muted, anchor: "middle" });
      c.button(500, 610, 280, 56, "Retourner la carte", { kind: "primary", focus: true, key: "Espace", size: 16 });
      c.marker(1, 310, 300).marker(2, 482, 638);
    },
    notes: [
      "One idea on screen. No figure column when the card has none.",
      "Space or Enter reveals. No flip animation is needed; if added, it respects reduced motion.",
    ],
    next: "→ 18.",
  },
  {
    id: "18", file: "18-flashcard-back", flow: OTHER, title: "Flashcard: answer and rating",
    draw(c) {
      c.window();
      queue(c, 3);
      c.panel(120, 130, 760, 530);
      c.eyebrow(156, 172, "Carte · Calcul littéral");
      c.para(156, 200, 688, "Développer (a + b)².", { size: 22, serif: true, fill: C.muted, anchor: "middle" });
      c.path("M156 260 h688", { stroke: C.line, sw: 2 });
      c.para(156, 320, 688, "(a + b)² = a² + 2ab + b²", { size: 34, serif: true, fill: C.ink, anchor: "middle" });
      c.notice(156, 460, 688, "Le terme 2ab vient des deux produits croisés.", { tone: "plain", size: 15 });
      ratingColumn(c);
      c.marker(1, 138, 340).marker(2, 138, 480).marker(3, 964, 214);
    },
    notes: [
      "Question stays above the answer, for comparison.",
      "Optional explanation from the content file.",
      "Same buttons, position and keys as for exercises.",
    ],
    next: "Rating → 12 if successful, otherwise next question.",
    questions: ["Q10"],
  },
  {
    id: "19", file: "19-figure", flow: OTHER, title: "Interactive figure",
    draw(c) {
      c.window();
      queue(c, 2);
      c.panel(20, 102, 926, 678);
      c.para(44, 118, 870, "Déplace E pour que (DE) soit parallèle à (BC).", { size: 22, serif: true, fill: C.ink });
      c.rect(44, 172, 878, 480, { rx: 10, fill: C.softer });
      const { E } = triangle(c, 130, 190, 700, 440, { eRatio: 0.45, labels: false, parallel: false, handle: true });
      c.text(E[0] + 34, E[1] + 34, "← ↑ → ↓", { size: 13, weight: 700, fill: C.accent });
      c.text(44, 678, "Au clavier : Tab jusqu’au point E, puis les flèches. Maj + flèche pour avancer plus vite.", { size: 13, fill: C.muted, max: 880 });
      c.button(44, 710, 170, 46, "Vérifier", { kind: "primary", key: "V" });
      c.button(228, 710, 190, 46, "Voir la solution");
      c.notice(440, 712, 482, "Pas encore : (DE) n’est pas parallèle à (BC).", { tone: "warn", size: 14 });
      c.panel(962, 102, 298, 678);
      c.title(980, 138, "Description", 20);
      c.para(980, 152, 262, "Triangle ABC. D est fixé sur [AB]. E est mobile sur [AC].", { size: 14 });
      c.para(980, 236, 262, "E est au 45/100 de [AC] en partant de A.", { size: 14, fill: C.ink, weight: 700 });
      c.para(980, 300, 262, "La note te sera demandée quand l’objectif sera atteint, ou après avoir ouvert la solution.", { size: 13, fill: C.muted });
      c.marker(1, E[0] - 24, E[1] - 16).marker(2, 30, 674).marker(3, 430, 732).marker(4, 964, 246);
    },
    notes: [
      "Large handle (at least 24 px) with a visible focus ring. E can only slide on [AC].",
      "Keyboard operation is required by spec 02; the step sizes are a proposal.",
      "Feedback in words after Vérifier. Once the goal is met, the rating column (11) appears.",
      "Text description updated as the point moves, announced politely, so it works without sight of the figure.",
    ],
    next: "Goal met or solution opened → rating → 12 if successful.",
  },
  {
    id: "20", file: "20-waiting", flow: END, title: "A question comes back shortly",
    draw(c) {
      c.window();
      c.sessionHeader("Séance du jour", "1 question reviendra bientôt");
      c.panel(340, 180, 600, 440);
      c.circle(640, 260, 34, { fill: C.soft });
      c.text(640, 272, "✓", { size: 34, fill: C.ok, anchor: "middle" });
      c.text(640, 346, "Tu as fait le tour pour l’instant.", { size: 26, serif: true, fill: C.ink, anchor: "middle" });
      c.para(400, 370, 480, "1 question reviendra à partir de 17:42. Tu n’as pas besoin d’attendre : elle sera proposée à la prochaine séance.", { size: 15, anchor: "middle" });
      c.button(440, 470, 400, 52, "Terminer la séance", { kind: "primary", focus: true });
      c.button(440, 536, 400, 46, "Explorer en attendant");
      c.marker(1, 420, 390).marker(2, 420, 496);
    },
    notes: [
      "Covers short learning steps. A fixed clock time, never a countdown. When the time arrives, a “Revoir maintenant” button appears.",
      "Stopping is the default and carries no penalty.",
    ],
    next: "Terminer → 21. Explorer → 22.",
    questions: ["Q5"],
  },
  {
    id: "21", file: "21-session-end", flow: END, title: "Session ended and backed up",
    draw(c) {
      c.window().header("Aujourd’hui", { backup: "Sauvegarde : fichier écrit à 17:35" });
      c.panel(340, 130, 600, 620);
      c.text(640, 196, "Séance terminée", { size: 30, serif: true, fill: C.ink, anchor: "middle" });
      c.text(640, 232, "8 questions évaluées.", { size: 17, anchor: "middle" });
      c.notice(380, 264, 520, "✓ Fichier de sauvegarde écrit dans ton dossier à 17:35.", { tone: "info", size: 14 });
      c.button(440, 340, 400, 50, "Retour à l’accueil", { kind: "primary", focus: true });
      c.marker(1, 500, 228).marker(2, 362, 282);
      c.eyebrow(380, 446, "Si l’écriture échoue");
      const y = c.notice(380, 462, 520, "Ta progression est enregistrée sur cet ordinateur, mais le fichier de sauvegarde n’a pas pu être écrit : dossier introuvable.", { tone: "warn", size: 14 });
      c.button(380, y + 16, 170, 42, "Réessayer", { kind: "primary" });
      c.button(562, y + 16, 210, 42, "Choisir un autre dossier");
      c.marker(3, 362, 482);
      c.text(640, 720, "La sauvegarde est aussi écrite quand tu quittes l’application.", { size: 12.5, fill: C.muted, anchor: "middle" });
    },
    notes: [
      "Calm summary: a count only. A motivational report is future work (spec 07).",
      "“File written”, never “uploaded”.",
      "Separates what is safe (local) from what failed (backup), with two ways to recover. On app quit, a failure must not trap the learner.",
    ],
    next: "→ 06 or 07 Home.",
  },
];
