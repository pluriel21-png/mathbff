// Drawing primitives for the storyboard SVGs. Coordinates are relative to the app window.
export const C = {
  bg: "#f6f5ef", bar: "#fbfbf8", surface: "#ffffff", border: "#d5e0d3", line: "#e4eae1",
  ink: "#1f3a33", text: "#33514a", muted: "#566a60",
  primary: "#285247", soft: "#e8f2e6", softer: "#f5f9f2",
  accent: "#a9492a", accentDeco: "#df805f", accentSoft: "#fbeee6",
  warn: "#fff4e3", warnLine: "#b9792a", warnText: "#6b4518",
  ok: "#2b6844", focus: "#c4532f", note: "#2f46b5", question: "#7d2f8f",
};

const SANS = "system-ui, -apple-system, 'Segoe UI', sans-serif";
const SERIF = "Georgia, 'Times New Roman', serif";

export const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// French typography: keep punctuation, units and equations attached.
const nbsp = (s) => String(s).replace(/ ([?!:;»])/g, "\u00a0$1").replace(/« /g, "«\u00a0").replace(/(\d) cm\b/g, "$1\u00a0cm").replace(/\} = \{/g, "}\u00a0=\u00a0{");

// Arrowheads are plain paths: some SVG viewers ignore markers.
function arrowHead(d) {
  let x = 0, y = 0, dx = 0, dy = 0;
  for (const [, command, args] of d.matchAll(/([MHVhv])\s*([^MHVhv]*)/g)) {
    const [a, b] = args.trim().split(/[\s,]+/).map(Number);
    const px = x, py = y;
    if (command === "M") { x = a; y = b; }
    else if (command === "H") x = a;
    else if (command === "h") x += a;
    else if (command === "V") y = a;
    else y += a;
    dx = Math.sign(x - px);
    dy = Math.sign(y - py);
  }
  return `M${x} ${y} L${x - dx * 9 - dy * 5} ${y - dy * 9 - dx * 5} L${x - dx * 9 + dy * 5} ${y - dy * 9 + dx * 5} Z`;
}

export function measure(s, size, bold = false) {
  let w = 0;
  for (const ch of s) {
    if ("ijl.,:;'’|!".includes(ch)) w += 0.28;
    else if ("frt()[]-/".includes(ch)) w += 0.39;
    else if (ch === " " || ch === "\u00a0") w += 0.29;
    else if ("mwMW".includes(ch)) w += 0.87;
    else if (/[A-ZÀÉÈ]/.test(ch)) w += 0.68;
    else if (/[0-9=+−×…]/.test(ch)) w += 0.61;
    else w += 0.55;
  }
  return w * size * (bold ? 1.06 : 1);
}

// "{AD/AB}" is drawn as a stacked fraction.
function tokens(str) {
  const out = [];
  const protectedStr = nbsp(str).replace(/\{[^}]*\}/g, (m) => m.replace(/ /g, "\u00a0"));
  for (const word of protectedStr.split(" ")) {
    const parts = word.split(/(\{[^}]*\/[^}]*\})/).filter(Boolean);
    out.push(parts.map((p) => {
      const m = p.match(/^\{(.*)\/(.*)\}$/);
      return m ? { n: m[1], d: m[2] } : { s: p };
    }));
  }
  return out;
}

const partWidth = (p, size, bold) => p.s !== undefined
  ? measure(p.s, size, bold)
  : Math.max(measure(p.n, size * 0.92, bold), measure(p.d, size * 0.92, bold)) + 6;
const wordWidth = (w, size, bold) => w.reduce((a, p) => a + partWidth(p, size, bold), 0);

export class Canvas {
  constructor() { this.out = []; this.markers = []; }
  push(s) { this.out.push(s); return this; }

