// Standalone, resolution-independent section artwork. Run with node scripts/line-art.mjs.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
const { sin, PI } = Math;
const seq = (n, draw) =>
  Array.from({ length: n }, (_, i) => draw(i, i / (n - 1))).join("");
const ring = (x, y, a, b, r = 0, w = 3) =>
  `<ellipse rx="${a}" ry="${b}" transform="translate(${x} ${y}) rotate(${r})" stroke-width="${w}"/>`;
const path = (d) => `<path d="${d}"/>`;
const rect = (x, y, w, h, r, angle = 0) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" transform="rotate(${angle})"/>`;
const artworks = {
  goals:
    seq(9, (i) => ring(-8, 8, 12 + i * 10, 12 + i * 10)) +
    '<path d="M-8 8 L93 -83 M64 -82L93 -83 90 -54" stroke="#92bdff" stroke-width="8"/>',
  daily:
    seq(
      32,
      (i) =>
        `<path transform="rotate(${11.25 * i})" d="M0 -44L${i % 2 ? 8 : 14} ${i % 2 ? -82 : -104}" stroke-width="5"/>`,
    ) + ring(0, 0, 31, 31),
  contacts:
    seq(10, (i) => ring(-36, 0, 16 + i * 5, 31 + i * 6, -16)) +
    seq(10, (i) => ring(36, 0, 16 + i * 5, 31 + i * 6, 16)),
  links:
    seq(7, (i) =>
      rect(
        -100 + i * 5,
        -72 + i * 5,
        130 - i * 10,
        98 - i * 10,
        38 - i * 4,
        -27,
      ),
    ) +
    seq(7, (i) =>
      rect(
        -30 + i * 5,
        -26 + i * 5,
        130 - i * 10,
        98 - i * 10,
        38 - i * 4,
        -27,
      ),
    ),
  nutrition:
    seq(16, (i, t) => ring(0, 13, 7 + 84 * sin((t * PI) / 2), 76, 0, 2.6)) +
    seq(5, (i) => ring(22, -78, 29, 3 + i * 3, -19, 2.4)),
  summary: seq(13, (i) => path(`M-91 ${-48 + i * 9}l91 -42 91 42 -91 42Z`)),
  services: seq(32, (i, t) => {
    const theta = (i * 2 * PI) / 32;
    const radius = 66 + 6 * sin(theta * 3);
    return ring(
      radius * Math.cos(theta),
      radius * sin(theta),
      18 + 10 * sin(2 * theta),
      44 + 5 * sin(3 * theta),
      i * 11.25 + 36 + 22 * sin(theta * 2),
      3.6,
    );
  }),
  settings:
    seq(
      12,
      (i) =>
        `<g transform="rotate(${i * 30})">${rect(-14, -98, 28, 53, 9)}${rect(-7, -91, 14, 39, 6)}</g>`,
    ) +
    ring(0, 0, 33, 33) +
    ring(0, 0, 21, 21),
  telegram:
    seq(11, (i, t) =>
      path(
        `M-100 ${-14 + 3 * i} L98 -81 L${52 - 4 * i} ${93 - 4 * i} L-20 26 Z`,
      ),
    ) + path("M-20 26L98 -81M-20 26L-24 68L3 45"),
  promotion: seq(15, (i, t) =>
    ring(-84 + 151 * t, 0, 9 + 20 * t * t, 18 + 75 * t * t, 0, 3),
  ),
  charts: seq(15, (i, t) =>
    path(
      `M-99 ${23 + 4 * i}C-39 ${30 - 12 * i} -15 ${153 - 10 * i} 16 ${30 - 6 * i}S68 ${-31 + 7 * i} 99 ${-87 + 5 * i}`,
    ),
  ),
};
// Each stroke keeps its own transform. The nested group adds phase-shifted motion.
const motions = {
  goals: "ping",
  daily: "beam",
  contacts: "tide",
  links: "shift",
  nutrition: "turn",
  summary: "lift",
  services: "twist",
  settings: "ping",
  telegram: "fold",
  promotion: "beam",
  charts: "lift",
  target: "twist",
  apple: "turn",
};
const frames = {
  ping: "scale(.88)",
  beam: "scale(1.05,.78)",
  tide: "translate(6px,-6px) scale(.9,1.04)",
  shift: "translate(7px,4px) rotate(-6deg)",
  turn: "scale(.68,1.03)",
  lift: "translateY(-10px) scale(.91,1)",
  twist: "rotate(15deg) scale(.88,1.04)",
  fold: "skewX(-9deg) scale(.94,.87)",
};
function animate(name, svg) {
  let i = 0;
  const mode = motions[name];
  const light = name === "target" ? "#fff" : "#b6e4ff";
  const css = `<style>@media (prefers-reduced-motion:no-preference){
 .line{animation:flow 4.4s ease-in-out infinite;animation-delay:var(--lag);transform-origin:0 0}
 .line>*{animation:glint 4.4s ease-in-out infinite;animation-delay:var(--lag)}
 @keyframes flow{0%,75%,100%{transform:none}35%{transform:${frames[mode]}}}
 @keyframes glint{0%,74%,100%{opacity:.92}34%{stroke:${light};opacity:1}55%{opacity:.63}}
 }</style>`;
  return svg
    .replace(/<(ellipse|path|rect)\b[^>]*\/>/g, (shape) => {
      const lag = (i++ * (name === "daily" ? 0.135 : 0.18)).toFixed(3);
      return `<g class="line" style="--lag:-${lag}s">${shape}</g>`;
    })
    .replace(/<svg[^>]+>/, (tag) => tag + css);
}
for (const name of ["apple", "target"]) {
  const base = readFileSync(
    new URL("../public/studio/" + name + ".svg", import.meta.url),
    "utf8",
  );
  writeFileSync(
    new URL("../public/studio/home-" + name + ".svg", import.meta.url),
    animate(name, base),
  );
}
mkdirSync(new URL("../public/studio/static/", import.meta.url), {recursive:true});
for (const [name, body] of Object.entries(artworks)) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-126 -126 252 252" width="240" height="240"><defs><linearGradient id="ink" gradientUnits="userSpaceOnUse" x1="-75" y1="-85" x2="75" y2="85"><stop stop-color="#80bcff"/><stop offset=".45" stop-color="#387aff"/><stop offset="1" stop-color="#174aff"/></linearGradient></defs><g fill="none" stroke="url(#ink)" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round">${body}</g></svg>`;
  writeFileSync(new URL("../public/studio/static/" + name + ".svg", import.meta.url),
    svg.replace(/-?\d+\.\d{4,}/g, x => String(+Number(x).toFixed(2))));
  writeFileSync(
    new URL("../public/studio/" + name + ".svg", import.meta.url),
    animate(name, svg).replace(/-?\d+\.\d{4,}/g, (x) =>
      String(+Number(x).toFixed(2)),
    ),
  );
}
