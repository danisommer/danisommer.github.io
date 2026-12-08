/**
 * Gera os três PDFs de demonstração do Compass+ (matriz, histórico, turmas abertas) sem dados reais:
 * a matriz e as turmas vêm das fixtures anonimizadas do próprio repositório (documentos institucionais) e o
 * histórico é de um aluno fictício, no layout do Portal do Aluno, com resumos calculados pelas mesmas regras do app.
 * Depois relê os PDFs com a extração e o parser do app e falha se a leitura não bater.
 *
 * Uso (na pasta do clone, com as dependências instaladas): npx tsx <este arquivo> <clone> <pasta de saída>
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";

const PAGE = { width: 595.32, height: 841.92 };
const PX_PER_PT = 96 / 72;
const FONT = "DejaVu Sans";
const STUDENT = { firstYear: 2025, completedPeriods: 3, period: 4, elective: "FCH7FB", seed: 20250301 };
const ROW = { size: 6.24, gap: 16.7, first: 106, wrapChars: 18, above: -3.4, below: 3.4 };
const LIST = { size: 6.67, gap: 9.4 };
const COLUMNS = {
  required: { period: 33, code: 94, name: 122, turma: 201, type: 226, chs: 246, cht: 265, chext: 283, grade: 332, freq: 355, term: 378, year: 425, status: 443 },
  optional: { period: 33, code: 98, name: 128, turma: 213, type: 239, chs: 261, cht: 282, chext: 302, grade: 354, freq: 379, term: 404, year: 445, status: 464 },
  set: { id: 33, name: 67, start: 206, end: 261, chs: 310, required: 327, done: 384, missing: 473, validated: 518 },
  setDetail: { id: 33, name: 71, period: 205, code: 239, title: 272, chs: 451, cht: 486, chext: 520 },
  missing: { period: 33, code: 210, name: 276 },
  general: { label: 33, total: 140, taken: 236, approved: 284, missing: 418, approvedByStudent: 466 },
  extension: { label: 33, total: 314, done: 370, missing: 434, status: 500 },
};
const TURMAS = ["S11", "S13", "S71", "S73", "N21"];

const [cloneArg, outArg] = process.argv.slice(2);
if (!cloneArg || !outArg) {
  console.error("Uso: npx tsx demo-pdfs.mjs <clone do compass-plus> <pasta de saída>");
  process.exit(2);
}
const clone = resolve(cloneArg);
const out = resolve(outArg);
const parser = await import(join(clone, "src/parser.ts"));
const { conferirComHistorico } = await import(join(clone, "src/requisitos.ts"));
const { extrairPaginasDoDocumento } = await import(join(clone, "src/pdf-extracao.ts"));
const { getDocument } = await import(join(clone, "node_modules/pdfjs-dist/legacy/build/pdf.mjs"));
const { chromium } = createRequire(new URL("../../node_modules/", import.meta.url))("playwright");

const fixture = (name) => JSON.parse(readFileSync(join(clone, "test/fixtures", `${name}.json`), "utf8"));
const fixtures = { matriz: fixture("matriz"), historico: fixture("historico"), turmas: fixture("turmas") };
const matrizLida = parser.parseMatriz(fixtures.matriz);
const resumoFixture = parser.parseHistorico(fixtures.historico).resumoOptativas;
const estrutura = parser.estruturarConjuntos(matrizLida, resumoFixture);
if (!estrutura.ok) throw new Error(`Fixtures sem estrutura de conjuntos: ${estrutura.problemas.join("; ")}`);
const matriz = estrutura.matriz;

const student = fictitiousStudent(matriz);
const pages = {
  matriz: fixtures.matriz,
  historico: historicoPages(matriz, student),
  turmas: fixtures.turmas,
};

mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
try {
  for (const [name, content] of Object.entries(pages)) {
    writeFileSync(join(out, `${name}.pdf`), await renderPdf(browser, content));
  }
} finally {
  await browser.close();
}
await check(student);
console.log(`PDFs de demonstração em ${out}: matriz.pdf, historico.pdf, turmas.pdf`);

/** Aluno fictício: aprovado nas obrigatórias com turma dos períodos 1 a `completedPeriods` e em uma optativa. */
function fictitiousStudent(m) {
  const random = mulberry32(STUDENT.seed);
  const pick = (min, max, step) => min + step * Math.floor(random() * ((max - min) / step + 1));
  const term = (period) => ({ term: period % 2 === 1 ? 1 : 2, year: STUDENT.firstYear + Math.floor((period - 1) / 2) });
  const grade = (d, period, index) => ({
    ...d,
    period,
    ...term(period),
    turma: TURMAS[(index + period) % TURMAS.length],
    grade: pick(6, 9.8, 0.1),
    freq: pick(85, 100, 0.1),
  });
  const required = m.disciplinas
    .filter((d) => !d.isOpcional && !/EST[ÁA]GIO|ATIVIDADES COMPLEMENTARES/i.test(d.modeloDisciplina))
    .filter((d) => d.periodoSugerido <= STUDENT.completedPeriods)
    .map((d, index) => grade(d, d.periodoSugerido, index));
  const elective = m.disciplinas.find((d) => d.codigo === STUDENT.elective);
  if (!elective?.conjuntoOptativo) throw new Error(`${STUDENT.elective} não é uma optativa da matriz`);
  return { required, optional: [grade(elective, STUDENT.completedPeriods, 0)] };
}

