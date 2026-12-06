// Rendert App-Icon und Startbild (die Coach-Kugel) pixelweise mit pngjs.
// Aufruf im Ordner mobile: node scripts/make-icon.js  → schreibt assets/images/icon.png und splash-icon.png
const path = require('path');
const fs = require('fs');
const root = path.join(__dirname, '..');
const { PNG } = require(path.join(root, 'node_modules', 'pngjs'));

const hex = (h) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const add = (a, b, k) => a.map((v, i) => v + b[i] * k);
const clamp = (v) => Math.max(0, Math.min(1, v));
const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t); };

const BG = hex('#0A0C0B');
const VIOLET = hex('#A991FF');
const DEEP = hex('#1E1450');
const MID = hex('#6A4FE0');
const BLOBS = [
  { c: hex('#B79CFF'), x: -0.28, y: -0.3, r: 0.62, k: 0.95 },
  { c: hex('#4FA8FF'), x: 0.34, y: 0.18, r: 0.58, k: 0.85 },
  { c: hex('#FF6FD8'), x: -0.05, y: 0.5, r: 0.5, k: 0.8 },
];

// Liefert [r,g,b,a] für Punkt (u,v) in -1..1 (Bildmitte = 0). sphereR: Radius der Kugel, withBg: Hintergrund malen.
function shade(u, v, sphereR, withBg) {
  const d = Math.hypot(u, v);
  let col = withBg ? [...BG] : [0, 0, 0];
  let alpha = withBg ? 1 : 0;
  // Schein um die Kugel
  const g = Math.exp(-Math.pow(Math.max(0, d - sphereR * 0.6) / (sphereR * 0.75), 2));
  const glowCol = mix(VIOLET, hex('#6E7BFF'), smooth(sphereR, sphereR * 1.8, d));
  if (withBg) col = add(col, glowCol, 0.42 * g);
  else { alpha = clamp(0.55 * g); col = glowCol; }
  if (d < sphereR + 1.5 / 512) {
    const x = u / sphereR, y = v / sphereR; // -1..1 in der Kugel
    const r = Math.hypot(x, y);
    let s = mix(MID, DEEP, smooth(0, 1.15, Math.hypot(x, y - 0.1)));
    for (const b of BLOBS) {
      const bd = Math.hypot(x - b.x, y - b.y) / b.r;
      s = mix(s, b.c, b.k * Math.exp(-bd * bd * 1.6));
    }
    // Rand abdunkeln (Kugelform)
    s = mix(s, hex('#0B0620'), 0.6 * smooth(0.62, 1.0, r));
    // Glanzlicht oben links
    const hl = Math.hypot((x + 0.3) * 0.85, y + 0.5) / 0.62;
    s = add(s, [1, 1, 1], 0.42 * Math.exp(-hl * hl * 2.4));
    // feiner Lichtrand: oben hell, unten bläulich
    const rim = smooth(0.93, 0.995, r) * (1 - smooth(0.995, 1.0, r));
    const rimCol = mix([1, 1, 1], hex('#9FD0FF'), clamp((y + 1) / 2));
    s = add(s, rimCol, rim * (0.25 + 0.35 * Math.abs(y)));
    const edge = 1 - smooth(sphereR - 1.2 / 512, sphereR + 1.2 / 512, d); // Kantenglättung
    col = mix(col, s, edge);
    alpha = Math.max(alpha, edge);
  }
  return [...col.map(clamp), clamp(alpha)];
}

function render(size, sphereR, withBg, file) {
  const png = new PNG({ width: size, height: size, colorType: withBg ? 2 : 6, inputHasAlpha: true });
  const ss = 2; // Supersampling
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let acc = [0, 0, 0, 0];
      for (let sy = 0; sy < ss; sy++) for (let sx = 0; sx < ss; sx++) {
        const u = ((px + (sx + 0.5) / ss) / size) * 2 - 1;
        const v = ((py + (sy + 0.5) / ss) / size) * 2 - 1;
        const c = shade(u, v, sphereR, withBg);
        acc = acc.map((a, i) => a + (i < 3 ? c[i] * c[3] : c[3]));
      }
      const n = ss * ss;
      const a = acc[3] / n;
      const i = (py * size + px) * 4;
      for (let k = 0; k < 3; k++) png.data[i + k] = Math.round(255 * (a > 0 ? acc[k] / acc[3] : 0));
      png.data[i + 3] = Math.round(255 * (withBg ? 1 : a));
    }
  }
  fs.writeFileSync(file, PNG.sync.write(png, { colorType: withBg ? 2 : 6 }));
  console.log('wrote', file);
}

const out = path.join(root, 'assets', 'images');
render(1024, 0.56, true, path.join(out, 'icon.png'));
render(512, 0.62, false, path.join(out, 'splash-icon.png'));
