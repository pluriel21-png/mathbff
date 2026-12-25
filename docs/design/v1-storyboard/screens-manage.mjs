import { C, triangle } from "./lib.mjs";

const BROWSE = "G · Browse, lessons and progress";
const SYSTEM = "H · Settings, updates and recovery";
const OWNER = "I · Owner authoring";

function table(c, y, cols, rows, { x = 48, w = 1184, rowH = 58 } = {}) {
  c.panel(x, y, w, 44 + rows.length * rowH);
  for (const [label, cx] of cols) c.eyebrow(cx, y + 28, label);
  rows.forEach((cells, i) => {
    const ry = y + 44 + i * rowH;
    c.path(`M${x} ${ry} h${w}`, { stroke: C.line, sw: 1 });
    cells.forEach(([value, bold, fill], j) => c.text(cols[j][1], ry + rowH / 2 + 5, value, { size: 15, weight: bold ? 700 : 400, fill: fill ?? C.ink }));
  });
}

function dialog(c, x, y, w, h, heading) {
  c.rect(0, 30, 1280, 770, { rx: 0, fill: "#14231f", opacity: 0.45 });
  c.rect(x, y, w, h, { rx: 14, fill: C.surface, stroke: C.border });
  c.title(x + 28, y + 46, heading, 22);
}