function historicoPages(m, s) {
  const [cover, required, optional, , electives, , summary] = fixtures.historico;
  const approved = new Set([...s.required, ...s.optional].map((d) => d.codigo));
  const sum = (list, key) => list.reduce((total, d) => total + (d[key] || 0), 0);
  const requiredHours = sum(s.required, "chTotal");
  const optionalHours = sum(s.optional, "chTotal");
  const extensionHours = sum([...s.required, ...s.optional], "chExt");
  const missing = m.disciplinas.filter((d) => !d.isOpcional && !approved.has(d.codigo)).sort((a, b) => a.periodoSugerido - b.periodoSugerido);
  const sets = resumoFixture.conjuntos.map((c) => {
    const done = sum(s.optional.filter((d) => d.conjuntoOptativo === c.id), "chTotal");
    return { ...c, done, missing: c.chFaltante === null ? null : Math.max(0, c.chObrigatoria - done) };
  });
  const total = (key) => m.resumo[key];
  const pageCount = 5;

  const coverPage = {
    h: PAGE.height,
    items: cover.items.map((item) => {
      if (item.str === "1/2023") return { ...item, str: `1/${STUDENT.firstYear}` };
      if (item.str === "5" && item.x > 400) return { ...item, str: String(STUDENT.period) };
      if (item.str === "0,0000") return { ...item, str: item.x < 285 ? "7,8214" : "0,6532" };
      return item;
    }),
  };

  const requiredPage = page(1, pageCount, [
    ...copy(required, 30, 95),
    ...s.required.flatMap((d, index) => courseRow(d, ROW.first + index * ROW.gap, COLUMNS.required)),
    ...copy(required, 670, 690, ROW.first + s.required.length * ROW.gap + 8 - 675),
  ]);

  const setsTop = 196;
  const optionalPage = page(2, pageCount, [
    ...copy(optional, 30, 95),
    ...s.optional.flatMap((d, index) => courseRow(d, ROW.first + index * ROW.gap, COLUMNS.optional)),
    ...copy(optional, 275, 330, setsTop - 310),
    ...sets.flatMap((c, index) => setRow(c, setsTop + 25.4 + index * 9.4)),
    ...copy(optional, 375, 600, setsTop - 310),
    ...copy(optional, 605, 612, setsTop - 310),
    ...s.optional.flatMap((d, index) => setDetailRow(d, sets, setsTop + 316.8 + index * 9.4)),
    ...copy(optional, 664, 670, setsTop - 310 - (5 - s.optional.length) * 9.4),
  ]);

  const missingTop = 260;
  const enadeTop = missingTop + 30 + missing.length * LIST.gap;
  const electivesPage = page(3, pageCount, [
    ...copy(electives, 30, 90),
    text(33, 98, "*** Nenhuma ***", LIST.size),
    ...copy(fixtures.historico[4], 125, 225, 0),
    ...copy(fixtures.historico[4], 240, 262, missingTop - 260),
    ...missing.flatMap((d, index) => missingRow(d, missingTop + 9.4 + index * LIST.gap)),
    ...copy(fixtures.historico[4], 505, 560, enadeTop - 510).map((item) => (item.str === "2023" ? { ...item, str: String(STUDENT.firstYear) } : item)),
    ...copy(fixtures.historico[5], 490, 540, enadeTop + 80 - 494),
  ]);

  const general = [
    ["Obrigatórias", total("chObrigatoriaTotal"), requiredHours, requiredHours, total("chObrigatoriaTotal") - requiredHours, requiredHours],
    ["Optativas", total("chOptativasTotal"), optionalHours, 0, total("chOptativasTotal"), optionalHours],
    ["Eletivas", total("chEletivaTotal"), 0, 0, total("chEletivaTotal"), 0],
  ];
  const overall = [1, 2, 3, 4, 5].map((column) => general.reduce((acc, row) => acc + row[column], 0));
  const requiredExtension = sum(m.disciplinas.filter((d) => !d.isOpcional), "chExt");
  const requiredExtensionDone = sum(s.required, "chExt");
  const extension = [
    ["CHEXT Disciplinas obrigatórias", requiredExtension, requiredExtensionDone],
    ["CHEXT Disciplinas Optativas", 300, 0, "OK"],
    ["CHEXT componentes curriculares extensionistas obrigatórios", 0, 0, "OK"],
    ["CHEXT componentes curriculares extensionistas optativos", 330, 0, "OK"],
    ["CHEXT Disciplinas Eletivas", 0, 0, "Ok"],
    ["CHEXT geral do curso", total("chExtensaoTotal"), extensionHours],
  ];
  const summaryPage = page(4, pageCount, [
    ...copy(summary, 30, 92),
    ...general.flatMap(([label, ...values], index) => generalRow(`CHT Disciplinas ${label}`, values, 98.1 + index * 9.4)),
    ...generalRow("CHT Geral do curso", overall, 126.2, "(Total de Créditos: 0)"),
    ...copy(summary, 145, 170),
    ...extension.flatMap(([label, all, done, status], index) => extensionRow(label, all, done, status, 175.8 + index * 9.35)),
    ...copy(summary, 240, 420),
  ]);

  return [coverPage, requiredPage, optionalPage, electivesPage, summaryPage];
}