  rect(x, y, w, h, { rx = 8, fill = C.surface, stroke = "none", sw = 1, dash, opacity } = {}) {
    return this.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${dash ? ` stroke-dasharray="${dash}"` : ""}${opacity !== undefined ? ` opacity="${opacity}"` : ""}/>`);
  }
  circle(x, y, r, { fill = C.primary, stroke = "none", sw = 1, dash } = {}) {
    return this.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`);
  }
  path(d, { stroke = C.ink, sw = 2, fill = "none", dash, arrow = false, opacity } = {}) {
    this.push(`<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash}"` : ""}${opacity !== undefined ? ` opacity="${opacity}"` : ""}/>`);
    if (arrow) this.push(`<path d="${arrowHead(d)}" fill="${stroke}"/>`);
    return this;
  }
  text(x, y, str, { size = 14, fill = C.text, weight = 400, anchor = "start", serif = false, italic = false, max, spacing } = {}) {
    const right = max === undefined ? "" : ` data-r="${anchor === "middle" ? x + max / 2 : x + max}"`;
    return this.push(`<text x="${x}" y="${y}" font-family="${serif ? SERIF : SANS}" font-size="${size}" font-weight="${weight}" fill="${fill}"${anchor !== "start" ? ` text-anchor="${anchor}"` : ""}${italic ? ' font-style="italic"' : ""}${spacing ? ` letter-spacing="${spacing}"` : ""}${right}>${esc(nbsp(str))}</text>`);
  }

  lines(w, str, size, bold) {
    const lines = [[]];
    let used = 0;
    const space = measure(" ", size, bold);
    for (const word of tokens(str)) {
      const ww = wordWidth(word, size, bold);
      const cur = lines[lines.length - 1];
      if (cur.length && used + space + ww > w) { lines.push([word]); used = ww; }
      else { used += (cur.length ? space : 0) + ww; cur.push(word); }
    }
    return lines;
  }

  height(w, str, { size = 14, lh = 1.45, weight = 400 } = {}) {
    return this.lines(w, str, size, weight >= 600)
      .reduce((a, l) => a + size * lh + (l.some((word) => word.some((p) => p.n !== undefined)) ? size * 1.05 : 0), 0);
  }

  // Wrapped text; y is the top of the block. Returns the bottom.
  para(x, y, w, str, { size = 14, fill = C.text, weight = 400, lh = 1.45, serif = false, italic = false, anchor = "start" } = {}) {
    const bold = weight >= 600;
    const font = `font-family="${serif ? SERIF : SANS}" font-size="${size}" font-weight="${weight}" fill="${fill}"${italic ? ' font-style="italic"' : ""}`;
    let top = y;
    for (const line of this.lines(w, str, size, bold)) {
      const hasFraction = line.some((word) => word.some((p) => p.n !== undefined));
      const boxH = size * lh + (hasFraction ? size * 1.05 : 0);
      const base = top + boxH / 2 + size * 0.34;
      const total = line.reduce((a, word) => a + wordWidth(word, size, bold), 0) + (line.length - 1) * measure(" ", size, bold);
      if (!hasFraction) {
        const s = line.map((word) => word.map((p) => p.s).join("")).join(" ");
        const tx = anchor === "middle" ? x + w / 2 : x;
        this.push(`<text x="${tx}" y="${base.toFixed(1)}" ${font}${anchor === "middle" ? ' text-anchor="middle"' : ""} data-r="${x + w}">${esc(s)}</text>`);
      } else {
        let cx = anchor === "middle" ? x + (w - total) / 2 : x;
        for (const word of line) {
          for (const p of word) {
            const pw = partWidth(p, size, bold);
            if (p.s !== undefined) {
              this.push(`<text x="${cx.toFixed(1)}" y="${base.toFixed(1)}" ${font} data-r="${x + w}">${esc(p.s)}</text>`);
            } else {
              const mid = base - size * 0.34;
              const half = cx + pw / 2;
              this.push(`<text x="${half.toFixed(1)}" y="${(mid - 4).toFixed(1)}" ${font.replace(`font-size="${size}"`, `font-size="${size * 0.92}"`)} text-anchor="middle">${esc(p.n)}</text>`);
              this.path(`M${(cx + 1).toFixed(1)} ${mid.toFixed(1)} h${(pw - 2).toFixed(1)}`, { stroke: fill, sw: 1.2 });
              this.push(`<text x="${half.toFixed(1)}" y="${(mid + size * 0.86 + 1).toFixed(1)}" ${font.replace(`font-size="${size}"`, `font-size="${size * 0.92}"`)} text-anchor="middle">${esc(p.d)}</text>`);
            }
            cx += pw;
          }
          cx += measure(" ", size, bold);
        }
      }
      top += boxH;
    }
    return top;
  }

  button(x, y, w, h, label, { kind = "secondary", focus = false, key, size = 14 } = {}) {
    const styles = {
      primary: { fill: C.primary, stroke: C.primary, color: "#ffffff" },
      secondary: { fill: C.surface, stroke: "#8aa891", color: C.ink },
      quiet: { fill: C.soft, stroke: C.soft, color: C.ink },
      disabled: { fill: "#e9ece6", stroke: "#e9ece6", color: "#6d7a72" },
    }[kind];
    if (focus) this.rect(x - 4, y - 4, w + 8, h + 8, { rx: 12, fill: "none", stroke: C.focus, sw: 3 });
    this.rect(x, y, w, h, { rx: 9, fill: styles.fill, stroke: styles.stroke });
    const keyW = key ? measure(key, 11, true) + 12 : 0;
    const textX = x + (w - (key ? keyW + 8 : 0)) / 2;
    this.text(textX, y + h / 2 + size * 0.35, label, { size, weight: 700, fill: styles.color, anchor: "middle", max: w - keyW });
    if (key) {
      this.rect(x + w - keyW - 9, y + h / 2 - 10, keyW, 20, { rx: 4, fill: "none", stroke: kind === "primary" ? "#a9c4bb" : "#9fb3a4" });
      this.text(x + w - keyW / 2 - 9, y + h / 2 + 4, key, { size: 11, weight: 700, fill: styles.color, anchor: "middle" });
    }
    return this;
  }

  chip(x, y, label, { fill = C.soft, color = C.ink, stroke = "none", size = 12 } = {}) {
    const w = Math.ceil(measure(label, size, true)) + 20;
    this.rect(x, y, w, size + 14, { rx: (size + 14) / 2, fill, stroke });
    this.text(x + w / 2, y + size + 5, label, { size, weight: 700, fill: color, anchor: "middle" });
    return w;
  }

  notice(x, y, w, str, { tone = "info", size = 13 } = {}) {
    const t = { info: [C.soft, C.ok, C.ink], warn: [C.warn, C.warnLine, C.warnText], plain: [C.softer, "#8aa891", C.text] }[tone];
    const h = this.height(w - 30, str, { size }) + 18;
    this.rect(x, y, w, h, { rx: 7, fill: t[0] });
    this.rect(x, y, 4, h, { rx: 2, fill: t[1] });
    this.para(x + 16, y + 9, w - 30, str, { size, fill: t[2] });
    return y + h;
  }

  panel(x, y, w, h) { return this.rect(x, y, w, h, { rx: 12, fill: C.surface, stroke: C.line }); }
  eyebrow(x, y, str, fill = C.muted) { return this.text(x, y, str.toUpperCase(), { size: 11, weight: 700, fill, spacing: "1.2" }); }
  title(x, y, str, size = 24) { return this.text(x, y, str, { size, serif: true, fill: C.ink }); }

  check(x, y, on) {
    this.rect(x, y, 20, 20, { rx: 5, fill: on ? C.primary : C.surface, stroke: on ? C.primary : "#7d9a85", sw: 1.5 });
    if (on) this.path(`M${x + 4} ${y + 10} l4 4 l8 -8`, { stroke: "#ffffff", sw: 2.5 });
    return this;
  }
  radio(x, y, on) {
    this.circle(x + 10, y + 10, 9, { fill: C.surface, stroke: on ? C.primary : "#7d9a85", sw: 1.5 });
    if (on) this.circle(x + 10, y + 10, 5, { fill: C.primary });
    return this;
  }

  marker(n, x, y) { this.markers.push({ n, x, y }); return this; }

  window({ browser } = {}) {
    this.rect(0, 0, 1280, 800, { rx: 12, fill: C.bg, stroke: "#b9c4b8" });
    this.path("M0 30 v-18 a12 12 0 0 1 12 -12 h1256 a12 12 0 0 1 12 12 v18 z", { fill: "#e9ebe4", stroke: "none" });
    ["#ec6a5e", "#f4bf4f", "#61c554"].forEach((c, i) => this.circle(18 + i * 20, 15, 6, { fill: c }));
    this.text(640, 19, browser ?? "‹Nom de l’application›", { size: 12, fill: C.muted, anchor: "middle" });
    return this;
  }

  header(active, { backup = "Sauvegarde : fichier écrit hier à 18:12", backupWarn = false } = {}) {
    this.rect(0, 30, 1280, 56, { rx: 0, fill: C.bar });
    this.path("M0 86 h1280", { stroke: C.line, sw: 1 });
    this.rect(20, 42, 32, 32, { rx: 9, fill: "#d8e6d9" });
    this.text(36, 66, "✳", { size: 22, fill: C.primary, anchor: "middle" });
    let x = 72;
    for (const tab of ["Aujourd’hui", "Explorer", "Leçons vues", "Progrès", "Réglages"]) {
      const w = measure(tab, 14, true) + 28;
      if (tab === active) this.rect(x, 43, w, 30, { rx: 15, fill: C.primary });
      this.text(x + w / 2, 63, tab, { size: 14, weight: 700, fill: tab === active ? "#ffffff" : C.text, anchor: "middle" });
      x += w + 6;
    }
    const bw = measure(backup, 12, true) + 24;
    const bx = 1178 - bw;
    this.rect(bx, 45, bw, 26, { rx: 13, fill: backupWarn ? C.warn : C.softer, stroke: backupWarn ? C.warnLine : C.line });
    this.text(bx + bw / 2, 62, backup, { size: 12, weight: 700, fill: backupWarn ? C.warnText : C.muted, anchor: "middle" });
    this.text(1260, 63, "p-7f3k", { size: 13, weight: 700, fill: C.ink, anchor: "end" });
    return this;
  }

  sessionHeader(label, sub, { end = "Terminer la séance" } = {}) {
    this.rect(0, 30, 1280, 56, { rx: 0, fill: C.bar });
    this.path("M0 86 h1280", { stroke: C.line, sw: 1 });
    this.text(24, 56, label, { size: 15, weight: 700, fill: C.ink });
    this.text(24, 74, sub, { size: 12, fill: C.muted });
    this.button(1096, 41, 164, 34, end, { size: 13 });
    return this;
  }
}

// Triangle of the Thales example: A(5,7) B(0,0) C(10,0), D and E at 2/3 from A.
export function triangle(c, x, y, w, h, { eRatio = 2 / 3, labels = true, names = true, parallel = true, handle = false } = {}) {
  const s = Math.min(w / 12, h / 9);
  const ox = x + (w - 12 * s) / 2, oy = y + (h - 9 * s) / 2;
  const P = (px, py) => [+(ox + (px + 1) * s).toFixed(1), +(oy + (8 - py) * s).toFixed(1)];
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const A = P(5, 7), B = P(0, 0), Cc = P(10, 0);
  const D = lerp(A, B, 2 / 3), E = lerp(A, Cc, eRatio);
  const k = names ? 1 : 0.6;
  c.path(`M${A} L${B} L${Cc} Z`, { fill: "#f6e3c8", stroke: "#2d514a", sw: 2.5 });
  c.path(`M${D} L${E}`, { stroke: "#2d514a", sw: 2.5 });
  if (parallel) {
    for (const [mx, my] of [lerp(D, E, 0.5), lerp(B, Cc, 0.5)]) {
      c.path(`M${mx - 9 * k} ${my - 6 * k} l${7 * k} ${6 * k} ${-7 * k} ${6 * k} M${mx} ${my - 6 * k} l${7 * k} ${6 * k} ${-7 * k} ${6 * k}`, { stroke: C.accent, sw: 2 * k });
    }
  }
  const dots = [[A, "A", -5, -10], [B, "B", -18, 12], [Cc, "C", 8, 12], [D, "D", -20, 2], [E, "E", handle ? 22 : 10, 2]];
  for (const [[px, py], name, dx, dy] of dots) {
    c.circle(px, py, 4.5 * k, { fill: name === "B" || name === "C" ? "#2d514a" : C.accent });
    if (names) c.text(px + dx, py + dy, name, { size: 15, weight: 700, fill: C.ink });
  }
  if (handle) {
    c.circle(E[0], E[1], 14, { fill: "none", stroke: C.focus, sw: 3 });
    c.path(`M${E[0] + 24} ${E[1] - 26} l14 20 M${E[0] + 38} ${E[1] - 6} l-1 -9 M${E[0] + 38} ${E[1] - 6} l-8 -3`, { stroke: C.accent, sw: 2 });
    c.path(`M${E[0] + 24} ${E[1] - 26} l9 1 M${E[0] + 24} ${E[1] - 26} l1 9`, { stroke: C.accent, sw: 2 });
  }
  if (labels) {
    const at = (p, q, dx, dy, t) => { const [mx, my] = lerp(p, q, 0.5); c.text(mx + dx, my + dy, t, { size: 13, fill: C.ink, weight: 600 }); };
    at(A, D, -40, -2, "4 cm");
    at(D, B, -40, 0, "2 cm");
    at(A, E, 12, -2, "6 cm");
    at(E, Cc, 12, 0, "?");
  }
  return { A, B, C: Cc, D, E };
}

export function wrapSvg(canvas, { id, flow, title, notes, next, questions = [] }) {
  const W = 1728, H = 896, side = new Canvas();
  side.text(24, 30, flow.toUpperCase(), { size: 12, weight: 700, fill: C.muted, spacing: "1.2" });
  side.text(24, 56, `${id} · ${title}`, { size: 22, weight: 700, fill: C.ink });
  let y = 72;
  side.text(1328, y + 14, "DESIGN NOTES", { size: 12, weight: 700, fill: C.note, spacing: "1.2" });
  y += 30;
  notes.forEach((n, i) => {
    side.circle(1340, y + 11, 11, { fill: C.note });
    side.text(1340, y + 15, String(i + 1), { size: 12, weight: 700, fill: "#ffffff", anchor: "middle" });
    y = side.para(1360, y, 344, n, { size: 14, fill: C.ink }) + 12;
  });
  if (next) {
    y += 4;
    side.text(1328, y + 14, "NEXT", { size: 12, weight: 700, fill: C.note, spacing: "1.2" });
    y = side.para(1328, y + 22, 376, next, { size: 14, fill: C.ink }) + 14;
  }
  if (questions.length) {
    side.text(1328, y + 14, "TO DECIDE", { size: 12, weight: 700, fill: C.question, spacing: "1.2" });
    y += 24;
    for (const q of questions) {
      side.chip(1328, y, q.id, { fill: C.question, color: "#ffffff", size: 11 });
      y = side.para(1384, y + 2, 320, q.short, { size: 13.5, fill: C.ink }) + 10;
    }
  }
  if (y > H) throw new Error(`Notes overflow on screen ${id}: ${Math.round(y)}`);
  const badges = new Canvas();
  for (const m of canvas.markers) {
    badges.circle(m.x, m.y, 12, { fill: C.note, stroke: "#ffffff", sw: 2 });
    badges.text(m.x, m.y + 4, String(m.n), { size: 12, weight: 700, fill: "#ffffff", anchor: "middle" });
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="t">
<title id="t">${esc(`${id} · ${title}`)}</title>
<rect width="${W}" height="${H}" fill="#ffffff"/>
${side.out.join("\n")}
<g transform="translate(24,72)">
${canvas.out.join("\n")}
${badges.out.join("\n")}
</g>
</svg>
`;
}
