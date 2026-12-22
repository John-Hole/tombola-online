# Tombola Online — Web App & PWA

Applicazione web statica (HTML, CSS e JavaScript vanilla, zero dipendenze) per giocare alla **tombola italiana** da smartphone, tablet o computer, installabile come **Progressive Web App (PWA)** con supporto offline.

**Live demo:** https://john-hole.github.io/tombola-online/

## Funzionalità principali
- **Cartelle classiche italiane (3×9):** serie regolari da 1 a 6 cartelle senza numeri duplicati tra cartelle, 5 numeri per riga, 15 per cartella, decine corrette (`1–9`, `10–19`, …, `80–90`) e ordine verticale crescente.
- **Layout responsive:** griglia completa `3×9` su desktop/tablet e vista compatta `3×5` su smartphone per la massima leggibilità.
- **Segnanumero animato:** copertura delle caselle con fagiolo SVG animato e audio opzionale (Web Audio API).
- **Tabellone 1–90:** estrazione casuale o manuale dei numeri con i significati tradizionali della Smorfia napoletana.
- **Tema chiaro / scuro:** palette calda chiara e variante scura attivabile dalla barra strumenti inferiore.
- **PWA offline-ready:** `manifest.json`, Service Worker con cache offline (`sw.js`) e icone PNG/SVG (`192×192`, `512×512`, `maskable`, `apple-touch-icon`).
- **Salvataggio automatico:** stato della partita conservato in `localStorage`.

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
├── style.css               # Design responsive, tema chiaro/scuro e animazioni
├── engine.js               # Generazione e validazione matematica delle cartelle
├── app.js                  # Gestione UI, routing hash, audio e Service Worker
├── manifest.json           # Manifest PWA standalone
├── sw.js                   # Service Worker per cache offline
├── icon.svg                # Icona vettoriale app
├── icon-maskable.svg       # Icona vettoriale maskable (Android)
├── icon-192.png            # Icona PNG 192×192
├── icon-512.png            # Icona PNG 512×512
├── icon-maskable-512.png   # Icona PNG maskable 512×512
└── apple-touch-icon.png    # Icona iOS 180×180
```

## Esecuzione locale
Essendo una web app puramente statica, basta servire la cartella con un qualsiasi server HTTP locale:
```bash
python3 -m http.server 8000
```
Poi apri `http://localhost:8000` nel browser.