function page(index, count, items) {
  const [header, footer] = [fixtures.historico[1].items.filter((i) => i.yTop < 25), fixtures.historico[1].items.filter((i) => i.yTop > 820)];
  return {
    h: PAGE.height,
    items: [...header, ...items, ...footer.map((i) => (/^\d+\/\d+$/.test(i.str) ? { ...i, str: `${index + 1}/${count}` } : i))],
  };
}

function copy(source, from, to, dy = 0) {
  return source.items.filter((i) => i.yTop >= from && i.yTop <= to).map((i) => ({ ...i, yTop: i.yTop + dy }));
}

function text(x, yTop, str, h = ROW.size) {
  return { str, x, yTop, h, w: null };
}

function courseRow(d, y, c) {
  const name = wrap(d.nome);
  return [
    text(c.status, y + ROW.above, "Aprovado Por Nota/Frequência"),
    ...(name.length === 1 ? [] : [text(c.name, y + ROW.above, name[0]), text(c.name, y + ROW.below, name[1])]),
    text(c.period, y, String(d.period)),
    text(c.code, y, d.codigo),
    ...(name.length === 1 ? [text(c.name, y, name[0])] : []),
    text(c.turma, y, d.turma),
    text(c.type, y, "R"),
    text(c.chs, y, String(d.chSemanal)),
    text(c.cht, y, String(d.chTotal)),
    text(c.chext, y, String(d.chExt || 0)),
    text(c.grade, y, decimal(d.grade)),
    text(c.freq, y, decimal(d.freq)),
    text(c.term, y, String(d.term)),
    text(c.year, y, String(d.year)),
  ];
}

