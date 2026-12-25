#!/usr/bin/env node
/*
 * Test di invarianti per engine.js (Tombola italiana).
 * Zero dipendenze: `node scripts/test-engine.mjs [numSerie]` (default 10000).
 * NON fa parte degli asset precache del Service Worker (cartella scripts/ esclusa).
 * Usa un validatore INDIPENDENTE da engine.validateCardSet per non fidarsi del codice sotto test.
 */
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const src = fs.readFileSync(path.join(here, "..", "engine.js"), "utf8");
const sandbox = { window: {}, Math, Number, Set, Array, Object, Error };
sandbox.globalThis = sandbox.window;
vm.createContext(sandbox);
vm.runInContext(src, sandbox, { filename: "engine.js" });
const Engine = sandbox.window.TombolaEngine;

const SERIES = Number(process.argv[2]) || 10000;
let failures = 0;
let checks = 0;

function fail(msg) {
  failures++;
  if (failures <= 25) console.error("  FAIL:", msg);
}

function check(cond, msg) {
  checks++;
  if (!cond) fail(msg);
}

const decade = (c) => (c === 0 ? [1, 9] : c === 8 ? [80, 90] : [c * 10, c * 10 + 9]);

/** Validatore indipendente. maxPerCol=2 => nessuna colonna vuota (0) né piena (3). */
function validateIndependent(cards, { maxPerCol = 2 } = {}) {
  const errs = [];
  const seen = new Set();
  if (!Array.isArray(cards) || cards.length < 1 || cards.length > 6) {
    errs.push(`conteggio cartelle non valido: ${cards?.length}`);
    return errs;
  }
  cards.forEach((card, ci) => {
    if (card.length !== 3) errs.push(`card${ci}: rows=${card.length}`);
    let total = 0;
    for (let r = 0; r < 3; r++) {
      if (card[r].length !== 9) errs.push(`card${ci} r${r}: cols=${card[r].length}`);
      let rc = 0;
      for (let c = 0; c < 9; c++) {
        const v = card[r][c];
        if (v === null) continue;
        const [lo, hi] = decade(c);
        if (!Number.isInteger(v) || v < lo || v > hi) {
          errs.push(`card${ci} (${r},${c}): ${v} fuori decina [${lo},${hi}]`);
        }
        if (seen.has(v)) errs.push(`duplicato ${v}`);
        seen.add(v);
        rc++;
        total++;
      }
      if (rc !== 5) errs.push(`card${ci} r${r}: ${rc} numeri (attesi 5)`);
    }
    if (total !== 15) errs.push(`card${ci}: ${total} numeri (attesi 15)`);
    for (let c = 0; c < 9; c++) {
      let prev = 0;
      let n = 0;
      for (let r = 0; r < 3; r++) {
        const v = card[r][c];
        if (v === null) continue;
        n++;
        if (v <= prev) errs.push(`card${ci} col${c}: ordine non crescente`);
        prev = v;
      }
      if (n < 1) errs.push(`card${ci} col${c}: vuota (0)`);
      if (n > maxPerCol) errs.push(`card${ci} col${c}: ${n} numeri (max ${maxPerCol})`);
    }
  });
  return errs;
}

function flat(cards) {
  return cards.flatMap((card) => card.flatMap((row) => row.filter((v) => v !== null)));
}

function cloneCards(cards) {
  return cards.map((card) => card.map((row) => row.slice()));
}

// ---------------------------------------------------------------- 1. serie complete
console.log(`1) ${SERIES} serie complete da 6 cartelle`);
const t0 = Date.now();
const colHist = { 0: 0, 1: 0, 2: 0, 3: 0 };
for (let i = 0; i < SERIES; i++) {
  const series = Engine.generateSeries(6);
  check(series.length === 6, `serie ${i}: ${series.length} cartelle`);
  const errs = validateIndependent(series, { maxPerCol: 2 });
  if (errs.length) fail(`serie ${i}: ${errs.slice(0, 3).join("; ")}`);
  const nums = flat(series);
  check(nums.length === 90, `serie ${i}: ${nums.length} numeri`);
  const numSet = new Set(nums);
  check(numSet.size === 90, `serie ${i}: numeri non unici`);
  for (let n = 1; n <= 90; n++) {
    if (!numSet.has(n)) {
      fail(`serie ${i}: manca ${n}`);
      break;
    }
  }
  const v = Engine.validateCardSet(series);
  check(v.valid, `serie ${i}: engine.validateCardSet: ${v.errors[0]}`);
  for (const card of series) {
    for (let c = 0; c < 9; c++) {
      let n = 0;
      for (let r = 0; r < 3; r++) if (card[r][c] !== null) n++;
      colHist[n]++;
    }
  }
}
check(colHist[0] === 0 && colHist[3] === 0, `colonne vuote/piene rilevate: ${JSON.stringify(colHist)}`);
console.log(`   ok in ${Date.now() - t0} ms; istogramma numeri/colonna (0/1/2/3):`, JSON.stringify(colHist));

