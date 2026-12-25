/* Motore matematico cartelle della Tombola Italiana (3x9, 15 numeri, zero duplicati). */
(function (root) {
  "use strict";

  const GOAL_THRESHOLD = {
    ambo: 2,
    terno: 3,
    quaterna: 4,
    cinquina: 5,
    tombola: 15,
  };

  // Nella serie classica di 6 cartelle ogni cartella ha 6 colonne da 2 numeri e 3 da 1.
  const MAX_PER_COL_SERIES = 2;

  function colOf(n) {
    return n === 90 ? 8 : Math.floor(n / 10);
  }

  function colRange(c) {
    if (c === 0) return [1, 9];
    if (c === 8) return [80, 90];
    return [c * 10, c * 10 + 9];
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function cloneCards(cards) {
    return cards.map((card) => card.map((row) => row.slice()));
  }

  function getAllNumbers(cards) {
    const set = new Set();
    for (const card of cards) {
      for (const row of card) {
        for (const v of row) {
          if (v !== null) set.add(v);
        }
      }
    }
    return set;
  }

  function findNumber(cards, num) {
    for (let ci = 0; ci < cards.length; ci++) {
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 9; c++) {
          if (cards[ci][r][c] === num) {
            return { cardIndex: ci, row: r, col: c };
          }
        }
      }
    }
    return null;
  }

  function colCount(card, c) {
    let n = 0;
    for (let r = 0; r < 3; r++) {
      if (card[r][c] !== null) n++;
    }
    return n;
  }

  function rowCount(card, r) {
    let n = 0;
    for (let c = 0; c < 9; c++) {
      if (card[r][c] !== null) n++;
    }
    return n;
  }

  function isColumnOrdered(card, c) {
    let prev = -1;
    for (let r = 0; r < 3; r++) {
      const v = card[r][c];
      if (v !== null) {
        if (v <= prev) return false;
        prev = v;
      }
    }
    return true;
  }

  /**
   * Genera una serie classica di 6 cartelle valide (90 numeri distribuiti senza ripetizioni)
   * e restituisce le prime `count` cartelle richieste.
   */
  function generateSeries(count) {
    const parsed = Math.floor(Number(count));
    const safeCount = Number.isFinite(parsed)
      ? Math.max(1, Math.min(6, parsed))
      : 1;

    // Retry finché non esce uno schema perfettamente bilanciato (converge quasi sempre al 1° tentativo).
    for (let attempt = 0; attempt < 250; attempt++) {
      const pools = Array.from({ length: 9 }, (_, c) => {
        const [min, max] = colRange(c);
        const nums = [];
        for (let n = min; n <= max; n++) nums.push(n);
        return shuffle(nums);
      });

      // counts[card][col] = quanti numeri di quella decina vanno in quella cartella (1..2:
      // serie classica, nessuna colonna vuota né piena su una singola cartella)
      const counts = Array.from({ length: 6 }, () => Array(9).fill(1));
      const cardTotals = Array(6).fill(9);
      const colRem = pools.map((p) => p.length - 6); // 3,4,4,4,4,4,4,4,5

      let ok = true;
      for (let c = 0; c < 9; c++) {
        let r = colRem[c];
        let guard = 0;
        while (r > 0 && guard < 100) {
          guard++;
          const candidates = shuffle([0, 1, 2, 3, 4, 5]).filter(
            (ci) => counts[ci][c] < MAX_PER_COL_SERIES && cardTotals[ci] < 15
          );
          if (!candidates.length) {
            ok = false;
            break;
          }
          // Preferisci le cartelle con meno numeri finora per convergere subito a 15
          candidates.sort((a, b) => cardTotals[a] - cardTotals[b]);
          const pick = candidates[0];
          counts[pick][c]++;
          cardTotals[pick]++;
          r--;
        }
        if (!ok || r > 0) {
          ok = false;
          break;
        }
      }
      if (!ok || cardTotals.some((t) => t !== 15)) continue;

      const cards = [];
      for (let ci = 0; ci < 6; ci++) {
        const card = buildCardFromCounts(counts[ci], pools);
        if (!card) {
          ok = false;
          break;
        }
        cards.push(card);
      }

      if (ok) {
        const selected = shuffle(cards).slice(0, safeCount);
        if (validateCardSet(selected).valid) {
          return selected;
        }
      }
    }

    // Fallback deterministico singolo-cartella (non dovrebbe mai servire)
    const fallback = [];
    const used = new Set();
    for (let i = 0; i < safeCount; i++) {
      fallback.push(generateSingleCard(used));
    }
    return fallback;
  }

  function buildCardFromCounts(colCounts, pools) {
    // Assegna ogni colonna alle 3 righe in modo che ogni riga abbia esattamente 5 numeri.
    const card = [Array(9).fill(null), Array(9).fill(null), Array(9).fill(null)];
    const rowNeeds = [5, 5, 5];

    // Prima le colonne da 3 (occupano tutte le 3 righe)
    const order = shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8]).sort(
      (a, b) => colCounts[b] - colCounts[a]
    );

    for (const c of order) {
      const k = colCounts[c];
      const availRows = shuffle([0, 1, 2]).filter((r) => rowNeeds[r] > 0);
      if (availRows.length < k) return null;
      availRows.sort((a, b) => rowNeeds[b] - rowNeeds[a]);
      const chosenRows = availRows.slice(0, k).sort((a, b) => a - b);
      const nums = [];
      for (let i = 0; i < k; i++) nums.push(pools[c].pop());
      nums.sort((a, b) => a - b);
      for (let i = 0; i < k; i++) {
        card[chosenRows[i]][c] = nums[i];
        rowNeeds[chosenRows[i]]--;
      }
    }

    if (rowNeeds.some((n) => n !== 0)) return null;
    return card;
  }

  function generateSingleCard(excludeSet) {
    for (let attempt = 0; attempt < 200; attempt++) {
      const pools = Array.from({ length: 9 }, (_, c) => {
        const [min, max] = colRange(c);
        const arr = [];
        for (let n = min; n <= max; n++) {
          if (!excludeSet.has(n)) arr.push(n);
        }
        return shuffle(arr);
      });
      if (pools.some((p) => p.length === 0)) continue;
      const expandableCols = pools
        .map((p, idx) => (p.length >= 2 ? idx : -1))
        .filter((idx) => idx >= 0);
      if (expandableCols.length < 6) continue;
      const counts = Array(9).fill(1);
      for (const c of shuffle(expandableCols).slice(0, 6)) {
        counts[c]++;
      }
      const card = buildCardFromCounts(counts, pools);
      if (card) {
        for (const row of card) {
          for (const v of row) if (v !== null) excludeSet.add(v);
        }
        return card;
      }
    }
    throw new Error("Impossibile generare una cartella valida");
  }

  /**
   * Valida tutte le regole classiche italiane sull'intero set di cartelle.
   */
  function validateCardSet(cards) {
    const errors = [];
    const seen = new Set();

    if (!Array.isArray(cards) || cards.length < 1 || cards.length > 6) {
      return { valid: false, errors: ["Il set deve contenere da 1 a 6 cartelle."] };
    }

    cards.forEach((card, ci) => {
      if (!Array.isArray(card) || card.length !== 3) {
        errors.push(`Cartella ${ci + 1}: righe non valide`);
        return;
      }
      let total = 0;
      for (let r = 0; r < 3; r++) {
        if (!Array.isArray(card[r]) || card[r].length !== 9) {
          errors.push(`Cartella ${ci + 1} riga ${r + 1}: colonne non valide`);
          continue;
        }
        let rc = 0;
        for (let c = 0; c < 9; c++) {
          const v = card[r][c];
          if (v === null) continue;
          const [min, max] = colRange(c);
          if (!Number.isInteger(v) || v < min || v > max) {
            errors.push(`Cartella ${ci + 1}: ${v} fuori decina col ${c + 1}`);
          }
          if (seen.has(v)) {
            errors.push(`Numero duplicato: ${v}`);
          }
          seen.add(v);
          rc++;
          total++;
        }
        if (rc !== 5) {
          errors.push(`Cartella ${ci + 1} riga ${r + 1}: ${rc} numeri (servono 5)`);
        }
      }
      if (total !== 15) {
        errors.push(`Cartella ${ci + 1}: ${total} numeri (servono 15)`);
      }
      for (let c = 0; c < 9; c++) {
        const cc = colCount(card, c);
        if (cc < 1 || cc > MAX_PER_COL_SERIES) {
          errors.push(`Cartella ${ci + 1} col ${c + 1}: ${cc} numeri (ammessi 1-2)`);
        }
        if (!isColumnOrdered(card, c)) {
          errors.push(`Cartella ${ci + 1} col ${c + 1}: ordine verticale errato`);
        }
      }
    });

    return { valid: errors.length === 0, errors };
  }

  /**
   * Calcola i numeri marcati per ogni riga e il miglior premio raggiunto sulla cartella.
   */
  function getCardStats(card, markedSet) {
    const rowMarked = [0, 0, 0];
    let totalMarked = 0;
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 9; c++) {
        const v = card[r][c];
        if (v !== null && markedSet.has(v)) {
          rowMarked[r]++;
          totalMarked++;
        }
      }
    }
    const maxRow = Math.max(...rowMarked);
    let prize = null;
    if (totalMarked === 15) prize = "tombola";
    else if (maxRow === 5) prize = "cinquina";
    else if (maxRow === 4) prize = "quaterna";
    else if (maxRow === 3) prize = "terno";
    else if (maxRow === 2) prize = "ambo";

    return { rowMarked, totalMarked, maxRow, prize };
  }

  /**
   * Verifica se si può piazzare `num` nella colonna `c` alla riga `r` riordinando SOLO
   * i valori NON marcati (i numeri segnati con il fagiolo NON si spostano mai!).
   */
  function trySortColumnPreservingMarked(card, col, targetRow, num, markedSet) {
    const testCard = cloneCards([card])[0];
    testCard[targetRow][col] = num;

    // Estrai le celle occupate non marcate in quella colonna
    const fixedRows = [];
    const freeRows = [];
    const freeVals = [];
    for (let r = 0; r < 3; r++) {
      const v = testCard[r][col];
      if (v === null) continue;
      if (v !== num && markedSet.has(v)) {
        fixedRows.push({ r, v });
      } else {
        freeRows.push(r);
        freeVals.push(v);
      }
    }

    // Caso ideale: mantenendo i segnati dove sono, basta riordinare i liberi nei loro slot
    freeVals.sort((a, b) => a - b);
    const orderedFree = freeVals.slice();
    // Verifichiamo se mettendo orderedFree in freeRows tutta la colonna risulta crescente
    for (let i = 0; i < freeRows.length; i++) {
      testCard[freeRows[i]][col] = orderedFree[i];
    }
    if (isColumnOrdered(testCard, col)) {
      return testCard;
    }

    // Se un numero libero e uno segnato sono incompatibili in ordine, proviamo permutazioni
    // solo dei liberi? No, ordinare i liberi è già la migliore configurazione possibile.
    return null;
  }

  /**
   * Sceglie un numero sostitutivo libero nella colonna `col` che non sia in `forbiddenSet`.
   */
  function pickFreeNumberForCol(col, forbiddenSet) {
    const [min, max] = colRange(col);
    const opts = [];
    for (let n = min; n <= max; n++) {
      if (!forbiddenSet.has(n)) opts.push(n);
    }
    return opts.length ? shuffle(opts)[0] : null;
  }

  /**
   * Inserisce `num` dentro `cards[cardIndex]` preferendo `preferredRow`, rispettando
   * tutte le regole e senza mai spostare numeri già presenti in `markedSet`.
   */
  function tryInsertIntoCard(cards, cardIndex, num, preferredRow, markedSet, calledSet) {
    const c = colOf(num);
    const working = cloneCards(cards);
    const existingLoc = findNumber(working, num);

    // Se num è già in un'altra cartella e non è segnato, possiamo spostarlo fuori
    // sostituendolo con un altro numero libero della stessa decina.
    if (existingLoc && existingLoc.cardIndex !== cardIndex) {
      if (markedSet.has(num)) return null;
      const otherCard = working[existingLoc.cardIndex];
      const forbidden = getAllNumbers(working);
      calledSet.forEach((x) => forbidden.add(x));
      const [min, max] = colRange(c);
      let replacementCard = null;
      const pool = shuffle(Array.from({ length: max - min + 1 }, (_, i) => min + i));
      for (const cand of pool) {
        if (forbidden.has(cand)) continue;
        const attempt = trySortColumnPreservingMarked(
          otherCard,
          c,
          existingLoc.row,
          cand,
          markedSet
        );
        if (attempt) {
          replacementCard = attempt;
          break;
        }
      }
      if (!replacementCard) return null;
      working[existingLoc.cardIndex] = replacementCard;
    } else if (existingLoc && existingLoc.cardIndex === cardIndex) {
      return { cards: working, row: existingLoc.row, cardIndex, action: "already" };
    }

    const card = working[cardIndex];
    const rowOrder = [preferredRow, ...[0, 1, 2].filter((r) => r !== preferredRow)];

    // Strategia 1: sostituisci un numero NON segnato nella stessa colonna (preferendo la riga target)
    for (const r of rowOrder) {
      const val = card[r][c];
      if (val !== null && !markedSet.has(val) && !calledSet.has(val)) {
        const res = trySortColumnPreservingMarked(card, c, r, num, markedSet);
        if (res) {
          working[cardIndex] = res;
          if (validateCardSet(working).valid) {
            return { cards: working, row: findNumber(working, num).row, cardIndex, action: `replaced:${val}` };
          }
        }
      }
    }

    // Strategia 2: la riga target ha la cella (r, c) vuota -> sposta il buco da un'altra colonna
    // non segnata della stessa riga (che abbia >= 2 numeri in questa cartella) e inserisci `num` in (r, c).
    for (const r of rowOrder) {
      if (card[r][c] !== null) continue;
      if (colCount(card, c) >= MAX_PER_COL_SERIES) continue;

      const removableCols = [];
      for (let c2 = 0; c2 < 9; c2++) {
        if (c2 === c) continue;
        const v2 = card[r][c2];
        if (v2 === null) continue;
        if (markedSet.has(v2) || calledSet.has(v2)) continue;
        if (colCount(card, c2) < 2) continue;
        removableCols.push(c2);
      }

      // Preferisci le colonne più affollate (3 numeri) per mantenere la cartella equilibrata
      removableCols.sort((a, b) => colCount(card, b) - colCount(card, a));

      for (const c2 of removableCols) {
        const removedVal = card[r][c2];
        const temp = cloneCards([card])[0];
        temp[r][c2] = null;
        const res = trySortColumnPreservingMarked(temp, c, r, num, markedSet);
        if (res) {
          working[cardIndex] = res;
          if (validateCardSet(working).valid) {
            return { cards: working, row: findNumber(working, num).row, cardIndex, action: `shifted:${removedVal}` };
          }
        }
      }
    }

    // Strategia 2b (Swap 2x2): se (r, c) è vuota, scambia il buco con un'altra riga r2 e colonna c2
    // mantenendo invariati TUTTI i conteggi di riga (5) e di colonna (1..3) e senza toccare i segnati.
    for (const r of rowOrder) {
      if (card[r][c] !== null) continue;
      for (let c2 = 0; c2 < 9; c2++) {
        if (c2 === c) continue;
        const valA = card[r][c2];
        if (valA === null || markedSet.has(valA)) continue;

        for (let r2 = 0; r2 < 3; r2++) {
          if (r2 === r) continue;
          const valB = card[r2][c];
          if (valB === null || markedSet.has(valB)) continue;
          if (card[r2][c2] !== null) continue;

          // ValA scende/sale in (r2, c2) e `num` va in (r, c), mentre valB esce
          const temp = cloneCards([card])[0];
          temp[r][c2] = null;
          temp[r2][c] = null;
          // Piazza valA in (r2, c2) rispettando l'ordine rispetto ai segnati di c2
          const step1 = trySortColumnPreservingMarked(temp, c2, r2, valA, markedSet);
          if (!step1) continue;
          // Piazza `num` in (r, c) rispettando l'ordine rispetto ai segnati di c
          const step2 = trySortColumnPreservingMarked(step1, c, r, num, markedSet);
          if (!step2) continue;

          working[cardIndex] = step2;
          if (validateCardSet(working).valid) {
            return { cards: working, row: findNumber(working, num).row, cardIndex, action: `swap2x2:${valB}` };
          }
        }
      }
    }

    // Strategia 2c: se (r, c) è vuota ma in un'altra colonna c2 di r c'è un numero non segnato
    // sostituisci il numero di (r, c2) con NULL e trova una colonna c2 libera su r2 dove spostare un buco.
    for (const r of rowOrder) {
      if (card[r][c] !== null || colCount(card, c) >= MAX_PER_COL_SERIES) continue;
      for (let c2 = 0; c2 < 9; c2++) {
        if (c2 === c) continue;
        const valA = card[r][c2];
        if (valA === null || markedSet.has(valA)) continue;
        for (let r2 = 0; r2 < 3; r2++) {
          if (r2 === r || card[r2][c2] !== null) continue;
          // Su r2 cerchiamo una terza colonna c3 con numero non segnato e count>=2
          for (let c3 = 0; c3 < 9; c3++) {
            if (c3 === c || c3 === c2) continue;
            const valC = card[r2][c3];
            if (valC === null || markedSet.has(valC) || colCount(card, c3) < 2) continue;
            const temp = cloneCards([card])[0];
            temp[r][c2] = null;
            temp[r2][c3] = null;
            const step1 = trySortColumnPreservingMarked(temp, c2, r2, valA, markedSet);
            if (!step1) continue;
            const step2 = trySortColumnPreservingMarked(step1, c, r, num, markedSet);
            if (!step2) continue;
            working[cardIndex] = step2;
            if (validateCardSet(working).valid) {
              return { cards: working, row: findNumber(working, num).row, cardIndex, action: `shift3:${valC}` };
            }
          }
        }
      }
    }

    // Strategia 3: come 1 ma accetta di rimpiazzare un numero "called" solo se non marcato col fagiolo
    for (const r of rowOrder) {
      const val = card[r][c];
      if (val !== null && !markedSet.has(val)) {
        const res = trySortColumnPreservingMarked(card, c, r, num, markedSet);
        if (res) {
          working[cardIndex] = res;
          if (validateCardSet(working).valid) {
            return { cards: working, row: findNumber(working, num).row, cardIndex, action: `replaced:${val}` };
          }
        }
      }
    }

    // Strategia 4: se (preferredRow, c) è vuota e la colonna c ha già 3 numeri (piena) o è piena
    // di segnati, ma c'è un numero non segnato su r2 nella colonna c che possiamo spostare fuori
    // verso una colonna libera di r2? No, se è vuoto su preferredRow e piena (3), non può avere un buco su preferredRow!
    // Quindi l'unico caso restante è Strategia 2 ma permettendo di rimuovere un numero called non marcato.
    for (const r of rowOrder) {
      if (card[r][c] !== null || colCount(card, c) >= MAX_PER_COL_SERIES) continue;
      for (let c2 = 0; c2 < 9; c2++) {
        if (c2 === c) continue;
        const v2 = card[r][c2];
        if (v2 === null || markedSet.has(v2) || colCount(card, c2) < 2) continue;
        const temp = cloneCards([card])[0];
        temp[r][c2] = null;
        const res = trySortColumnPreservingMarked(temp, c, r, num, markedSet);
        if (res) {
          working[cardIndex] = res;
          if (validateCardSet(working).valid) {
            return { cards: working, row: findNumber(working, num).row, cardIndex, action: `shifted:${v2}` };
          }
        }
      }
    }

    return null;
  }

  /**
   * Applica un numero estratto allo stato del gioco in modo intelligente e credibile.
   */
  function applyExtractedNumber(state, rawNum, options = {}) {
    const num = Number(rawNum);
    if (!Number.isInteger(num) || num < 1 || num > 90) {
      return { ok: false, reason: "Inserisci un numero tra 1 e 90." };
    }

    const cards = cloneCards(state.cards);
    const markedSet = new Set(state.marked);
    const calledSet = new Set(state.called);
    const force = Boolean(options.force);

    calledSet.add(num);

    // 1. Il numero è già presente sulle cartelle?
    const targetIdxPre = Math.max(0, Math.min(cards.length - 1, state.targetCard || 0));
    const existing = findNumber(cards, num);
    if (existing) {
      const canRedirect =
        !force &&
        state.goal !== "honest" &&
        !state.paused &&
        existing.cardIndex !== targetIdxPre &&
        !markedSet.has(num) &&
        (state.luck >= 100 || Math.random() * 100 <= state.luck);

      if (!canRedirect) {
        if (state.autoMark) markedSet.add(num);
        return {
          ok: true,
          cards,
          marked: Array.from(markedSet),
          called: Array.from(calledSet),
          matched: true,
          modified: false,
          message: `${num} era già in Cartella #${existing.cardIndex + 1} (R${existing.row + 1}).`,
        };
      }
      // Prova a spostarlo sulla cartella bersaglio; se non possibile, lascia e marca dov'è.
      const stPre = getCardStats(cards[targetIdxPre], markedSet);
      const neededPre = GOAL_THRESHOLD[state.goal];
      const alreadyHitPre = neededPre
        ? (state.goal === "tombola" ? stPre.totalMarked >= neededPre : stPre.maxRow >= neededPre)
        : false;
      if (!alreadyHitPre) {
        const prefPre = resolvePreferredRow(stPre, state.targetRow);
        const moved = tryInsertIntoCard(cards, targetIdxPre, num, prefPre, markedSet, calledSet);
        if (moved) {
          if (state.autoMark) markedSet.add(num);
          return {
            ok: true,
            cards: moved.cards,
            marked: Array.from(markedSet),
            called: Array.from(calledSet),
            matched: true,
            modified: true,
            message: `${num} spostato su Cartella #${targetIdxPre + 1} (R${moved.row + 1}).`,
          };
        }
      }
      if (state.autoMark) markedSet.add(num);
      return {
        ok: true,
        cards,
        marked: Array.from(markedSet),
        called: Array.from(calledSet),
        matched: true,
        modified: false,
        message: `${num} era già in Cartella #${existing.cardIndex + 1} (R${existing.row + 1}).`,
      };
    }

    // 2. Modalità onesta o pausa raggiunta?
    if (!force && (state.goal === "honest" || state.paused)) {
      return {
        ok: true,
        cards,
        marked: Array.from(markedSet),
        called: Array.from(calledSet),
        matched: false,
        modified: false,
        message: `${num} registrato (non presente sulle tue cartelle).`,
      };
    }

    // 3. Tasso di fortuna (per sembrare naturale)
    if (!force && state.luck < 100) {
      const roll = Math.random() * 100;
      if (roll > state.luck) {
        return {
          ok: true,
          cards,
          marked: Array.from(markedSet),
          called: Array.from(calledSet),
          matched: false,
          modified: false,
          message: `${num} lasciato fuori volutamente (${state.luck}% fortuna). Tocca il chip per forzarlo.`,
        };
      }
    }

    // 4. Scegli cartella bersaglio e riga bersaglio
    const targetIdx = Math.max(0, Math.min(cards.length - 1, state.targetCard || 0));
    const stats = getCardStats(cards[targetIdx], markedSet);

    let preferredRow = resolvePreferredRow(stats, state.targetRow);

    // 5. Se l'obiettivo è un premio specifico già raggiunto sulla cartella target
    if (!force && GOAL_THRESHOLD[state.goal]) {
      const needed = GOAL_THRESHOLD[state.goal];
      const alreadyHit = state.goal === "tombola"
        ? stats.totalMarked >= needed
        : stats.maxRow >= needed;
      if (alreadyHit) {
        return {
          ok: true,
          cards,
          marked: Array.from(markedSet),
          called: Array.from(calledSet),
          matched: false,
          modified: false,
          message: `${num} registrato: obiettivo ${state.goal.toUpperCase()} già pronto su Cartella #${targetIdx + 1}!`,
        };
      }
    }

    // 6. Prova prima sulla cartella target, poi sulle altre cartelle
    const cardOrder = [
      targetIdx,
      ...cards.map((_, i) => i).filter((i) => i !== targetIdx),
    ];

    for (const ci of cardOrder) {
      const rowToUse = ci === targetIdx ? preferredRow : bestOpenRow(cards[ci], markedSet);
      const inserted = tryInsertIntoCard(cards, ci, num, rowToUse, markedSet, calledSet);
      if (inserted) {
        if (state.autoMark) markedSet.add(num);
        const targetNote = ci === targetIdx ? "" : ` (ripiego su Cartella #${ci + 1})`;
        return {
          ok: true,
          cards: inserted.cards,
          marked: Array.from(markedSet),
          called: Array.from(calledSet),
          matched: true,
          modified: true,
          message: `${num} inserito in Cartella #${ci + 1} (R${inserted.row + 1})${targetNote}.`,
        };
      }
    }

    return {
      ok: true,
      cards,
      marked: Array.from(markedSet),
      called: Array.from(calledSet),
      matched: false,
      modified: false,
      message: `${num} non inseribile senza spostare fagioli già messi (regole salvate).`,
    };
  }

  function resolvePreferredRow(stats, targetRow) {
    if (targetRow === "0" || targetRow === "1" || targetRow === "2" ||
        targetRow === 0 || targetRow === 1 || targetRow === 2) {
      const pr = Number(targetRow);
      if (stats.rowMarked[pr] < 5) return pr;
    }
    const openRows = [0, 1, 2].filter((r) => stats.rowMarked[r] < 5);
    openRows.sort((a, b) => stats.rowMarked[b] - stats.rowMarked[a]);
    return openRows.length ? openRows[0] : 0;
  }

  function bestOpenRow(card, markedSet) {
    const stats = getCardStats(card, markedSet);
    const open = [0, 1, 2].filter((r) => stats.rowMarked[r] < 5);
    open.sort((a, b) => stats.rowMarked[b] - stats.rowMarked[a]);
    return open.length ? open[0] : 0;
  }

  /**
   * Modifica manuale di una singola cella mantenendo la legalità della decina e l'unicità.
   */
  function manualEditCell(cards, cardIndex, row, col, newValue) {
    const working = cloneCards(cards);
    const card = working[cardIndex];
    if (!card) return { ok: false, error: "Cartella non trovata." };

    if (newValue === null || newValue === "") {
      if (card[row][col] === null) return { ok: true, cards: working };
      if (colCount(card, col) <= 1) {
        return { ok: false, error: "La colonna deve avere almeno 1 numero." };
      }
      if (rowCount(card, row) <= 5) {
        return { ok: false, error: "Ogni riga deve avere esattamente 5 numeri (sostituisci invece di svuotare)." };
      }
      card[row][col] = null;
      return { ok: true, cards: working };
    }

    const num = Number(newValue);
    const [min, max] = colRange(col);
    if (!Number.isInteger(num) || num < min || num > max) {
      return { ok: false, error: `In questa colonna vanno solo numeri da ${min} a ${max}.` };
    }

    const existing = findNumber(working, num);
    if (existing && !(existing.cardIndex === cardIndex && existing.row === row && existing.col === col)) {
      return { ok: false, error: `Il numero ${num} è già presente in Cartella #${existing.cardIndex + 1}.` };
    }

    if (card[row][col] === null && rowCount(card, row) >= 5) {
      return { ok: false, error: "Questa riga ha già 5 numeri. Modifica una cella piena." };
    }
    if (card[row][col] === null && colCount(card, col) >= MAX_PER_COL_SERIES) {
      return { ok: false, error: "Questa colonna ha già il massimo di 2 numeri." };
    }

    card[row][col] = num;

    // Riordina verticalmente la colonna in modo automatico per restare coerente
    const vals = [];
    const occupiedRows = [];
    for (let r = 0; r < 3; r++) {
      if (card[r][col] !== null) {
        occupiedRows.push(r);
        vals.push(card[r][col]);
      }
    }
    vals.sort((a, b) => a - b);
    for (let i = 0; i < occupiedRows.length; i++) {
      card[occupiedRows[i]][col] = vals[i];
    }

    return { ok: true, cards: working };
  }

  // Alcuni significati classici della Smorfia napoletana per il Tabellone bonus
  const SMORFIA = {
    1: "L'Italia", 2: "'A piccerella", 3: "'A jatta", 4: "'O puorco", 5: "'A mano",
    6: "Chella ca guarda 'nterra", 7: "'O vaso", 8: "'A Maronna", 9: "'A figliata", 10: "'E fasule",
    11: "'E suricille", 12: "'E surdate", 13: "Sant'Antonio", 14: "'O mbriaco", 15: "'O guaglione",
    16: "'O culo", 17: "'A disgrazia", 18: "'O sanghe", 19: "'A resata", 20: "'A festa",
    21: "'A femmena annuda", 22: "'O pazzo", 23: "'O scemo", 24: "'E gguardie", 25: "Natale",
    26: "Nanninella", 27: "'O càntero", 28: "'E zzizze", 29: "'O pate d''e criature", 30: "'E palle d''o tenente",
    31: "'O padrone 'e casa", 32: "'O capitone", 33: "Ll'anne 'e Cristo", 34: "'A capa", 35: "L'auciello",
    36: "'E castagnelle", 37: "'O monaco", 38: "'E mazzate", 39: "'A funa 'nganna", 40: "'A noja",
    41: "'O curtiello", 42: "'O cafè", 43: "Onna pereta fore ô barcone", 44: "'E cancelle", 45: "'O vino bbuono",
    46: "'E denare", 47: "'O muorto", 48: "'O muorto che pparla", 49: "'O piezz''e carne", 50: "'O ppane",
    51: "'O ciardino", 52: "'A mamma", 53: "'O viecchio", 54: "'O cappiello", 55: "'A musica",
    56: "'A caruta", 57: "'O scartellato", 58: "'O paccotto", 59: "'E pile", 60: "'O lamiento",
    61: "'O cacciatore", 62: "'O muorto acciso", 63: "'A sposa", 64: "'A sciammerìa", 65: "'O chianto",
    66: "'E ddoie zetelle", 67: "'O totaro int''a chitarra", 68: "'A zuppa cotta", 69: "Sott'e 'ncoppa", 70: "'O palazzo",
    71: "L'ommo 'e mmerda", 72: "'A maraviglia", 73: "'O spitale", 74: "'A rotta", 75: "Pulcinella",
    76: "'A funtana", 77: "'E diavulille", 78: "'A bella figliola", 79: "'O mariuolo", 80: "'A vocca",
    81: "'E sciure", 82: "'A tavola 'mbandita", 83: "'O maletiempo", 84: "'A chiesa", 85: "L'aneme d''o priatorio",
    86: "'A puteca", 87: "'E perucchie", 88: "'E casecavalle", 89: "'A vecchia", 90: "'A paura",
  };

  root.TombolaEngine = {
    GOAL_THRESHOLD,
    MAX_PER_COL_SERIES,
    SMORFIA,
    colOf,
    colRange,
    generateSeries,
    validateCardSet,
    getCardStats,
    findNumber,
    getAllNumbers,
    applyExtractedNumber,
    manualEditCell,
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