export default [
  {
    id: "22", file: "22-browse", flow: BROWSE, title: "Free browsing",
    draw(c) {
      c.window().header("Explorer");
      c.title(48, 142, "Explorer", 34);
      c.panel(48, 166, 300, 600);
      c.eyebrow(72, 200, "Mathématiques 3e");
      ["Théorème de Thalès", "Théorème de Pythagore", "Calcul littéral", "Équations", "Fonctions affines", "Probabilités"].forEach((t, i) => {
        const y = 216 + i * 48;
        if (i === 0) c.rect(60, y, 276, 40, { rx: 8, fill: C.primary });
        c.text(78, y + 25, t, { size: 14, weight: i === 0 ? 700 : 400, fill: i === 0 ? "#ffffff" : C.ink });
      });
      c.button(60, 706, 276, 42, "Terminer la séance");
      const items = [
        ["Exercice guidé", "Une longueur à retrouver", "Leçon vue", null],
        ["Exercice guidé", "Choisir une méthode", "Leçon vue", null],
        ["Figure", "Rendre (DE) parallèle à (BC)", "Leçon vue", "Une compétence à réussir avant : elle reste accessible"],
        ["Carte", "Réciproque du théorème de Thalès", "Leçon vue", null],
      ];
      items.forEach(([kind, name, seen, warning], i) => {
        const y = 166 + i * 126;
        c.panel(372, y, 860, 112);
        c.rect(392, y + 18, 108, 76, { rx: 9, fill: C.softer });
        if (i < 3) triangle(c, 400, y + 22, 92, 68, { labels: false, names: false });
        else c.text(446, y + 66, "?", { size: 30, serif: true, fill: C.primary, anchor: "middle" });
        c.eyebrow(520, y + 34, kind);
        c.text(520, y + 60, name, { size: 18, weight: 700, fill: C.ink });
        const w = c.chip(520, y + 72, seen, { size: 11 });
        if (warning) c.text(532 + w, y + 88, warning, { size: 12, fill: C.warnText, max: 420 });
        c.button(1072, y + 36, 136, 42, "Ouvrir");
      });
      c.notice(372, 680, 860, "Explorer compte : ta note est enregistrée comme une révision. Une compétence découverte ici compte dans les nouvelles du jour.", { tone: "plain" });
      c.marker(1, 60, 186).marker(2, 372, 444).marker(3, 1056, 222).marker(4, 356, 704).marker(5, 344, 726);
    },
    notes: [
      "Course, then topic. Profiles with several courses see several groups.",
      "Unseen lessons and unmet prerequisites are shown as information, never as locks.",
      "Item names stay neutral (spec 05). Browsing by lesson still reveals the topic, which seems acceptable for chosen practice.",
      "Explains the effect on scheduling before the learner opens an item.",
      "Spec 04 requires an end-session action in free browsing too.",
    ],
    next: "Ouvrir → the matching player screen (08–19).",
  },
  {
    id: "23", file: "23-progress", flow: BROWSE, title: "Progress per topic",
    draw(c) {
      c.window().header("Progrès");
      c.title(48, 142, "Progrès", 34);
      c.text(48, 176, "Mathématiques 3e", { size: 17, weight: 700, fill: C.ink });
      table(c, 196, [["Leçon", 76], ["Compétences", 500], ["Travaillées", 690], ["Apprises (estimation)", 880], ["À revoir maintenant", 1070]], [
        [["Théorème de Thalès", true], ["6"], ["4"], ["1"], ["3", true, C.accent]],
        [["Théorème de Pythagore", true], ["5"], ["5"], ["2"], ["3", true, C.accent]],
        [["Calcul littéral", true], ["7"], ["2"], ["0"], ["0"]],
        [["Équations · non vue en classe"], ["4"], ["0"], ["0"], ["0"]],
        [["Fonctions affines · non vue en classe"], ["6"], ["0"], ["0"], ["0"]],
      ]);
      c.notice(48, 560, 1184, "Travaillée : évaluée au moins une fois. Apprise : réussie seul au niveau le plus avancé, avec une révision espacée d’au moins 3 semaines. C’est une estimation fondée sur tes propres évaluations, pas une preuve de maîtrise.", { tone: "plain", size: 14 });
      c.marker(1, 660, 218).marker(2, 850, 218).marker(3, 30, 586);
    },
    notes: [
      "Plain counts per topic, as required by M3. No score, rank or percentage of mastery.",
      "“Apprises” can go down after an “À revoir”. The wording avoids presenting that as a loss.",
      "Plain-language definitions of reviewed and learnt, with their limit.",
    ],
    next: "Topic name → 22 filtered on that topic (proposal).",
    questions: ["Q6"],
  },
  {
    id: "24", file: "24-settings", flow: SYSTEM, title: "Settings",
    draw(c) {
      c.window().header("Réglages", { backup: "Sauvegarde : fichier écrit à 17:35" });
      c.title(48, 142, "Réglages", 34);
      c.panel(48, 166, 760, 330);
      c.text(76, 204, "Sauvegarde", { size: 18, weight: 700, fill: C.ink });
      c.text(76, 238, "Dossier choisi", { size: 13, fill: C.muted });
      c.rect(76, 248, 500, 40, { rx: 8, fill: C.softer, stroke: C.line });
      c.text(90, 273, "iCloud Drive / Maths", { size: 14, fill: C.ink });
      c.button(590, 248, 190, 40, "Changer de dossier…");
      c.text(76, 322, "Dernier fichier écrit : 25 décembre 2026 à 17:35", { size: 14, weight: 700, fill: C.ink });
      c.text(76, 346, "Les 14 derniers jours sont conservés quand c’est possible. Fichiers non chiffrés.", { size: 13, fill: C.muted, max: 640 });
      c.button(76, 372, 210, 42, "Sauvegarder maintenant");
      c.button(300, 372, 230, 42, "Restaurer une sauvegarde…");
      c.para(76, 432, 700, "Les brouillons d’exercices en cours ne sont pas inclus dans la sauvegarde.", { size: 13, fill: C.muted });
      c.panel(832, 166, 400, 150);
      c.text(860, 204, "Profil", { size: 18, weight: 700, fill: C.ink });
      c.text(860, 236, "Code : p-7f3k", { size: 14, fill: C.ink });
      c.text(860, 260, "Cours : Mathématiques 3e", { size: 14, fill: C.ink });
      c.text(860, 290, "5 nouvelles compétences par jour au maximum", { size: 13, fill: C.muted, max: 350 });
      c.panel(832, 336, 400, 160);
      c.text(860, 374, "Mises à jour", { size: 18, weight: 700, fill: C.ink });
      c.text(860, 404, "Application 1.0.0 · contenu 2026.12.25-1", { size: 13, fill: C.ink });
      c.button(860, 430, 260, 42, "Rechercher maintenant");
      c.marker(1, 60, 268).marker(2, 544, 392).marker(3, 816, 236).marker(4, 816, 450);
    },
    notes: [
      "Folder and last successful write in one place.",
      "“Sauvegarder maintenant” is a proposal: the spec only requires export at session end and quit. Useful after a failure.",
      "Read-only: the owner manages profiles.",
      "Manual check is a proposal in addition to the launch and daily check.",
    ],
    next: "Restaurer → 25.",
    questions: ["Q8"],
  },
  {
    id: "25", file: "25-restore", flow: SYSTEM, title: "Restore with confirmation",
    draw(c) {
      c.window().header("Réglages", { backup: "Sauvegarde : fichier écrit à 17:35" });
      c.title(48, 142, "Restaurer une sauvegarde", 28);
      table(c, 170, [["Date de la sauvegarde", 76], ["Profil", 480], ["Appareil", 700], ["Version de l’application", 960]], [
        [["25 décembre 2026 à 17:35", true], ["p-7f3k"], ["cet ordinateur"], ["1.0.0"]],
        [["23 décembre 2026 à 17:48", true], ["p-7f3k"], ["autre ordinateur"], ["1.0.0"]],
      ]);
      dialog(c, 340, 280, 600, 310, "Remplacer ta progression actuelle ?");
      c.para(368, 346, 544, "Tu vas restaurer la sauvegarde du 23 décembre 2026 à 17:48 (profil p-7f3k, application 1.0.0).", { size: 15 });
      c.notice(368, 404, 544, "Ce que tu as fait depuis cette date ne sera plus dans l’application. Une copie de ta progression actuelle sera d’abord créée et vérifiée. Rien n’est fusionné.", { tone: "warn", size: 14 });
      c.button(368, 512, 220, 48, "Annuler", { focus: true });
      c.button(604, 512, 308, 48, "Copier puis restaurer", { kind: "primary" });
      c.marker(1, 30, 236).marker(2, 350, 426).marker(3, 356, 536);
    },
    notes: [
      "The learner picks one snapshot. Another profile’s file or an unknown format is refused with a plain message.",
      "Says what is lost and what protects it, before acting.",
      "Focus starts on the safe choice. If the pre-restore copy fails, nothing is replaced and the app says so.",
    ],
    next: "Success → 06 with a “Sauvegarde restaurée” message. Cancel or failure → unchanged data.",
  },
  {
    id: "26", file: "26-updates", flow: SYSTEM, title: "Application and content updates",
    draw(c) {
      c.window().header("Aujourd’hui");
      c.title(48, 142, "Aujourd’hui", 34);
      c.notice(48, 166, 1184, "✓ De nouveaux exercices ont été installés (contenu du 25 décembre).", { tone: "info", size: 14 });
      dialog(c, 360, 280, 560, 230, "Une nouvelle version est prête");
      c.para(388, 346, 504, "La version 1.1.0 de l’application est disponible. L’installer maintenant ? L’application redémarrera. Ta progression est conservée.", { size: 15 });
      c.button(388, 436, 180, 48, "Plus tard", { focus: true });
      c.button(584, 436, 308, 48, "Installer et redémarrer", { kind: "primary" });
      c.marker(1, 30, 186).marker(2, 370, 302);
    },
    notes: [
      "Content updates install by themselves and only report afterwards. Never during a session.",
      "App updates ask first (spec 02). Shown on the home screen only, never over an exercise. A backup is written before restarting.",
    ],
    next: "Plus tard → Home; the offer returns at a later launch.",
  },
  {
    id: "27", file: "27-problems", flow: SYSTEM, title: "Problems and recovery messages",
    draw(c) {
      c.window({ browser: "Planche : quatre messages indépendants" });
      const panel = (n, x, y, heading, body, buttons, note) => {
        c.panel(x, y, 610, 344);
        c.circle(x + 44, y + 50, 20, { fill: C.warn, stroke: C.warnLine });
        c.text(x + 44, y + 58, "!", { size: 22, weight: 700, fill: C.warnText, anchor: "middle" });
        c.title(x + 76, y + 57, heading, 20);
        c.para(x + 30, y + 90, 550, body, { size: 15 });
        buttons.forEach((b, i) => c.button(x + 30 + i * 250, y + 260, 234, 46, b, { kind: i === 0 ? "primary" : "secondary" }));
        c.marker(n, x + 590, y + 20);
        if (note) c.para(x + 30, y + 208, 550, note, { size: 13, fill: C.muted });
      };
      panel(1, 20, 60, "Heure de l’ordinateur", "L’heure semble antérieure à ta dernière révision. Cette note n’a pas été enregistrée. Vérifie la date et l’heure de l’ordinateur, puis réessaie.", ["Réessayer", "Revenir à l’accueil"], "Ton travail sur la question reste affiché.");
      panel(2, 650, 60, "Progression illisible", "L’application n’arrive pas à lire ta progression. Ce fichier ne sera ni modifié ni remplacé.", ["Réessayer", "Afficher le fichier"], "Demande de l’aide à la personne qui t’a donné ton code.");
      panel(3, 20, 424, "Application à mettre à jour", "De nouveaux exercices demandent une version plus récente de l’application. Tes exercices actuels restent disponibles.", ["Mettre à jour", "Plus tard"]);
      panel(4, 650, 424, "Contenu non mis à jour", "La mise à jour des exercices n’a pas abouti. Les exercices déjà installés restent disponibles, même sans connexion.", ["Réessayer", "Continuer"], "Affiché discrètement en bas de l’accueil, pas en fenêtre bloquante.");
    },
    notes: [
      "Clock set back: the review is refused (spec 04).",
      "Unreadable database: never overwritten. This currently leaves no way back to work: see Q7.",
      "Content needs a newer app: keep the old content.",
      "Network, signature, hash or install failure: one plain message, old content kept. Technical detail stays out of the learner’s view.",
    ],
    next: "Each returns to the previous screen or to Home.",
    questions: ["Q7"],
  },
  {
    id: "28", file: "28-content-preview", flow: OWNER, title: "content:preview (browser, owner only)",
    draw(c) {
      c.window({ browser: "content:preview · navigateur · fichiers de travail" });
      c.rect(0, 30, 1280, 56, { rx: 0, fill: "#efe9f3" });
      c.text(24, 63, "Aperçu auteur", { size: 16, weight: 700, fill: C.ink });
      c.text(470, 63, "Niveau simulé", { size: 13, weight: 700, fill: C.ink, anchor: "end" });
      ["Facile", "Intermédiaire", "Expert"].forEach((level, i) => c.button(486 + i * 138, 41, 130, 34, level, { kind: i === 0 ? "primary" : "secondary", size: 13 }));
      c.text(1256, 63, "Rien n’est enregistré ni publié", { size: 13, fill: C.text, anchor: "end" });
      c.panel(20, 102, 320, 678);
      c.eyebrow(40, 134, "Éléments · 3e-maths");
      [["thales-missing-length-1", "brouillon"], ["thales-non-parallel-1", "brouillon"], ["thales-missing-alignment-1", "brouillon"], ["fc-identite-remarquable-1", "brouillon"], ["thales-drag-parallel-1", "brouillon"]].forEach(([id, status], i) => {
        const y = 148 + i * 66;
        c.rect(32, y, 296, 56, { rx: 9, fill: i === 0 ? C.softer : C.surface, stroke: i === 0 ? C.primary : C.line });
        c.text(46, y + 22, id, { size: 13, weight: 700, fill: C.ink, max: 270 });
        c.chip(46, y + 28, status, { size: 10, fill: C.warn, color: C.warnText });
      });
      c.panel(364, 102, 896, 678);
      c.title(392, 144, "Une longueur à retrouver", 22);
      c.para(392, 160, 360, "Dans le triangle ABC, D appartient au segment [AB] et E appartient au segment [AC]. Les droites (DE) et (BC) sont parallèles.", { size: 14 });
      triangle(c, 392, 260, 360, 300);
      c.rect(780, 130, 456, 500, { rx: 10, fill: C.softer, stroke: "#8aa891", dash: "6 5" });
      c.para(808, 340, 400, "Le lecteur de l’application (écrans 08 à 19) s’affiche ici, au niveau simulé choisi.", { size: 17, fill: C.muted, anchor: "middle" });
      c.marker(1, 500, 42).marker(2, 20, 176).marker(3, 782, 132);
    },
    notes: [
      "Preview-only switch for the three presentations (spec 05). It never appears in the student app.",
      "Drafts included. Editing a file refreshes the preview.",
      "Reuses the student player, so what the owner approves is what students get.",
    ],
    next: "Owner changes “draft” to “published” in the file, not in this screen.",
  },
];