// ---------------------------------------------------------------- 2. prefissi 1..5 cartelle
console.log("2) generateSeries(1..5) e input anomali");
for (let count = 1; count <= 5; count++) {
  for (let i = 0; i < 2000; i++) {
    const s = Engine.generateSeries(count);
    check(s.length === count, `count ${count}: ${s.length} cartelle`);
    const errs = validateIndependent(s, { maxPerCol: 2 });
    if (errs.length) fail(`count ${count}: ${errs[0]}`);
  }
}
for (const bad of [0, -3, 7, 99, NaN, undefined, null, "abc", 2.7]) {
  const s = Engine.generateSeries(bad);
  check(Number.isInteger(s.length) && s.length >= 1 && s.length <= 6, `input ${String(bad)} -> ${s.length} cartelle`);
  check(validateIndependent(s, { maxPerCol: 2 }).length === 0, `input ${String(bad)} produce cartelle invalide`);
}
check(Engine.generateSeries(2.7).length === 2, "input 2.7 deve troncare a 2 cartelle");

// ---------------------------------------------------------------- 3. casi negativi validateCardSet
console.log("3) casi negativi validateCardSet");
check(Engine.validateCardSet([]).valid === false, "array vuoto deve essere invalido");
check(Engine.validateCardSet(Array(7).fill(Engine.generateSeries(1)[0])).valid === false, "7 cartelle devono essere invalide");
{
  const base = Engine.generateSeries(2);
  // Duplicato tra cartelle
  const dup = cloneCards(base);
  const firstVal = dup[0].flat().find((x) => x !== null);
  const colF = Engine.colOf(firstVal);
  for (let r = 0; r < 3; r++) {
    if (dup[1][r][colF] !== null) {
      dup[1][r][colF] = firstVal;
      break;
    }
  }
  check(Engine.validateCardSet(dup).valid === false, "duplicato tra cartelle deve fallire");

  // Colonna piena (3 numeri) e colonna vuota (0 numeri)
  const fullCol = cloneCards([base[0]]);
  // Trova una colonna con 2 numeri e una con 1 numero su righe compatibili
  const col2 = [0, 1, 2, 3, 4, 5, 6, 7, 8].find(
    (c) => [0, 1, 2].filter((r) => fullCol[0][r][c] !== null).length === 2
  );
  const emptyRowInCol2 = [0, 1, 2].find((r) => fullCol[0][r][col2] === null);
  const col1SameRow = [0, 1, 2, 3, 4, 5, 6, 7, 8].find(
    (c) =>
      c !== col2 &&
      fullCol[0][emptyRowInCol2][c] !== null &&
      [0, 1, 2].filter((r) => fullCol[0][r][c] !== null).length === 1
  );
  if (col2 !== undefined && col1SameRow !== undefined) {
    const [lo, hi] = decade(col2);
    const existing = new Set([0, 1, 2].map((r) => fullCol[0][r][col2]).filter((v) => v !== null));
    let extra = lo;
    while (existing.has(extra) && extra <= hi) extra++;
    fullCol[0][emptyRowInCol2][col1SameRow] = null;
    fullCol[0][emptyRowInCol2][col2] = extra;
    // Ordina la colonna da 3 in modo che l'unico difetto sia 3-in-colonna + 0-in-colonna
    const vals = [0, 1, 2].map((r) => fullCol[0][r][col2]).sort((a, b) => a - b);
    for (let r = 0; r < 3; r++) fullCol[0][r][col2] = vals[r];
    check(Engine.validateCardSet(fullCol).valid === false, "colonna da 3 / colonna vuota deve fallire");
  }

  // Ordine verticale invertito
  const badOrder = cloneCards([base[0]]);
  const c2 = [0, 1, 2, 3, 4, 5, 6, 7, 8].find(
    (c) => [0, 1, 2].filter((r) => badOrder[0][r][c] !== null).length === 2
  );
  const occ = [0, 1, 2].filter((r) => badOrder[0][r][c2] !== null);
  [badOrder[0][occ[0]][c2], badOrder[0][occ[1]][c2]] = [badOrder[0][occ[1]][c2], badOrder[0][occ[0]][c2]];
  check(Engine.validateCardSet(badOrder).valid === false, "ordine verticale invertito deve fallire");

  // Numero fuori decina
  const badDecade = cloneCards([base[0]]);
  const r0c = [0, 1, 2, 3, 4, 5, 6, 7, 8].find((c) => badDecade[0][0][c] !== null);
  badDecade[0][0][r0c] = r0c === 0 ? 15 : 1;
  check(Engine.validateCardSet(badDecade).valid === false, "numero fuori decina deve fallire");
}