function setRow(set, y) {
  const c = COLUMNS.set;
  return [
    text(c.id, y, set.id, LIST.size),
    text(c.name, y, `${set.chFaltante === null ? "(*) " : ""}${set.nome}`, LIST.size),
    text(c.start, y, String(set.periodoInicial), LIST.size),
    text(c.end, y, String(set.periodoFinal), LIST.size),
    text(c.chs, y, String(set.chs), LIST.size),
    text(c.required, y, String(set.chObrigatoria), LIST.size),
    text(c.done, y, String(set.done), LIST.size),
    text(c.missing, y, set.missing === null ? "Faltantes" : String(set.missing), LIST.size),
    text(c.validated, y, "0", LIST.size),
  ];
}

function setDetailRow(d, sets, y) {
  const c = COLUMNS.setDetail;
  const set = sets.find((s) => s.id === d.conjuntoOptativo);
  return [
    text(c.id, y, set.id, LIST.size),
    text(c.name, y, set.nome, LIST.size),
    text(c.period, y, String(d.period), LIST.size),
    text(c.code, y, d.codigo, LIST.size),
    text(c.title, y, d.nome, LIST.size),
    text(c.chs, y, String(d.chSemanal), LIST.size),
    text(c.cht, y, String(d.chTotal), LIST.size),
    text(c.chext, y, String(d.chExt || 0), LIST.size),
  ];
}

function missingRow(d, y) {
  const c = COLUMNS.missing;
  return [text(c.period, y, String(d.periodoSugerido), LIST.size), text(c.code, y, d.codigo, LIST.size), text(c.name, y, d.nome, LIST.size)];
}

function generalRow(label, [all, taken, approved, missing, approvedByStudent], y, note) {
  const c = COLUMNS.general;
  return [
    text(c.label, y, label, LIST.size),
    text(c.total, y, `${thousands(all)}${note ? ` ${note}` : ""}`, LIST.size),
    text(c.taken, y, thousands(taken), LIST.size),
    text(c.approved, y, thousands(approved), LIST.size),
    text(c.missing, y, thousands(missing), LIST.size),
    text(c.approvedByStudent, y, thousands(approvedByStudent), LIST.size),
  ];
}

function extensionRow(label, all, done, status, y) {
  const c = COLUMNS.extension;
  const missing = Math.max(0, all - done);
  return [
    text(c.label, y, label, LIST.size),
    text(c.total, y, String(all), LIST.size),
    text(c.done, y, String(done), LIST.size),
    text(c.missing, y, String(missing), LIST.size),
    text(c.status, y, status ?? (missing === 0 ? "OK" : "Falta cumprir"), LIST.size),
  ];
}

function wrap(name) {
  if (name.length <= ROW.wrapChars) return [name];
  const words = name.split(" ");
  const first = [];
  while (words.length > 1 && [...first, words[0]].join(" ").length <= ROW.wrapChars) first.push(words.shift());
  return [first.join(" "), words.join(" ")];
}

function decimal(value) {
  return value.toFixed(1).replace(".", ",");
}

