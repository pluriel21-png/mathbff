import { C, triangle } from "./lib.mjs";

const FLOW = "A · First launch";

function frame(c, step, heading, width = 640) {
  const x = (1280 - width) / 2;
  c.window();
  c.text(640, 80, `Première installation · étape ${step} sur 4`, { size: 13, weight: 700, fill: C.muted, anchor: "middle" });
  [0, 1, 2, 3].forEach((i) => c.rect(520 + i * 62, 92, 54, 6, { rx: 3, fill: i < step ? C.primary : "#d9e2d6" }));
  c.panel(x, 120, width, 640);
  c.text(640, 176, heading, { size: 28, serif: true, fill: C.ink, anchor: "middle" });
  return x;
}

export default [
  {
    id: "01", file: "01-profile-code", flow: FLOW, title: "Enter the profile code",
    draw(c) {
      const x = frame(c, 1, "Bienvenue !");
      c.para(x + 80, 196, 480, "Saisis le code de profil qu’on t’a donné. Il permet de télécharger tes cours.", { size: 15, anchor: "middle" });
      c.text(x + 120, 276, "Code de profil", { size: 13, weight: 700, fill: C.ink });
      c.rect(x + 116, 284, 408, 56, { rx: 12, fill: "none", stroke: C.focus, sw: 3 });
      c.rect(x + 120, 288, 400, 48, { rx: 9, fill: C.surface, stroke: "#8aa891" });
      c.text(x + 136, 319, "p-7f3k", { size: 20, fill: C.ink });
      c.path(`M${x + 200} 300 v24`, { stroke: C.ink, sw: 2 });
      c.text(x + 120, 360, "Il commence par « p- ». Il ne contient ni ton nom ni ton prénom.", { size: 12, fill: C.muted, max: 420 });
      c.button(x + 120, 380, 400, 48, "Continuer", { kind: "primary", key: "Entrée" });
      c.marker(1, x + 100, 312).marker(2, x + 100, 404);
      c.notice(x + 80, 450, 480, "Internet est nécessaire cette première fois. Pour télécharger tes cours, l’application contacte GitHub, qui reçoit le code demandé et ton adresse IP. Ta progression n’est pas envoyée.", { tone: "plain" });
      c.marker(3, x + 62, 480);
      c.eyebrow(x + 80, 580, "Messages possibles sous le champ");
      let y = c.notice(x + 80, 592, 480, "✕ Code introuvable. Vérifie les caractères, puis réessaie.", { tone: "warn" });
      y = c.notice(x + 80, y + 10, 480, "✕ Pas de connexion. Connecte-toi à Internet, puis réessaie. Ton code reste saisi.", { tone: "warn" });
      c.marker(4, x + 62, 610);
    },
    notes: [
      "One field, focused on open. Accept upper case and surrounding spaces, and normalise to lower case.",
      "Enter submits. The button stays enabled; errors appear as text under the field and are announced (aria-live).",
      "Says plainly what leaves the computer. This is a UX proposal based on the privacy section of spec 02.",
      "Two recoverable errors: unknown code, offline. The typed code is never cleared.",
    ],
    next: "Valid code → 02 Download.",
  },
  {
    id: "02", file: "02-download", flow: FLOW, title: "Download courses",
    draw(c) {
      const x = frame(c, 2, "Préparation de tes cours");
      const rows = [
        ["✓", "Profil p-7f3k trouvé", "done"],
        ["✓", "Mathématiques 3e · 48 Ko", "done"],
        ["…", "Contenu préparé pour toi", "busy"],
        ["○", "Vérification des fichiers", "todo"],
      ];
      rows.forEach(([icon, label, state], i) => {
        const y = 224 + i * 62;
        c.rect(x + 80, y, 480, 50, { rx: 9, fill: state === "busy" ? C.softer : C.surface, stroke: C.line });
        c.circle(x + 108, y + 25, 13, { fill: state === "done" ? C.soft : "#eef1eb" });
        c.text(x + 108, y + 30, icon, { size: 15, weight: 700, fill: C.ok, anchor: "middle" });
        c.text(x + 134, y + 30, label, { size: 14, weight: state === "busy" ? 700 : 400, fill: C.ink });
        c.text(x + 544, y + 30, { done: "terminé", busy: "en cours", todo: "à venir" }[state], { size: 12, fill: C.muted, anchor: "end" });
      });
      c.rect(x + 80, 490, 480, 10, { rx: 5, fill: "#e1e8dd" });
      c.rect(x + 80, 490, 300, 10, { rx: 5, fill: C.primary });
      c.marker(1, x + 62, 250).marker(2, x + 62, 497);
      c.eyebrow(x + 80, 548, "Si le téléchargement échoue");
      const y = c.notice(x + 80, 560, 480, "Le téléchargement s’est interrompu. Rien n’a été installé à moitié. Vérifie ta connexion, puis réessaie.", { tone: "warn" });
      c.button(x + 80, y + 14, 150, 40, "Réessayer", { kind: "primary" });
      c.button(x + 242, y + 14, 190, 40, "Changer de code");
      c.marker(3, x + 62, 582);
    },
    notes: [
      "Named steps rather than a bare spinner, so a slow connection does not look like a freeze.",
      "Progress is announced to assistive technology. There is no time estimate and no countdown.",
      "Install is all or nothing (spec 02): on failure, the learner retries or goes back to the code.",
    ],
    next: "Success → 03 Backup folder.",
  },
  {
    id: "03", file: "03-backup-folder", flow: FLOW, title: "Choose a backup folder",
    draw(c) {
      const x = frame(c, 3, "Garder une copie de ta progression");
      c.para(x + 80, 200, 480, "À la fin de chaque séance, l’application écrit un fichier de sauvegarde dans le dossier de ton choix : iCloud Drive, OneDrive, Google Drive ou un autre.", { size: 15, anchor: "middle" });
      c.rect(x + 250, 290, 140, 100, { rx: 10, fill: "#f6e3c8" });
      c.rect(x + 250, 276, 62, 24, { rx: 7, fill: "#f6e3c8" });
      c.rect(x + 262, 312, 116, 66, { rx: 6, fill: C.surface });
      c.text(x + 320, 351, "↓", { size: 30, fill: C.primary, anchor: "middle" });
      c.button(x + 120, 420, 400, 48, "Choisir un dossier…", { kind: "primary", focus: true });
      c.button(x + 120, 484, 400, 44, "Plus tard");
      c.text(x + 320, 550, "Un rappel restera affiché tant qu’aucun dossier n’est choisi.", { size: 12, fill: C.muted, anchor: "middle", max: 480 });
      c.marker(1, x + 100, 444).marker(2, x + 100, 506);
      c.notice(x + 80, 582, 480, "La sauvegarde n’est pas chiffrée. Elle contient ton code de profil, tes notes et auto-évaluations, tes dates de révision, tes leçons cochées et tes réglages. Le service qui synchronise le dossier peut la lire.", { tone: "plain" });
      c.marker(3, x + 62, 610);
    },
    notes: [
      "Opens the system folder picker. The app says “file written”, never “uploaded” (spec 04).",
      "Skipping is allowed. The reminder then lives in the header of the main screens (07).",
      "Short, factual disclosure of what the file contains, placed before the choice is made.",
    ],
    next: "Folder with backups for this profile → 04. Otherwise → 05 Lessons seen.",
  },
  {
    id: "04", file: "04-restore-offer", flow: FLOW, title: "A backup already exists",
    draw(c) {
      const x = frame(c, 3, "Une sauvegarde existe déjà");
      c.para(x + 80, 200, 480, "Ce dossier contient une sauvegarde pour le profil p-7f3k. Veux-tu reprendre où tu en étais ?", { size: 15, anchor: "middle" });
      const rows = [
        ["23 décembre 2026 à 17:48", "Ordinateur A · application 1.0.0 · 212 évaluations", true],
        ["12 décembre 2026 à 18:05", "Ordinateur B · application 1.0.0 · 140 évaluations", false],
      ];
      rows.forEach(([date, detail, on], i) => {
        const y = 270 + i * 80;
        c.rect(x + 80, y, 480, 68, { rx: 10, fill: on ? C.softer : C.surface, stroke: on ? C.primary : C.border, sw: on ? 2 : 1 });
        c.radio(x + 98, y + 24, on);
        c.text(x + 132, y + 29, date, { size: 15, weight: 700, fill: C.ink });
        c.text(x + 132, y + 50, detail, { size: 12, fill: C.muted, max: 420 });
      });
      c.marker(1, x + 62, 304);
      c.button(x + 120, 470, 400, 48, "Restaurer cette sauvegarde", { kind: "primary" });
      c.button(x + 120, 532, 400, 44, "Commencer sans restaurer");
      c.marker(2, x + 100, 494);
      c.notice(x + 80, 610, 480, "Les deux ordinateurs ne sont pas fusionnés : la sauvegarde choisie est restaurée telle quelle.", { tone: "plain" });
    },
    notes: [
      "Profile, export time and app version are shown for every backup (spec 04). Newest is preselected. The review count is an extra hint to help choose.",
      "No local progress exists yet, so no extra confirmation is needed here. Restoring later from Settings asks for one (25).",
    ],
    next: "Restore → 06 Home. Start fresh → 05 Lessons seen.",
  },
  {
    id: "05", file: "05-lessons-seen", flow: FLOW, title: "Mark lessons seen in class",
    draw(c) {
      const x = frame(c, 4, "Qu’as-tu déjà vu en classe ?", 760);
      c.para(x + 80, 194, 600, "Coche les leçons déjà faites. L’application ne proposera de nouvelles questions que sur celles-ci.", { size: 15, anchor: "middle" });
      c.text(x + 60, 270, "Mathématiques 3e", { size: 17, weight: 700, fill: C.ink });
      c.text(x + 700, 270, "2 leçons cochées", { size: 13, fill: C.muted, anchor: "end" });
      const topics = [["Théorème de Thalès", true], ["Théorème de Pythagore", true], ["Calcul littéral", false], ["Équations", false], ["Fonctions affines", false], ["Probabilités", false], ["Statistiques", false], ["Trigonométrie", false]];
      topics.forEach(([name, on], i) => {
        const tx = x + 60 + (i % 2) * 326, ty = 290 + Math.floor(i / 2) * 58;
        c.rect(tx, ty, 314, 46, { rx: 9, fill: on ? C.softer : C.surface, stroke: on ? C.primary : C.border });
        if (i === 2) c.rect(tx - 3, ty - 3, 320, 52, { rx: 11, fill: "none", stroke: C.focus, sw: 3 });
        c.check(tx + 14, ty + 13, on);
        c.text(tx + 46, ty + 28, name, { size: 14, weight: on ? 700 : 400, fill: C.ink });
      });
      c.marker(1, x + 42, 312).marker(2, x + 360, 406);
      c.notice(x + 60, 542, 640, "Tu pourras changer ce choix à tout moment dans « Leçons vues ». Décocher une leçon n’efface aucun progrès et ne retire pas les révisions déjà prévues.", { tone: "plain" });
      c.marker(3, x + 42, 564);
      c.button(x + 220, 660, 320, 48, "Commencer", { kind: "primary" });
      c.text(640, 738, "Tu peux ne rien cocher et explorer librement.", { size: 12, fill: C.muted, anchor: "middle" });
      c.marker(4, x + 200, 684);
    },
    notes: [
      "Nothing is ticked at first; the app never infers it (spec 02). Lesson names are illustrative.",
      "Each row is one checkbox with a large target. Tab moves, Space toggles.",
      "Sets expectations so that unmarking does not feel risky.",
      "Never blocks: an empty selection leads to the empty state (07).",
    ],
    next: "→ 06 Home. The same list is reachable later from the “Leçons vues” tab.",
  },
  {
    id: "06", file: "06-home", flow: "B · Home", title: "Today",
    draw(c) {
      c.window().header("Aujourd’hui");
      c.marker(1, 756, 58);
      c.title(48, 142, "Aujourd’hui", 34);
      c.panel(48, 166, 760, 250);
      c.text(84, 250, "8", { size: 72, serif: true, fill: C.ink });
      c.text(136, 225, "questions t’attendent", { size: 22, weight: 700, fill: C.ink });
      c.text(136, 251, "6 à revoir · 2 nouvelles", { size: 15, fill: C.muted });
      c.button(84, 290, 320, 56, "Commencer la séance", { kind: "primary", focus: true, key: "Entrée", size: 16 });
      c.text(84, 384, "Tu peux t’arrêter quand tu veux. Ce qui est évalué est enregistré.", { size: 13, fill: C.muted, max: 620 });
      c.marker(2, 376, 232).marker(3, 66, 318);
      triangle(c, 590, 190, 190, 190, { labels: false });
      c.panel(48, 436, 760, 132);
      c.eyebrow(76, 470, "Reprendre");
      c.text(76, 500, "Une longueur à retrouver · Choisir une méthode", { size: 16, weight: 700, fill: C.ink });
      c.text(76, 524, "Commencée hier, pas encore évaluée. Tes cartes sont restées en place.", { size: 13, fill: C.muted, max: 500 });
      c.button(640, 480, 140, 42, "Reprendre");
      c.marker(4, 30, 500);
      c.panel(832, 166, 400, 196);
      c.eyebrow(860, 200, "Leçons vues en classe");
      c.text(860, 234, "Théorème de Thalès", { size: 14, fill: C.ink });
      c.text(860, 260, "Théorème de Pythagore", { size: 14, fill: C.ink });
      c.button(860, 290, 344, 42, "Cocher mes leçons");
      c.panel(832, 382, 400, 186);
      c.eyebrow(860, 416, "Explorer");
      c.para(860, 428, 344, "Choisis librement un exercice ou une carte, même sur une leçon non cochée.", { size: 14 });
      c.button(860, 502, 344, 42, "Explorer librement");
      c.marker(5, 816, 523);
      c.text(48, 772, "Contenu du 25 décembre 2026 · à jour", { size: 12, fill: C.muted });
      c.marker(6, 300, 768);
    },
    notes: [
      "Last successful backup is always visible. It turns amber when older than 7 days or unavailable (07).",
      "Only the remaining count and its split. No streaks, scores, timers or penalties.",
      "One primary action. The daily queue decides what comes first; the learner does not choose a level.",
      "Shown only when an unfinished, unrated draft exists. A draft is dropped if the exercise version changed; say so then.",
      "Free browsing is secondary but one click away (22).",
      "Content sync status. A failed sync keeps the old content and says so here (27).",
    ],
    next: "Start → 08, 13, 14, 16, 17 or 19, depending on the item.",
  },
  {
    id: "07", file: "07-home-empty", flow: "B · Home", title: "Nothing due, and reminders",
    draw(c) {
      c.window().header("Aujourd’hui", { backup: "⚠ Aucun dossier de sauvegarde", backupWarn: true });
      c.marker(1, 746, 58);
      c.title(48, 142, "Aujourd’hui", 34);
      c.notice(48, 166, 1184, "Aucun dossier de sauvegarde n’est choisi. Si cet ordinateur tombe en panne, ta progression sera perdue.      → Choisir un dossier", { tone: "warn", size: 14 });
      c.panel(48, 230, 760, 330);
      c.circle(108, 296, 26, { fill: C.soft });
      c.text(108, 305, "✓", { size: 26, fill: C.ok, anchor: "middle" });
      c.text(152, 292, "Rien à revoir pour le moment.", { size: 22, weight: 700, fill: C.ink });
      c.text(152, 318, "Prochaine révision : demain à partir de 17:40.", { size: 15, fill: C.muted });
      c.para(84, 344, 660, "Aucune nouvelle question n’est disponible dans tes leçons cochées. Coche une autre leçon vue en classe, ou explore librement.", { size: 15 });
      c.button(84, 420, 240, 46, "Cocher mes leçons", { kind: "primary" });
      c.button(340, 420, 220, 46, "Explorer librement");
      c.marker(2, 532, 312).marker(3, 66, 444);
      c.text(84, 516, "Si la limite du jour est atteinte : « Les 5 nouvelles questions du jour sont faites. »", { size: 13, fill: C.muted, italic: true, max: 700 });
      c.marker(4, 66, 512);
      c.panel(832, 230, 400, 330);
      c.eyebrow(860, 266, "Variantes du rappel de sauvegarde");
      let y = c.notice(860, 282, 344, "Dossier introuvable. Vérifie qu’il est disponible, ou choisis-en un autre.", { tone: "warn" });
      y = c.notice(860, y + 12, 344, "La dernière sauvegarde date de plus de 7 jours (15 décembre à 18:02).", { tone: "warn" });
      c.marker(5, 846, 300);
    },
    notes: [
      "Persistent, non-blocking reminder, in text and icon rather than colour alone.",
      "Gives the next due time as a clock time. There is no live countdown.",
      "Both ways forward: mark more lessons, or browse.",
      "Explains why nothing new appears when the daily limit is the cause.",
      "Other backup warnings required by spec 04.",
    ],
    next: "→ 05 (lessons) or 22 (browse).",
  },
];