// ---------------------------------------------------------------- 4. premi
console.log("4) rilevamento premi (getCardStats) vs implementazione di riferimento");
function refPrize(card, marked) {
  let total = 0;
  let best = 0;
  for (const row of card) {
    let m = 0;
    for (const v of row) if (v !== null && marked.has(v)) m++;
    total += m;
    best = Math.max(best, m);
  }
  if (total === 15) return "tombola";
  return { 5: "cinquina", 4: "quaterna", 3: "terno", 2: "ambo" }[best] || null;
}

const card0 = Engine.generateSeries(1)[0];
check(Engine.getCardStats(card0, new Set()).prize === null, "cartella vuota: nessun premio");
const rows0 = card0.map((r) => r.filter((v) => v !== null));
for (let k = 1; k <= 5; k++) {
  const exp = { 1: null, 2: "ambo", 3: "terno", 4: "quaterna", 5: "cinquina" }[k];
  for (let r = 0; r < 3; r++) {
    const st = Engine.getCardStats(card0, new Set(rows0[r].slice(0, k)));
    check(st.prize === exp, `riga ${r} con ${k} segnati: atteso ${exp}, ottenuto ${st.prize}`);
    check(st.rowMarked[r] === k && st.totalMarked === k, `rowMarked/total errati con ${k}`);
  }
}
check(Engine.getCardStats(card0, new Set(rows0.flat())).prize === "tombola", "15 segnati => tombola");
const allBut1 = new Set(rows0.flat().slice(1));
check(Engine.getCardStats(card0, allBut1).prize === "cinquina", "14 segnati => cinquina (non tombola)");
check(
  Engine.getCardStats(card0, new Set([rows0[0][0], rows0[1][0], rows0[2][0]])).prize === null,
  "1+1+1 su righe diverse => nessun premio"
);
check(Engine.getCardStats(card0, new Set([91, 0, -1, 1000])).prize === null, "numeri esterni ignorati");
check(
  Engine.getCardStats(
    card0,
    new Set([...rows0[0].slice(0, 2), ...rows0[1].slice(0, 2), ...rows0[2].slice(0, 2)])
  ).prize === "ambo",
  "2+2+2 su righe diverse => ambo (non terno)"
);
check(
  Engine.getCardStats(
    card0,
    new Set([...rows0[0].slice(0, 3), ...rows0[1].slice(0, 4)])
  ).prize === "quaterna",
  "3 su R1 + 4 su R2 => quaterna"
);

for (let i = 0; i < 20000; i++) {
  const card = Engine.generateSeries(1)[0];
  const marked = new Set();
  const p = Math.random();
  for (let n = 1; n <= 90; n++) if (Math.random() < p) marked.add(n);
  const st = Engine.getCardStats(card, marked);
  const exp = refPrize(card, marked);
  if (st.prize !== exp) {
    fail(`premio atteso ${exp}, engine ${st.prize}`);
    break;
  }
  checks++;
}
check(
  Engine.GOAL_THRESHOLD.ambo === 2 &&
    Engine.GOAL_THRESHOLD.terno === 3 &&
    Engine.GOAL_THRESHOLD.quaterna === 4 &&
    Engine.GOAL_THRESHOLD.cinquina === 5 &&
    Engine.GOAL_THRESHOLD.tombola === 15,
  "GOAL_THRESHOLD"
);