function thousands(value) {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

function mulberry32(seed) {
  let state = seed;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Desenha cada palavra na posição da página (linha de base em `yTop`), na largura original quando ela é conhecida. */
async function renderPdf(browser, content) {
  const page = await browser.newPage();
  try {
    await page.setContent(`<!DOCTYPE html><html><head><style>
      @page { size: ${PAGE.width}pt ${PAGE.height}pt; margin: 0; }
      body { margin: 0; }
      .page { position: relative; width: ${PAGE.width}pt; height: ${PAGE.height}pt; overflow: hidden; break-after: page; }
      .page span { position: absolute; white-space: pre; font-family: "${FONT}"; line-height: 1; font-variant-ligatures: none; font-kerning: none; transform-origin: 0 0; color: #000; }
    </style></head><body></body></html>`);
    await page.evaluate(
      ({ pages, pxPerPt }) => {
        for (const content of pages) {
          const sheet = document.createElement("div");
          sheet.className = "page";
          for (const item of content.items) {
            const span = document.createElement("span");
            span.textContent = item.str;
            span.style.left = `${item.x}pt`;
            span.style.fontSize = `${item.h}pt`;
            span.dataset.top = String(item.yTop);
            if (item.w) span.dataset.width = String(item.w);
            sheet.append(span);
          }
          document.body.append(sheet);
        }
        for (const span of document.querySelectorAll(".page span")) {
          const probe = document.createElement("i");
          probe.style.cssText = "display:inline-block;width:0;height:0;vertical-align:baseline";
          span.append(probe);
          const baseline = probe.getBoundingClientRect().top - span.getBoundingClientRect().top;
          probe.remove();
          span.style.top = `${Number(span.dataset.top) * pxPerPt - baseline}px`;
          if (span.dataset.width) {
            const natural = span.getBoundingClientRect().width;
            if (natural > 0) span.style.transform = `scaleX(${(Number(span.dataset.width) * pxPerPt) / natural})`;
          }
        }
      },
      { pages: content, pxPerPt: PX_PER_PT }
    );
    return await page.pdf({ preferCSSPageSize: true, printBackground: false });
  } finally {
    await page.close();
  }
}

async function readPdf(name) {
  const document = await getDocument({ data: new Uint8Array(readFileSync(join(out, `${name}.pdf`))), useSystemFonts: true }).promise;
  return extrairPaginasDoDocumento(document);
}

async function check(s) {
  const read = { matriz: await readPdf("matriz"), historico: await readPdf("historico"), turmas: await readPdf("turmas") };
  const problems = [];
  for (const [name, type] of [["matriz", "matriz"], ["historico", "historico"], ["turmas", "gnh"]]) {
    if (parser.identificarPdf(read[name]) !== type) problems.push(`${name}.pdf não foi reconhecido como ${type}`);
  }
  if (!isDeepStrictEqual(parser.parseMatriz(read.matriz), matrizLida)) problems.push("a matriz lida do PDF difere da fixture");
  if (!isDeepStrictEqual(parser.parseTurmasAbertas(read.turmas), parser.parseTurmasAbertas(fixtures.turmas))) problems.push("as turmas lidas do PDF diferem da fixture");

  const historico = parser.parseHistorico(read.historico);
  const expected = [...s.required, ...s.optional].map((d) => d.codigo).sort();
  if (!isDeepStrictEqual([...historico.cursadasAprovadas].sort(), expected)) problems.push(`aprovadas lidas: ${historico.cursadasAprovadas.join(", ")}`);
  if (historico.aluno.periodoAtual !== STUDENT.period) problems.push(`período lido: ${historico.aluno.periodoAtual}`);
  const lida = parser.estruturarConjuntos(parser.parseMatriz(read.matriz), historico.resumoOptativas);
  if (!lida.ok) problems.push(`conjuntos: ${lida.problemas.join("; ")}`);
  else {
    const divergencias = conferirComHistorico(lida.matriz, new Set(historico.cursadasAprovadas), historico.resumoGeral, historico.resumoOptativas);
    divergencias.forEach((d) => problems.push(`divergência em ${d.requisito}: app ${d.app}, histórico ${d.historico}`));
  }
  if (!historico.resumoGeral?.obrigatorias || !historico.resumoGeral?.extensao || !historico.resumoEletiva) problems.push("resumos do histórico não foram lidos");
  if (problems.length > 0) throw new Error(`Os PDFs gerados não passam na leitura do app:\n- ${problems.join("\n- ")}`);
}
