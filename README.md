# Tombola Online — Web App & PWA

Applicazione web statica (HTML, CSS e JavaScript vanilla, zero dipendenze) per giocare alla **tombola italiana** da smartphone, tablet o computer, installabile come **Progressive Web App (PWA)** con supporto offline.

**Live demo:** https://john-hole.github.io/tombola-online/

## Funzionalità principali
- **Cartelle classiche italiane (3×9):** serie regolari da 1 a 6 cartelle senza numeri duplicati tra cartelle, 5 numeri per riga, 15 per cartella, decine corrette (`1–9`, `10–19`, …, `80–90`), ordine verticale crescente e **1–2 numeri per colonna** su ogni cartella (nessuna colonna vuota né piena).
- **Layout responsive:** griglia completa `3×9` su desktop/tablet e vista compatta `3×5` su smartphone (`360×800`+) per la massima leggibilità.
- **Segnanumero animato & audio affidabile:** copertura delle caselle con fagiolo SVG animato e audio opzionale (Web Audio API con unlock automatico su Safari iOS).
- **Tabellone 1–90:** estrazione casuale o manuale dei numeri con i significati tradizionali della Smorfia napoletana, **cronologia degli ultimi 5 numeri estratti**, **azzeramento protetto da conferma** e **lettura vocale italiana opzionale** (`speechSynthesis` `it-IT`, persistita in `localStorage` con fallback automatico se non supportata).
- **Tema chiaro / scuro e accessibilità:** palette calda ad alto contrasto WCAG AA in modalità chiara e scura, focus da tastiera visibile e regione ARIA live per l'annuncio dei numeri estratti e dei premi.
- **PWA offline-ready:** `manifest.json` standalone, Service Worker con cache offline (`sw.js`, `tombola-pwa-v3`) e icone PNG/SVG (`192×192`, `512×512`, `maskable`, `apple-touch-icon`).
- **Salvataggio automatico:** stato della partita e preferenze conservati in `localStorage`.

## Link rapidi
- Schermata iniziale: `https://john-hole.github.io/tombola-online/`
- Apertura diretta cartelle: aggiungi `#1` … `#6` (es. `#2` per 2 cartelle, `#3` per 3 cartelle)
- Tabellone: `https://john-hole.github.io/tombola-online/#tabellone`

## Installazione come App (PWA)
- **Android (Chrome):** apri il link, poi menu `⋮` → **Installa app** (o **Aggiungi a schermata Home**).
- **iOS (Safari):** apri il link, tocca **Condividi** → **Aggiungi alla schermata Home**.

## Struttura del progetto
```text
├── index.html              # Struttura delle viste (Home, Cartelle, Tabellone)
├── style.css               # Design responsive, tema chiaro/scuro, contrasto WCAG AA e animazioni
├── engine.js               # Generazione e validazione matematica delle cartelle
├── app.js                  # Gestione UI, routing hash, audio iOS, voce IT, reset protetto e SW
├── manifest.json           # Manifest PWA standalone
├── sw.js                   # Service Worker per cache offline (esclude scripts/)
├── scripts/
│   └── test-engine.mjs     # Test di invarianti su 10.000 serie complete (Node, zero dipendenze)
├── icon.svg                # Icona vettoriale app
├── icon-maskable.svg       # Icona vettoriale maskable (Android)
├── icon-192.png            # Icona PNG 192×192
├── icon-512.png            # Icona PNG 512×512
├── icon-maskable-512.png   # Icona PNG maskable 512×512
└── apple-touch-icon.png    # Icona iOS 180×180
```

## Esecuzione locale e test
Essendo una web app puramente statica, basta servire la cartella con un qualsiasi server HTTP locale:
```bash
python3 -m http.server 8000
```
Poi apri `http://localhost:8000` nel browser.

Per eseguire la suite di verifica matematica del motore su 10.000 serie complete (60.000 cartelle + premi + partite simulate):
```bash
node scripts/test-engine.mjs
```
