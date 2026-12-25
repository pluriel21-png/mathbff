// Regenerates the storyboard: node docs/design/v1-storyboard/build.mjs
import { writeFileSync, mkdirSync } from "node:fs";
import { Canvas, C, esc, wrapSvg } from "./lib.mjs";
import onboarding from "./screens-onboarding.mjs";
import player from "./screens-player.mjs";
import manage from "./screens-manage.mjs";

const QUESTIONS = {
  Q1: { short: "Product name and app identifier?", long: "Product name and app identifier. The screens use a placeholder. Needed before M0." },
  Q2: { short: "Show the learner their skill level?", long: "Should learners see a skill’s level (easy, intermediate, expert)? Drawn: no level name, only the help changes." },
  Q3: { short: "Show the next review date on rating buttons?", long: "Should the rating buttons show the resulting next review date? Drawn: no, to keep the self-rating honest." },
  Q4: { short: "Ask “independently?” only when it can count (expert level)?", long: "The spec asks the independent-success question after every successful rating, but in guided modes the honest answer is “no” and only expert-level answers count. Proposal: ask only at expert level. This would change spec 04." },
  Q5: { short: "When only a 10-minute step remains: end, browse or wait?", long: "When only a short learning step remains: drawn as “finish, or browse meanwhile”, with a clock time and no countdown. Agreed?" },
  Q6: { short: "Progress by topic only, or also skill by skill?", long: "Progress per topic only (as in the spec), or also expandable to skills? Drawn: topics only." },
  Q7: { short: "Unreadable database: may the learner restore a backup?", long: "Unreadable database: may the learner restore a backup after the unreadable file is set aside, untouched? As specified, the app is stuck." },
  Q8: { short: "Can the profile code be changed after first launch?", long: "Can the profile code be changed after first launch? Not specified. Drawn: no." },
  Q9: { short: "Keep the mockup’s visual style and “tu”?", long: "Visual direction: the screens reuse the mockup’s cream, green and terracotta style, serif titles and “tu”. Keep it?" },
  Q10: { short: "Replace the masculine “seul” in the French wording?", long: "The spec’s French rating and independence texts use the masculine “seul”. Use a neutral wording such as “sans aide”? Drawn: spec text as written." },
};

const screens = [...onboarding, ...player, ...manage];
mkdirSync(new URL("screens/", import.meta.url), { recursive: true });

for (const screen of screens) {
  const canvas = new Canvas();
  screen.draw(canvas);
  if (canvas.markers.length !== screen.notes.length || canvas.markers.some((m) => m.n < 1 || m.n > screen.notes.length)) {
    throw new Error(`Markers and notes differ on screen ${screen.id}`);
  }
  const questions = (screen.questions ?? []).map((id) => ({ id, short: QUESTIONS[id].short }));
  writeFileSync(new URL(`screens/${screen.file}.svg`, import.meta.url), wrapSvg(canvas, { ...screen, questions }));
}

