(function () {
  "use strict";

  const STORAGE_KEY = "tombola_gratis_state_v1";
  const Engine = window.TombolaEngine;

  const PRIZE_LABELS = {
    ambo: "AMBO",
    terno: "TERNO",
    quaterna: "QUATERNA",
    cinquina: "CINQUINA",
    tombola: "TOMBOLA",
  };

  const speechSupported =
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    typeof window.SpeechSynthesisUtterance === "function";

  function defaultState(cardCount = 3) {
    return {
      view: "home",
      cardCount,
      cards: Engine.generateSeries(cardCount),
      marked: [],
      called: [],
      boardDrawn: [],
      goal: "auto",
      targetCard: 0,
      targetRow: "auto",
      luck: 100,
      autoMark: true,
      pauseOnHit: false,
      paused: false,
      editMode: false,
      mobileFullGrid: false,
      pickerOpen: true,
      darkTheme: false,
      audio: false,
      speech: false,
      announcedPrizes: {},
      lastMessage: "Tocca un numero nel selettore o scrivilo sopra.",
    };
  }

  let state = loadState();
  let audioCtx = null;
  let audioUnlocked = false;
  let italianVoice = null;
  let editingCell = null;
  let pendingResetAction = null;
  let badgeTapCount = 0;
  let badgeTapTimer = null;
  let lastPanelOpener = null;

  // Riferimenti DOM
  const liveAnnouncer = document.getElementById("liveAnnouncer");
  const homeView = document.getElementById("homeView");
  const cartelleView = document.getElementById("cartelleView");
  const tabelloneView = document.getElementById("tabelloneView");
  const controlPanel = document.getElementById("controlPanel");
  const panelBackdrop = document.getElementById("panelBackdrop");
  const numberInput = document.getElementById("numberInput");
  const lastActionMsg = document.getElementById("lastActionMsg");
  const prizeAlert = document.getElementById("prizeAlert");
  const integrityBadge = document.getElementById("integrityBadge");
  const targetCardChips = document.getElementById("targetCardChips");
  const cardsStatusList = document.getElementById("cardsStatusList");
  const calledHistory = document.getElementById("calledHistory");
  const calledCount = document.getElementById("calledCount");
  const numberPickerGrid = document.getElementById("numberPickerGrid");
  const togglePickerBtn = document.getElementById("togglePickerBtn");
  const panelCardCount = document.getElementById("panelCardCount");

  const themeBtn = document.getElementById("themeBtn");
  const audioBtn = document.getElementById("audioBtn");
  const speechBtn = document.getElementById("speechBtn");
  const tabelloneSpeechBtn = document.getElementById("tabelloneSpeechBtn");
  const tabelloneSpeechLabel = document.getElementById("tabelloneSpeechLabel");
  const drawNumberBtn = document.getElementById("drawNumberBtn");
  const resetBoardBtn = document.getElementById("resetBoardBtn");
  const lastFiveList = document.getElementById("lastFiveList");

  const countDialog = document.getElementById("countDialog");
  const exitDialog = document.getElementById("exitDialog");
  const confirmResetDialog = document.getElementById("confirmResetDialog");
  const confirmResetTitle = document.getElementById("confirmResetTitle");
  const confirmResetDesc = document.getElementById("confirmResetDesc");
  const confirmResetActionBtn = document.getElementById("confirmResetActionBtn");
  const confirmResetCancelBtn = document.getElementById("confirmResetCancelBtn");
  const helpDialog = document.getElementById("helpDialog");
  const cellEditDialog = document.getElementById("cellEditDialog");

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (
          parsed &&
          Array.isArray(parsed.cards) &&
          parsed.cards.length >= 1 &&
          parsed.cards.length <= 6
        ) {
          const base = defaultState(parsed.cards.length);
          const merged = Object.assign(base, parsed);
          merged.speech = Boolean(parsed.speech);
          merged.audio = Boolean(parsed.audio);
          merged.darkTheme = Boolean(parsed.darkTheme);
          if (!Array.isArray(merged.boardDrawn)) merged.boardDrawn = [];
          if (!Array.isArray(merged.marked)) merged.marked = [];
          if (!Array.isArray(merged.called)) merged.called = [];
          if (!Engine.validateCardSet(merged.cards).valid) {
            merged.cards = Engine.generateSeries(merged.cardCount || 3);
            merged.marked = [];
          }
          return merged;
        }
      }
    } catch {
      // ignora errori localStorage
    }
    return defaultState(3);
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignora quota piena
    }
  }

  function announce(message) {
    if (!liveAnnouncer || !message) return;
    liveAnnouncer.textContent = "";
    const push = () => {
      liveAnnouncer.textContent = message;
    };
    if (typeof window.requestAnimationFrame === "function") {
      window.requestAnimationFrame(push);
    } else {
      setTimeout(push, 16);
    }
  }

  // --- Web Audio API con unlock affidabile per Safari iOS ---
  function ensureAudioContext() {
    if (audioCtx) return audioCtx;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      audioCtx = new AudioCtx();
      return audioCtx;
    } catch {
      return null;
    }
  }

  function unlockAudio(createIfMissing = false) {
    const ctx = createIfMissing ? ensureAudioContext() : audioCtx;
    if (!ctx) return;
    try {
      if (ctx.state === "suspended" || ctx.state === "interrupted") {
        const p = ctx.resume();
        if (p && typeof p.catch === "function") p.catch(() => {});
      }
      if (!audioUnlocked) {
        const buffer = ctx.createBuffer(1, 1, 22050);
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.connect(ctx.destination);
        if (typeof src.start === "function") src.start(0);
        else if (typeof src.noteOn === "function") src.noteOn(0);
        audioUnlocked = true;
      }
    } catch {
      // ignora errori browser senza supporto audio
    }
  }

  function runWithAudioContext(fn) {
    if (!state.audio) return;
    const ctx = ensureAudioContext();
    if (!ctx) return;
    try {
      if (ctx.state === "suspended" || ctx.state === "interrupted") {
        const p = ctx.resume();
        if (p && typeof p.then === "function") {
          p.then(() => {
            if (ctx.state === "running") fn(ctx);
          }).catch(() => {});
        }
        return;
      }
      if (ctx.state === "running") {
        fn(ctx);
      }
    } catch {
      // audio non disponibile
    }
  }

  function playPop(high = false) {
    runWithAudioContext((ctx) => {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(high ? 520 : 320, now);
      osc.frequency.exponentialRampToValueAtTime(high ? 740 : 180, now + 0.08);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.1);
    });
  }

  function playPrizeChime(isTombola = false) {
    runWithAudioContext((ctx) => {
      const notes = isTombola ? [523.25, 659.25, 783.99, 1046.5] : [523.25, 659.25];
      notes.forEach((freq, i) => {
        const start = ctx.currentTime + i * 0.09;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.08, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.22);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.24);
      });
    });
  }

  const handleFirstGestureUnlock = () => {
    if (state.audio) unlockAudio(true);
  };
  ["pointerdown", "touchstart", "click", "keydown"].forEach((evt) => {
    window.addEventListener(evt, handleFirstGestureUnlock, { capture: true, passive: true });
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && audioCtx) {
      audioUnlocked = false;
    }
  });

  // --- Sintesi vocale italiana opzionale (speechSynthesis) ---
  function pickItalianVoice() {
    if (!speechSupported) return null;
    try {
      const voices = window.speechSynthesis.getVoices() || [];
      if (!voices.length) return italianVoice;
      const exactLocal = voices.find(
        (v) => v.lang && v.lang.toLowerCase() === "it-it" && v.localService
      );
      const exact = voices.find((v) => v.lang && v.lang.toLowerCase() === "it-it");
      const anyIt = voices.find((v) => v.lang && v.lang.toLowerCase().startsWith("it"));
      italianVoice = exactLocal || exact || anyIt || null;
      return italianVoice;
    } catch {
      return null;
    }
  }

  if (speechSupported) {
    pickItalianVoice();
    try {
      if (typeof window.speechSynthesis.addEventListener === "function") {
        window.speechSynthesis.addEventListener("voiceschanged", pickItalianVoice);
      } else {
        window.speechSynthesis.onvoiceschanged = pickItalianVoice;
      }
    } catch {
      // ignora
    }
  }

  function stopSpeech() {
    if (!speechSupported) return;
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignora
    }
  }

  function speakItalian(text) {
    if (!speechSupported || !state.speech || !text) return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new window.SpeechSynthesisUtterance(String(text));
      utterance.lang = "it-IT";
      utterance.rate = 0.96;
      utterance.pitch = 1;
      const voice = italianVoice || pickItalianVoice();
      if (voice) utterance.voice = voice;
      window.speechSynthesis.speak(utterance);
    } catch {
      // fallback silenzioso se bloccato o non supportato
    }
  }

  function speakExtractedNumber(num) {
    if (!speechSupported || !state.speech) return;
    const smorfia = Engine.SMORFIA[num];
    speakItalian(smorfia ? `${num}. ${smorfia}` : String(num));
  }

  function toggleSpeech() {
    if (!speechSupported) return;
    state.speech = !state.speech;
    saveState();
    render();
    if (state.speech) {
      pickItalianVoice();
      speakItalian("Voce italiana attivata");
      announce("Lettura vocale italiana attivata.");
    } else {
      stopSpeech();
      announce("Lettura vocale italiana disattivata.");
    }
  }

  // --- Dialog protetto per azioni di azzeramento ---
  function openConfirmReset({ title, description, confirmLabel, onConfirm }) {
    confirmResetTitle.textContent = title;
    confirmResetDesc.textContent = description;
    confirmResetActionBtn.textContent = confirmLabel || "Sì, azzera";
    pendingResetAction = onConfirm;
    confirmResetDialog.showModal();
    if (confirmResetCancelBtn) {
      setTimeout(() => confirmResetCancelBtn.focus(), 30);
    }
  }

  confirmResetActionBtn.addEventListener("click", () => {
    const fn = pendingResetAction;
    pendingResetAction = null;
    if (confirmResetDialog.open) confirmResetDialog.close();
    if (typeof fn === "function") fn();
  });

  confirmResetDialog.addEventListener("close", () => {
    pendingResetAction = null;
  });

  function applyHashRoute() {
    const hash = (window.location.hash || "").replace("#", "").trim().toLowerCase();
    if (hash === "home") {
      state.view = "home";
    } else if (hash === "tabellone") {
      state.view = "tabellone";
    } else if (/^[1-6]$/.test(hash)) {
      const n = Number(hash);
      if (state.cardCount !== n || state.cards.length !== n) {
        startNewCards(n, false);
      }
      state.view = "cartelle";
    } else if (hash === "cartelle") {
      state.view = "cartelle";
    }
  }

  function startNewCards(count, resetCalled = true) {
    state.cardCount = count;
    state.cards = Engine.generateSeries(count);
    state.marked = [];
    if (resetCalled) {
      state.called = [];
      state.announcedPrizes = {};
      state.paused = false;
    }
    state.targetCard = Math.min(state.targetCard, count - 1);
    state.view = "cartelle";
    state.lastMessage = `Generate ${count} cartell${count === 1 ? "a" : "e"} regolari.`;
    saveState();
    render();
  }

  function syncToolbarA11y() {
    if (themeBtn) {
      themeBtn.setAttribute("aria-pressed", state.darkTheme ? "true" : "false");
      themeBtn.setAttribute(
        "aria-label",
        state.darkTheme ? "Passa al tema chiaro" : "Passa al tema scuro"
      );
    }
    if (audioBtn) {
      audioBtn.setAttribute("aria-pressed", state.audio ? "true" : "false");
      audioBtn.setAttribute(
        "aria-label",
        state.audio ? "Disattiva effetti sonori" : "Attiva effetti sonori"
      );
    }
    if (speechBtn) {
      speechBtn.hidden = !speechSupported;
      speechBtn.setAttribute("aria-pressed", state.speech ? "true" : "false");
      speechBtn.setAttribute(
        "aria-label",
        state.speech
          ? "Disattiva lettura vocale italiana"
          : "Attiva lettura vocale italiana"
      );
    }
    if (tabelloneSpeechBtn) {
      tabelloneSpeechBtn.hidden = !speechSupported;
      tabelloneSpeechBtn.setAttribute("aria-pressed", state.speech ? "true" : "false");
      if (tabelloneSpeechLabel) {
        tabelloneSpeechLabel.textContent = state.speech ? "Voce IT: ON" : "Voce IT";
      }
    }
  }

  function render() {
    document.body.classList.toggle("darkTheme", Boolean(state.darkTheme));
    document.body.classList.toggle("audioOn", Boolean(state.audio));
    document.body.classList.toggle("speechOn", Boolean(state.speech && speechSupported));
    document.body.classList.toggle("edit-mode", Boolean(state.editMode));
    document.body.classList.toggle("mobile-full-grid", Boolean(state.mobileFullGrid));
    document.body.classList.toggle("home", state.view === "home");
    document.body.classList.toggle("cartelle", state.view === "cartelle");
    document.body.classList.toggle("tabellone", state.view === "tabellone");

    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) themeMeta.setAttribute("content", state.darkTheme ? "#25160a" : "#f5efea");
    const statusBarMeta = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
    if (statusBarMeta) {
      statusBarMeta.setAttribute("content", state.darkTheme ? "black-translucent" : "default");
    }

    syncToolbarA11y();

    homeView.hidden = state.view !== "home";
    cartelleView.hidden = state.view !== "cartelle";
    tabelloneView.hidden = state.view !== "tabellone";

    if (state.view === "cartelle") renderCartelle();
    if (state.view === "tabellone") renderTabellone();
    renderPanel();
  }

  function renderCartelle() {
    const markedSet = new Set(state.marked);
    const frag = document.createDocumentFragment();

    state.cards.forEach((card, cardIndex) => {
      const wrapper = document.createElement("div");
      wrapper.className = "cartellaWrapper";

      const table = document.createElement("table");
      table.setAttribute("aria-label", `Cartella numero ${cardIndex + 1}`);
      for (let r = 0; r < 3; r++) {
        const tr = document.createElement("tr");
        for (let c = 0; c < 9; c++) {
          const val = card[r][c];
          const td = document.createElement("td");
          if (val === null) {
            td.className = "emptyCell";
            td.innerHTML = "&nbsp;";
            td.setAttribute("aria-hidden", state.editMode ? "false" : "true");
            if (state.editMode) {
              td.addEventListener("click", () => openCellEditor(cardIndex, r, c, null));
            }
          } else {
            const isSelected = markedSet.has(val);
            td.className = "clickable" + (isSelected ? " selected" : "");
            td.dataset.number = String(val);
            td.setAttribute("role", "button");
            td.setAttribute("tabindex", "0");
            td.setAttribute("aria-pressed", isSelected ? "true" : "false");
            td.setAttribute(
              "aria-label",
              `Cartella ${cardIndex + 1}, numero ${val}${isSelected ? ", coperto" : ""}`
            );

            const span = document.createElement("span");
            span.textContent = String(val);
            td.appendChild(span);

            const toggleHandler = () => {
              if (state.editMode) {
                openCellEditor(cardIndex, r, c, val);
                return;
              }
              toggleMark(val);
            };

            td.addEventListener("click", toggleHandler);
            td.addEventListener("keydown", (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                toggleHandler();
              }
            });
          }
          tr.appendChild(td);
        }
        table.appendChild(tr);
      }

      wrapper.appendChild(table);
      frag.appendChild(wrapper);
    });

    cartelleView.innerHTML = "";
    cartelleView.appendChild(frag);
  }

  function toggleMark(num) {
    const idx = state.marked.indexOf(num);
    if (idx >= 0) {
      state.marked.splice(idx, 1);
      playPop(false);
    } else {
      state.marked.push(num);
      playPop(true);
    }
    checkPrizes();
    saveState();
    render();
  }

  function checkPrizes(advanceGoal = false) {
    const markedSet = new Set(state.marked);
    const messages = [];
    let wonTombola = false;

    state.cards.forEach((card, ci) => {
      const stats = Engine.getCardStats(card, markedSet);
      stats.rowMarked.forEach((cnt, r) => {
        if (cnt >= 2) {
          const level = cnt === 5 ? "cinquina" : cnt === 4 ? "quaterna" : cnt === 3 ? "terno" : "ambo";
          const key = `c${ci}_r${r}_${level}`;
          if (!state.announcedPrizes[key]) {
            state.announcedPrizes[key] = true;
            messages.push(`${PRIZE_LABELS[level]} su Cartella #${ci + 1} (R${r + 1})`);
            if (advanceGoal && ci === state.targetCard && state.goal === level) {
              if (state.pauseOnHit) state.paused = true;
            }
          }
        }
      });
      if (stats.totalMarked === 15) {
        const key = `c${ci}_tombola`;
        if (!state.announcedPrizes[key]) {
          state.announcedPrizes[key] = true;
          wonTombola = true;
          messages.push(`TOMBOLA su Cartella #${ci + 1}!`);
          if (advanceGoal && ci === state.targetCard && state.goal === "tombola" && state.pauseOnHit) {
            state.paused = true;
          }
        }
      }
    });

    if (messages.length) {
      const joined = messages.join(" • ");
      prizeAlert.textContent = "★ " + joined;
      prizeAlert.hidden = false;
      announce(joined);
      playPrizeChime(wonTombola);
      if (state.speech) {
        speakItalian(wonTombola ? "Tombola!" : messages[0].replace(/#/g, "numero ").replace(/\(R(\d)\)/g, "riga $1"));
      }
    } else {
      const targetStats = Engine.getCardStats(state.cards[state.targetCard] || state.cards[0], markedSet);
      if (targetStats.prize) {
        prizeAlert.textContent = `Pronto: ${PRIZE_LABELS[targetStats.prize]} su Cartella #${state.targetCard + 1}${state.paused ? " (in pausa)" : ""}`;
        prizeAlert.hidden = false;
      } else {
        prizeAlert.hidden = true;
      }
    }
  }

  function renderPanel() {
    const markedSet = new Set(state.marked);
    const validation = Engine.validateCardSet(state.cards);
    integrityBadge.textContent = validation.valid ? "✓ Regole OK" : "⚠ Controlla";
    integrityBadge.className = "integrity-badge " + (validation.valid ? "ok" : "err");
    integrityBadge.title = validation.errors.join("\n");

    lastActionMsg.textContent = state.lastMessage || "";
    panelCardCount.value = String(state.cards.length);

    document.querySelectorAll("#goalChips .chip").forEach((btn) => {
      const isActive = btn.dataset.goal === state.goal;
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-pressed", isActive ? "true" : "false");
    });
    document.querySelectorAll("#targetRowChips .chip").forEach((btn) => {
      const isActive = String(btn.dataset.row) === String(state.targetRow);
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-pressed", isActive ? "true" : "false");
    });
    document.querySelectorAll("#luckChips .chip").forEach((btn) => {
      const isActive = Number(btn.dataset.luck) === Number(state.luck);
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-pressed", isActive ? "true" : "false");
    });

    const toggleMap = [
      ["toggleAutoMark", state.autoMark],
      ["togglePauseHit", state.pauseOnHit],
      ["toggleEditMode", state.editMode],
      ["toggleMobileFull", state.mobileFullGrid],
    ];
    toggleMap.forEach(([id, active]) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.classList.toggle("active", Boolean(active));
      el.setAttribute("aria-pressed", active ? "true" : "false");
    });

    targetCardChips.innerHTML = "";
    state.cards.forEach((_, i) => {
      const b = document.createElement("button");
      b.type = "button";
      const isActive = i === state.targetCard;
      b.className = "chip" + (isActive ? " active" : "");
      b.setAttribute("aria-pressed", isActive ? "true" : "false");
      b.textContent = `#${i + 1}`;
      b.addEventListener("click", () => {
        state.targetCard = i;
        state.paused = false;
        saveState();
        renderPanel();
      });
      targetCardChips.appendChild(b);
    });

    cardsStatusList.innerHTML = "";
    state.cards.forEach((card, i) => {
      const stats = Engine.getCardStats(card, markedSet);
      const item = document.createElement("div");
      item.className = "card-status-item" + (i === state.targetCard ? " is-target" : "");

      const title = document.createElement("span");
      title.textContent = `Cartella #${i + 1} (${stats.totalMarked}/15)`;
      item.appendChild(title);

      const pills = document.createElement("div");
      pills.className = "row-pills";
      stats.rowMarked.forEach((cnt, r) => {
        const p = document.createElement("span");
        p.className = "row-pill" + (cnt >= 5 ? " win" : cnt >= 2 ? " hot" : "");
        p.textContent = `R${r + 1}:${cnt}`;
        pills.appendChild(p);
      });
      item.appendChild(pills);
      cardsStatusList.appendChild(item);
    });

    calledCount.textContent = String(state.called.length);
    calledHistory.innerHTML = "";
    const allNums = Engine.getAllNumbers(state.cards);
    const calledSet = new Set(state.called);

    numberPickerGrid.hidden = !state.pickerOpen;
    togglePickerBtn.textContent = state.pickerOpen ? "Nascondi" : "Mostra";
    togglePickerBtn.setAttribute("aria-expanded", state.pickerOpen ? "true" : "false");
    if (state.pickerOpen) {
      numberPickerGrid.innerHTML = "";
      const pFrag = document.createDocumentFragment();
      for (let n = 1; n <= 90; n++) {
        const b = document.createElement("button");
        b.type = "button";
        const inCard = allNums.has(n);
        const isCalled = calledSet.has(n);
        const isMarked = markedSet.has(n);
        b.className =
          "picker-num" +
          (isMarked || (isCalled && inCard) ? " in-card" : isCalled ? " called-miss" : "");
        b.textContent = String(n);
        b.addEventListener("click", () => {
          if (isMarked) {
            state.marked = state.marked.filter((x) => x !== n);
            state.called = state.called.filter((x) => x !== n);
            state.lastMessage = `${n} rimosso.`;
            saveState();
            render();
            playPop(false);
          } else if (isCalled && !inCard) {
            const res = Engine.applyExtractedNumber(state, n, { force: true });
            if (res.ok) {
              state.cards = res.cards;
              state.marked = res.marked;
              state.called = res.called;
              state.lastMessage = res.message;
              checkPrizes(true);
            }
            saveState();
            render();
            playPop(true);
          } else {
            handleAddNumbers(String(n));
          }
        });
        pFrag.appendChild(b);
      }
      numberPickerGrid.appendChild(pFrag);
    }

    state.called.slice().reverse().forEach((n) => {
      const chip = document.createElement("button");
      const inCard = allNums.has(n);
      chip.type = "button";
      chip.className = "num-chip" + (inCard ? " in-card" : "");
      chip.textContent = String(n);
      chip.title = inCard
        ? "Tocca per rimuovere dalla cronologia e togliere il fagiolo"
        : "Non in cartella: tocca per provare a forzarlo dentro";
      chip.addEventListener("click", () => {
        if (inCard) {
          state.called = state.called.filter((x) => x !== n);
          state.marked = state.marked.filter((x) => x !== n);
          state.lastMessage = `${n} rimosso.`;
        } else {
          const res = Engine.applyExtractedNumber(state, n, { force: true });
          if (res.ok) {
            state.cards = res.cards;
            state.marked = res.marked;
            state.called = res.called;
            state.lastMessage = res.message;
            checkPrizes(true);
          }
        }
        saveState();
        render();
      });
      calledHistory.appendChild(chip);
    });

    const targetStats = Engine.getCardStats(state.cards[state.targetCard] || state.cards[0], markedSet);
    if (prizeAlert.hidden && targetStats.prize) {
      prizeAlert.textContent = `Pronto: ${PRIZE_LABELS[targetStats.prize]} su Cartella #${state.targetCard + 1}`;
      prizeAlert.hidden = false;
    }
  }

  function renderLastFiveHistory() {
    if (!lastFiveList) return;
    lastFiveList.innerHTML = "";
    const recent = state.boardDrawn.slice(-5).reverse();
    if (!recent.length) {
      const li = document.createElement("li");
      li.className = "last-extracted-empty";
      li.textContent = "Nessun numero estratto";
      lastFiveList.appendChild(li);
      return;
    }
    const frag = document.createDocumentFragment();
    recent.forEach((n, idx) => {
      const li = document.createElement("li");
      li.className = "last-extracted-pill" + (idx === 0 ? " is-latest" : "");
      li.textContent = String(n);
      li.setAttribute(
        "aria-label",
        idx === 0 ? `Ultimo estratto: ${n}` : `Estratto precedente: ${n}`
      );
      frag.appendChild(li);
    });
    lastFiveList.appendChild(frag);
  }

  function renderTabellone() {
    const grid = document.getElementById("tabelloneGrid");
    const drawnSet = new Set(state.boardDrawn);
    const latest = state.boardDrawn[state.boardDrawn.length - 1] || null;

    document.getElementById("lastExtractedBall").textContent = latest !== null ? String(latest) : "—";
    document.getElementById("extractedCount").textContent = String(state.boardDrawn.length);
    document.getElementById("extractedMeaning").textContent =
      latest !== null ? `${latest} — ${Engine.SMORFIA[latest] || ""}` : "Pronti per la prima estrazione!";

    if (drawNumberBtn) {
      drawNumberBtn.disabled = state.boardDrawn.length >= 90;
      drawNumberBtn.textContent =
        state.boardDrawn.length >= 90 ? "Tutti estratti" : "Estrai numero";
    }
    if (resetBoardBtn) {
      resetBoardBtn.disabled = state.boardDrawn.length === 0;
    }

    renderLastFiveHistory();

    const frag = document.createDocumentFragment();
    for (let n = 1; n <= 90; n++) {
      const btn = document.createElement("button");
      const isDrawn = drawnSet.has(n);
      btn.type = "button";
      btn.className =
        "tabella-cell" + (isDrawn ? " drawn" : "") + (n === latest ? " latest" : "");
      btn.textContent = String(n);
      btn.setAttribute("aria-pressed", isDrawn ? "true" : "false");
      btn.setAttribute("aria-label", `Numero ${n}${isDrawn ? ", estratto" : ""}`);
      btn.addEventListener("click", () => {
        const idx = state.boardDrawn.indexOf(n);
        if (idx >= 0) {
          state.boardDrawn.splice(idx, 1);
          playPop(false);
          announce(`Numero ${n} rimosso dal tabellone.`);
        } else {
          state.boardDrawn.push(n);
          playPop(true);
          const meaning = Engine.SMORFIA[n] || "";
          announce(`Numero estratto: ${n}, ${meaning}. ${state.boardDrawn.length} su 90.`);
          speakExtractedNumber(n);
        }
        saveState();
        renderTabellone();
      });
      frag.appendChild(btn);
    }
    grid.innerHTML = "";
    grid.appendChild(frag);
  }

  function openPanel() {
    lastPanelOpener = document.activeElement;
    controlPanel.hidden = false;
    panelBackdrop.hidden = false;
    renderPanel();
    setTimeout(() => numberInput.focus(), 60);
  }

  function closePanel() {
    controlPanel.hidden = true;
    panelBackdrop.hidden = true;
    if (state.editMode) {
      state.editMode = false;
      render();
      saveState();
    }
    if (lastPanelOpener && typeof lastPanelOpener.focus === "function" && lastPanelOpener !== document.body) {
      try {
        lastPanelOpener.focus();
      } catch {
        // ignora
      }
    }
    lastPanelOpener = null;
  }

  function togglePanel() {
    if (controlPanel.hidden) openPanel();
    else closePanel();
  }

  function openCellEditor(cardIndex, row, col, currentVal) {
    editingCell = { cardIndex, row, col };
    const [min, max] = Engine.colRange(col);
    document.getElementById("cellEditTitle").textContent = `Cartella #${cardIndex + 1} · R${row + 1} C${col + 1}`;
    document.getElementById("cellEditHint").textContent = `Numero consentito: ${min} – ${max}`;
    const input = document.getElementById("cellEditInput");
    input.min = String(min);
    input.max = String(max);
    input.value = currentVal === null ? "" : String(currentVal);
    document.getElementById("cellEditError").hidden = true;
    cellEditDialog.showModal();
    setTimeout(() => input.select(), 40);
  }

  function handleAddNumbers(raw) {
    const tokens = raw.split(/[\s,;]+/).filter(Boolean);
    if (!tokens.length) return;
    const messages = [];
    for (const tok of tokens) {
      const n = Number(tok);
      const res = Engine.applyExtractedNumber(state, n);
      if (!res.ok) {
        messages.push(res.reason);
        continue;
      }
      state.cards = res.cards;
      state.marked = res.marked;
      state.called = res.called;
      messages.push(res.message);
      checkPrizes(true);
    }
    state.lastMessage = messages[messages.length - 1] || "";
    if (state.view !== "cartelle") state.view = "cartelle";
    saveState();
    render();
    playPop(true);
  }

  // Event listeners principali
  document.getElementById("panelTrigger").addEventListener("click", (e) => {
    e.stopPropagation();
    togglePanel();
  });

  // Doppio tap sul badge GRATIS come secondo trigger comodo
  document.getElementById("badgeTrigger").addEventListener("click", () => {
    badgeTapCount++;
    clearTimeout(badgeTapTimer);
    if (badgeTapCount >= 2) {
      badgeTapCount = 0;
      togglePanel();
      return;
    }
    badgeTapTimer = setTimeout(() => { badgeTapCount = 0; }, 350);
  });

  document.getElementById("logoHomeBtn").addEventListener("click", () => {
    if (state.view === "home") return;
    exitDialog.showModal();
  });

  document.getElementById("exitBtn").addEventListener("click", () => {
    exitDialog.showModal();
  });

  document.getElementById("confirmExitBtn").addEventListener("click", () => {
    exitDialog.close();
    stopSpeech();
    state.view = "home";
    window.location.hash = "home";
    saveState();
    render();
  });

  document.getElementById("goTabelloneBtn").addEventListener("click", () => {
    state.view = "tabellone";
    window.location.hash = "tabellone";
    saveState();
    render();
  });

  document.getElementById("openCountModalBtn").addEventListener("click", () => {
    countDialog.showModal();
  });

  document.querySelectorAll("#countOptions button").forEach((btn) => {
    btn.addEventListener("click", () => {
      const n = Number(btn.dataset.count);
      countDialog.close();
      window.location.hash = String(n);
      startNewCards(n, true);
    });
  });

  drawNumberBtn.addEventListener("click", () => {
    if (state.boardDrawn.length >= 90) return;
    const drawnSet = new Set(state.boardDrawn);
    const remaining = [];
    for (let n = 1; n <= 90; n++) if (!drawnSet.has(n)) remaining.push(n);
    const pick = remaining[Math.floor(Math.random() * remaining.length)];
    state.boardDrawn.push(pick);
    playPop(true);
    saveState();
    renderTabellone();
    const meaning = Engine.SMORFIA[pick] || "";
    announce(`Numero estratto: ${pick}, ${meaning}. ${state.boardDrawn.length} su 90.`);
    speakExtractedNumber(pick);
  });

  resetBoardBtn.addEventListener("click", () => {
    if (!state.boardDrawn.length) return;
    const n = state.boardDrawn.length;
    openConfirmReset({
      title: "Vuoi azzerare il Tabellone?",
      description: `Verranno cancellati ${n} numer${n === 1 ? "o già estratto" : "i già estratti"} e la cronologia.`,
      confirmLabel: "Sì, ricomincia",
      onConfirm: () => {
        stopSpeech();
        state.boardDrawn = [];
        saveState();
        renderTabellone();
        announce("Tabellone azzerato. Pronto per una nuova partita.");
      },
    });
  });

  themeBtn.addEventListener("click", () => {
    state.darkTheme = !state.darkTheme;
    saveState();
    render();
  });

  audioBtn.addEventListener("click", () => {
    state.audio = !state.audio;
    if (state.audio) {
      unlockAudio(true);
      playPop(true);
    }
    saveState();
    render();
  });

  if (speechBtn) {
    speechBtn.addEventListener("click", toggleSpeech);
  }
  if (tabelloneSpeechBtn) {
    tabelloneSpeechBtn.addEventListener("click", toggleSpeech);
  }

  document.getElementById("helpBtn").addEventListener("click", () => {
    helpDialog.showModal();
  });

  // Chiudi dialog con data-close o click fuori
  document.querySelectorAll("[data-close]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const dlg = document.getElementById(btn.dataset.close);
      if (dlg && dlg.open) dlg.close();
    });
  });
  [countDialog, exitDialog, confirmResetDialog, helpDialog, cellEditDialog].forEach((dlg) => {
    dlg.addEventListener("click", (e) => {
      if (e.target === dlg) dlg.close();
    });
  });

  // Pannello rapido
  document.getElementById("closePanelBtn").addEventListener("click", closePanel);
  panelBackdrop.addEventListener("click", closePanel);

  document.getElementById("addNumberForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const raw = numberInput.value.trim();
    if (!raw) return;
    numberInput.value = "";
    handleAddNumbers(raw);
    numberInput.focus();
  });

  document.querySelectorAll("#goalChips .chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.goal = btn.dataset.goal;
      state.paused = false;
      saveState();
      renderPanel();
    });
  });

  document.querySelectorAll("#targetRowChips .chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.targetRow = btn.dataset.row;
      saveState();
      renderPanel();
    });
  });

  document.querySelectorAll("#luckChips .chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.luck = Number(btn.dataset.luck);
      saveState();
      renderPanel();
    });
  });

  document.getElementById("toggleAutoMark").addEventListener("click", () => {
    state.autoMark = !state.autoMark;
    saveState();
    renderPanel();
  });

  document.getElementById("togglePauseHit").addEventListener("click", () => {
    state.pauseOnHit = !state.pauseOnHit;
    if (!state.pauseOnHit) state.paused = false;
    saveState();
    renderPanel();
  });

  document.getElementById("toggleEditMode").addEventListener("click", () => {
    state.editMode = !state.editMode;
    if (state.editMode) {
      state.lastMessage = "Tocca una cella sulla cartella per modificarla a mano.";
    }
    saveState();
    render();
  });

  document.getElementById("toggleMobileFull").addEventListener("click", () => {
    state.mobileFullGrid = !state.mobileFullGrid;
    saveState();
    render();
  });

  togglePickerBtn.addEventListener("click", () => {
    state.pickerOpen = !state.pickerOpen;
    saveState();
    renderPanel();
  });

  document.getElementById("reapplyMissingBtn").addEventListener("click", () => {
    const allNums = Engine.getAllNumbers(state.cards);
    const missing = state.called.filter((n) => !allNums.has(n));
    let count = 0;
    for (const n of missing) {
      const res = Engine.applyExtractedNumber(state, n, { force: true });
      if (res.ok && res.modified) {
        state.cards = res.cards;
        state.marked = res.marked;
        count++;
      }
    }
    state.lastMessage = count
      ? `Inseriti ${count} numeri usciti in precedenza.`
      : "Nessun altro numero mancante inseribile.";
    checkPrizes(false);
    saveState();
    render();
  });

  panelCardCount.addEventListener("change", () => {
    const n = Number(panelCardCount.value);
    window.location.hash = String(n);
    startNewCards(n, false);
  });

  function performClearMarks() {
    state.marked = [];
    state.announcedPrizes = {};
    state.paused = false;
    prizeAlert.hidden = true;
    state.lastMessage = "Tutti i fagioli rimossi.";
    saveState();
    render();
    announce("Tutti i fagioli rimossi dalle cartelle.");
  }

  document.getElementById("clearMarksBtn").addEventListener("click", () => {
    if (!state.marked.length) {
      performClearMarks();
      return;
    }
    const n = state.marked.length;
    openConfirmReset({
      title: "Rimuovere tutti i fagioli?",
      description: `Verranno tolti ${n} fagiol${n === 1 ? "o" : "i"} dalle cartelle in corso.`,
      confirmLabel: "Sì, togli fagioli",
      onConfirm: performClearMarks,
    });
  });

  function performNewGame() {
    state.cards = Engine.generateSeries(state.cards.length);
    state.marked = [];
    state.called = [];
    state.announcedPrizes = {};
    state.paused = false;
    prizeAlert.hidden = true;
    state.lastMessage = "Nuove cartelle generate.";
    saveState();
    render();
    announce("Nuove cartelle generate.");
  }

  document.getElementById("newGameBtn").addEventListener("click", () => {
    if (!state.marked.length && !state.called.length) {
      performNewGame();
      return;
    }
    openConfirmReset({
      title: "Generare nuove cartelle?",
      description: "La partita in corso (fagioli e numeri usciti) verrà azzerata.",
      confirmLabel: "Sì, nuove cartelle",
      onConfirm: performNewGame,
    });
  });

  // Modifica manuale cella
  document.getElementById("cellEditForm").addEventListener("submit", (e) => {
    e.preventDefault();
    if (!editingCell) return;
    const raw = document.getElementById("cellEditInput").value.trim();
    const errEl = document.getElementById("cellEditError");
    const res = Engine.manualEditCell(
      state.cards,
      editingCell.cardIndex,
      editingCell.row,
      editingCell.col,
      raw === "" ? null : Number(raw)
    );
    if (!res.ok) {
      errEl.textContent = res.error;
      errEl.hidden = false;
      return;
    }
    state.cards = res.cards;
    state.lastMessage = "Cella aggiornata manualmente.";
    cellEditDialog.close();
    saveState();
    render();
  });

  document.getElementById("cellEditClearBtn").addEventListener("click", () => {
    if (!editingCell) return;
    const errEl = document.getElementById("cellEditError");
    const res = Engine.manualEditCell(
      state.cards,
      editingCell.cardIndex,
      editingCell.row,
      editingCell.col,
      null
    );
    if (!res.ok) {
      errEl.textContent = res.error;
      errEl.hidden = false;
      return;
    }
    state.cards = res.cards;
    cellEditDialog.close();
    saveState();
    render();
  });

  // Scorciatoie tastiera
  window.addEventListener("keydown", (e) => {
    const activeTag = (document.activeElement?.tagName || "").toLowerCase();
    const typing = activeTag === "input" || activeTag === "textarea" || activeTag === "select";

    if (e.key === "Escape" && !controlPanel.hidden) {
      closePanel();
      return;
    }
    if (!typing && (e.key === "m" || e.key === "M")) {
      e.preventDefault();
      togglePanel();
    }
  });

  window.addEventListener("hashchange", () => {
    applyHashRoute();
    render();
  });

  // Avvio
  applyHashRoute();
  render();

  // Registrazione Service Worker PWA (offline-ready + installabile su Android/iOS)
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    });
  }

  // Pulsante discreto "Installa app" dentro il pannello quando il browser lo supporta
  let deferredInstallPrompt = null;
  const installPwaBtn = document.getElementById("installPwaBtn");
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    if (installPwaBtn) installPwaBtn.hidden = false;
  });
  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    if (installPwaBtn) installPwaBtn.hidden = true;
  });
  if (installPwaBtn) {
    installPwaBtn.addEventListener("click", async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      try {
        await deferredInstallPrompt.userChoice;
      } catch {
        // annullato
      }
      deferredInstallPrompt = null;
      installPwaBtn.hidden = true;
    });
  }
})();