// ---------------------------------------------------------------- 5. colRange/colOf e SMORFIA
console.log("5) colOf / colRange / SMORFIA");
for (let n = 1; n <= 90; n++) {
  const c = Engine.colOf(n);
  const [lo, hi] = Engine.colRange(c);
  const [dlo, dhi] = decade(c);
  check(c >= 0 && c <= 8 && lo === dlo && hi === dhi && n >= lo && n <= hi, `colOf(${n})=${c}`);
  check(typeof Engine.SMORFIA[n] === "string" && Engine.SMORFIA[n].length > 0, `SMORFIA[${n}] mancante`);
}
check(
  Engine.colOf(1) === 0 &&
    Engine.colOf(9) === 0 &&
    Engine.colOf(10) === 1 &&
    Engine.colOf(79) === 7 &&
    Engine.colOf(80) === 8 &&
    Engine.colOf(90) === 8,
  "bordi decine"
);

// ---------------------------------------------------------------- 6. partite simulate (applyExtractedNumber)
console.log("6) partite simulate: le cartelle restano regolari (1..2/col), i fagioli non si spostano");
const GOALS = ["auto", "honest", "ambo", "terno", "quaterna", "cinquina", "tombola"];
const GAMES = Math.max(300, Math.floor(SERIES / 25));
let inserted = 0;
let attempts = 0;
for (let g = 0; g < GAMES; g++) {
  const cardCount = 1 + Math.floor(Math.random() * 6);
  const state = {
    cards: Engine.generateSeries(cardCount),
    marked: [],
    called: [],
    goal: GOALS[g % GOALS.length],
    targetCard: Math.floor(Math.random() * cardCount),
    targetRow: ["auto", "0", "1", "2"][Math.floor(Math.random() * 4)],
    luck: [100, 70, 45][Math.floor(Math.random() * 3)],
    autoMark: true,
    paused: false,
  };
  const order = Array.from({ length: 90 }, (_, i) => i + 1).sort(() => Math.random() - 0.5);
  const upTo = 10 + Math.floor(Math.random() * 60);
  for (const n of order.slice(0, upTo)) {
    const before = state.cards;
    const markedBefore = new Set(state.marked);
    const res = Engine.applyExtractedNumber(state, n, { force: Math.random() < 0.2 });
    check(res.ok, `partita ${g}: ok=false per ${n}`);
    attempts++;
    if (res.modified) inserted++;
    state.cards = res.cards;
    state.marked = res.marked;
    state.called = res.called;
    const errs = validateIndependent(state.cards, { maxPerCol: 2 });
    if (errs.length) {
      fail(`partita ${g} dopo ${n}: ${errs[0]}`);
      break;
    }
    for (const m of markedBefore) {
      const a = Engine.findNumber(before, m);
      const b = Engine.findNumber(state.cards, m);
      if (!b || !a || a.cardIndex !== b.cardIndex || a.row !== b.row || a.col !== b.col) {
        fail(`partita ${g}: fagiolo ${m} spostato/scomparso dopo ${n}`);
        break;
      }
    }
  }
}
console.log(`   ${GAMES} partite, ${attempts} estrazioni, ${inserted} inserimenti attivi`);

// ---------------------------------------------------------------- 7. manualEditCell
console.log("7) manualEditCell");
for (let i = 0; i < 2000; i++) {
  const cards = Engine.generateSeries(3);
  const ci = Math.floor(Math.random() * 3);
  const r = Math.floor(Math.random() * 3);
  const c = Math.floor(Math.random() * 9);
  const [lo, hi] = decade(c);
  const val = lo + Math.floor(Math.random() * (hi - lo + 1));
  const res = Engine.manualEditCell(cards, ci, r, c, val);
  if (res.ok) {
    const errs = validateIndependent(res.cards, { maxPerCol: 2 });
    if (errs.length) {
      fail(`manualEdit ok ma cartelle invalide: ${errs[0]}`);
      break;
    }
  }
  check(Engine.manualEditCell(cards, ci, r, c, hi + 100).ok === false, "manualEdit: fuori decina deve fallire");
  check(validateIndependent(cards, { maxPerCol: 2 }).length === 0, "manualEdit non deve mutare l'input");
}

console.log(`\n${failures === 0 ? "PASS" : "FAIL"} — ${checks} asserzioni, ${failures} errori`);
process.exit(failures === 0 ? 0 : 1);