function flowMap() {
  const c = new Canvas();
  const W = 1728, H = 980;
  const node = (id, x, y, label) => {
    c.rect(x, y, 210, 54, { rx: 10, fill: C.surface, stroke: "#8aa891" });
    c.text(x + 14, y + 22, id, { size: 12, weight: 700, fill: C.accent });
    c.text(x + 14, y + 42, label, { size: 13.5, weight: 700, fill: C.ink, max: 190 });
  };
  const column = (x, label) => c.text(x, 96, label.toUpperCase(), { size: 12, weight: 700, fill: C.muted, spacing: "1.2" });
  const line = (d, dash) => c.path(d, { stroke: "#566a60", sw: 1.8, dash });
  const link = (d, dash) => c.path(d, { stroke: "#566a60", sw: 1.8, arrow: true, dash });

  c.text(32, 44, "Storyboard v1 · flow map", { size: 26, weight: 700, fill: C.ink });
  c.text(32, 68, "Solid arrows: main path. Dashed: optional or recovery.", { size: 13 });

  column(40, "First launch");
  node("01", 40, 120, "Profile code");
  node("02", 40, 210, "Download");
  node("03", 40, 300, "Backup folder");
  node("04", 40, 390, "Restore offer");
  node("05", 40, 480, "Lessons seen");
  column(330, "Home");
  node("06", 330, 480, "Today");
  node("07", 330, 580, "Nothing due");
  column(640, "Questions in a session");
  node("08", 640, 120, "Guided, easy");
  node("13", 640, 210, "Guided, intermediate");
  node("14", 640, 330, "Expert question");
  node("15", 640, 420, "Expert answer");
  node("16", 640, 510, "Whole exercise");
  node("17", 640, 620, "Flashcard front");
  node("18", 640, 710, "Flashcard back");
  node("19", 640, 800, "Interactive figure");
  node("09", 900, 120, "Check and hints");
  node("10", 900, 210, "Solution");
  column(1190, "Rate and finish");
  node("11", 1190, 330, "Self-rating");
  node("12", 1190, 440, "Independent?");
  node("20", 1190, 620, "Comes back soon");
  node("21", 1190, 710, "Session end");
  column(1470, "Anytime from Home");
  node("22", 1470, 120, "Browse");
  node("23", 1470, 210, "Progress");
  node("24", 1470, 300, "Settings");
  node("25", 1470, 390, "Restore");
  node("26", 1470, 510, "Updates");
  node("27", 1470, 600, "Problems");
  node("28", 1470, 800, "Owner preview (separate)");

  for (const y of [174, 264, 354, 444]) link(`M145 ${y} v34`);
  link("M250 327 h26 v166 h-26", "5 4");
  link("M250 507 h78");
  link("M435 534 v44", "5 4");
  line("M540 507 h56 M596 147 V827");
  for (const y of [147, 237, 357, 537, 647, 827]) link(`M596 ${y} h42`);
  link("M850 147 h48");
  link("M850 237 h22 v-74 h26");
  link("M1005 174 v34", "5 4");
  // Everything that ends in a rating joins one trunk into screen 11.
  line("M1110 147 H1150 V827 M1110 237 H1150 M850 447 H1150 M850 537 H1150 M850 737 H1150 M850 827 H1150");
  link("M1150 357 h38");
  link("M745 384 v34");
  link("M745 674 v34");
  link("M1295 384 v54");
  link("M1295 494 v124");
  link("M1295 674 v34");
  c.text(1304, 415, "success", { size: 12, fill: C.muted });
  c.text(1304, 560, "queue empty", { size: 12, fill: C.muted });
  c.text(40, 920, "Rating “À revoir” skips screen 12. After each rating the next question opens until the queue is empty. “Terminer la séance” leads to 21 from any question.", { size: 14, fill: C.ink });

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="t">
<title id="t">Storyboard v1 flow map</title>
<rect width="${W}" height="${H}" fill="${C.bg}"/>
${c.out.join("\n")}
</svg>
`;
}
writeFileSync(new URL("screens/00-flow-map.svg", import.meta.url), flowMap());

const flows = [...new Set(screens.map((s) => s.flow))];
const slug = (s) => `flow-${s[0].toLowerCase()}`;
const figure = (file, caption) => `<figure id="${file}"><a href="screens/${file}.svg"><img src="screens/${file}.svg" alt="${esc(caption)}" loading="lazy"></a></figure>`;
const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Math trainer v1 · storyboard proposal</title>
<style>
body{margin:0;font-family:system-ui,-apple-system,sans-serif;background:${C.bg};color:${C.ink};line-height:1.55}
main{max-width:1760px;margin:0 auto;padding:24px}
nav{display:flex;flex-wrap:wrap;gap:8px}
a{color:${C.primary}}
nav a{background:#fff;border:1px solid ${C.border};border-radius:20px;padding:6px 12px;text-decoration:none;font-size:14px}
h2{margin-top:44px;border-bottom:2px solid ${C.border};padding-bottom:6px}
figure{margin:0 0 24px}
img{display:block;width:100%;height:auto;border:1px solid ${C.border};border-radius:8px;background:#fff}
ol.q li{margin-bottom:6px}
</style>
</head>
<body>
<main>
<h1>Math trainer v1 · storyboard proposal</h1>
<p>Proposal for review, not a decision: <a href="../../spec/README.md">the specification</a> remains the source of truth. Interface text is in French; design notes are in English. Lesson names, dates, counts and backup entries are illustrative. These are hypotheses that have not been tested with students.</p>
<p>Click a screen to open it at full size. Comments can refer to the screen number (for example “09”) or the question number (“Q4”).</p>
<nav aria-label="Flows">${flows.map((f) => `<a href="#${slug(f)}">${esc(f)}</a>`).join("")}<a href="#questions">Open questions</a></nav>
${figure("00-flow-map", "Flow map of all screens")}
${flows.map((flow) => `<section id="${slug(flow)}"><h2>${esc(flow)}</h2>
${screens.filter((s) => s.flow === flow).map((s) => figure(s.file, `${s.id} · ${s.title}`)).join("\n")}
</section>`).join("\n")}
<section id="questions"><h2>Open questions</h2>
<ol class="q">${Object.entries(QUESTIONS).map(([, q]) => `<li>${esc(q.long)}</li>`).join("")}</ol>
</section>
<section><h2>Proposals beyond the specification</h2>
<ul>
<li>Three-column player: problem and figure, work area, cards or rating.</li>
<li>Keyboard shortcuts: Enter, Space, V, 1–4, O/N, Escape.</li>
<li>Manual “save now” and “check for updates” in Settings.</li>
<li>Privacy sentences on screens 01 and 03.</li>
<li>Review counts in the backup list on screen 04.</li>
<li>“Modify” the rating before it is saved (screen 12).</li>
<li>A review is saved only once the independence question is answered; leaving before that records nothing.</li>
</ul></section>
<section><h2>To test with real students</h2>
<ul>
<li>Can they place and replace a card without explanation, by mouse and by keyboard?</li>
<li>Do they understand the four ratings, and choose “À revoir” after needing the answer?</li>
<li>Do they understand why the independence question is asked, and what “Apprise” means?</li>
<li>Can they find how to stop, and do they know their work is kept?</li>
<li>Is the three-column layout comfortable on their smallest laptop screen?</li>
</ul></section>
</main>
</body>
</html>
`;
writeFileSync(new URL("index.html", import.meta.url), html);
console.log(`${screens.length} screens, 1 flow map and index.html written`);
