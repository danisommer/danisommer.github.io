import { readFileSync } from "node:fs";
const src = readFileSync(new URL("../../js/core/dot-field.js", import.meta.url), "utf8");
const grab = (name) => {
  const start = src.indexOf(`function ${name}(`);
  if (start < 0) throw new Error(name);
  let depth = 0;
  for (let i = src.indexOf("{", start); i < src.length; i += 1) {
    if (src[i] === "{") depth += 1;
    if (src[i] === "}" && --depth === 0) return src.slice(start, i + 1);
  }
};
const bite = src.match(/const BITE = [^;]+;/)[0];
const SPACING = 22;
let covered = [];
const coveredCells = () => covered;
const api = new Function("SPACING", "coveredCells", `${bite}\n${["falloff", "centroid", "cellKey", "pieces", "reshape", "biteTargets"].map(grab).join("\n")}\nreturn { biteTargets, cellKey, falloff };`)(SPACING, coveredCells);

let failures = 0;
const check = (name, ok, detail = "") => { if (!ok) failures += 1; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`); };

const drop = { x: 110 + 7, y: 110 + 5, radius: 80 };
covered = [];
for (let row = 0; row < 11; row += 1) for (let column = 0; column < 11; column += 1) {
  const x = column * SPACING, y = row * SPACING + SPACING / 2;
  const base = api.falloff(x, y, drop.x, drop.y, drop.radius);
  if (base > 0) covered.push({ key: api.cellKey(row, column), row, column, x, y, base });
}
const byKey = (list) => new Map(list.map((cell) => [cell.key, cell]));
const sum = (list, field) => list.reduce((total, cell) => total + cell[field], 0);

const intact = api.biteTargets(null, null, drop, new Set(), 0);
check("foco intacto fica igual", intact.every((cell) => cell.target === cell.base));

const nibble = api.biteTargets(null, null, drop, new Set([covered[0].key]), 0);
const drift = Math.max(...nibble.filter((cell) => cell.key !== covered[0].key).map((cell) => Math.abs(cell.target - cell.base)));
check("mordida na borda quase não muda o resto", drift < 0.06, `maior diferença ${drift.toFixed(3)}`);

const middle = 5;
const cut = new Set(covered.filter((cell) => cell.column === middle).map((cell) => cell.key));
const split = api.biteTargets(null, null, drop, cut, 0);
check("coluna comida fica apagada", split.filter((cell) => cut.has(cell.key)).every((cell) => cell.target === 0));
for (const [label, side] of [["esquerda", (c) => c.column < middle], ["direita", (c) => c.column > middle]]) {
  const half = split.filter(side);
  const before = covered.filter(side);
  check(`${label}: luz total conservada`, Math.abs(sum(half, "target") - sum(before, "base")) < 1e-9, `${sum(half, "target").toFixed(3)} vs ${sum(before, "base").toFixed(3)}`);
  const row = half.filter((cell) => cell.row === middle).sort((a, b) => a.column - b.column);
  const oldRow = before.filter((cell) => cell.row === middle).sort((a, b) => a.column - b.column);
  const inner = label === "esquerda" ? row.at(-1) : row[0];
  const outer = label === "esquerda" ? row[0] : row.at(-1);
  const oldInner = label === "esquerda" ? oldRow.at(-1) : oldRow[0];
  const oldOuter = label === "esquerda" ? oldRow[0] : oldRow.at(-1);
  const peak = row.reduce((best, cell) => (cell.target > best.target ? cell : best));
  console.log(`      ${label} linha do meio antes: ${oldRow.map((c) => c.base.toFixed(2)).join(" ")}`);
  console.log(`      ${label} linha do meio depois: ${row.map((c) => c.target.toFixed(2)).join(" ")}`);
  check(`${label}: o pico saiu da beira do corte`, peak !== inner, `pico na coluna ${peak.column}`);
  check(`${label}: as duas beiradas ficaram parecidas`, Math.abs(inner.target - outer.target) < Math.abs(oldInner.base - oldOuter.base) / 3, `beira do corte ${inner.target.toFixed(2)} · beira de fora ${outer.target.toFixed(2)} (antes ${oldInner.base.toFixed(2)} · ${oldOuter.base.toFixed(2)})`);
}

const lone = covered.find((cell) => cell.row === middle && cell.column === middle);
const ring = new Set(covered.filter((cell) => cell !== lone && Math.abs(cell.row - middle) <= 1 && Math.abs(cell.column - middle) <= 1).map((cell) => cell.key));
const island = byKey(api.biteTargets(null, null, drop, ring, 0)).get(lone.key);
check("ilha de uma célula guarda a própria luz", Math.abs(island.target - lone.base) < 1e-9);

const all = new Set(covered.map((cell) => cell.key));
check("tudo comido apaga o foco", api.biteTargets(null, null, drop, all, 0).every((cell) => cell.target === 0));
console.log(failures ? `${failures} FALHA(S)` : "TUDO OK");
