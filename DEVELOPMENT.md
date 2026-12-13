# 📓 Sviluppo — SardegnaConcorsi Radar

Registro unico degli sviluppi **passati e futuri** del progetto.
Ogni rilascio va annotato qui (in alto i più recenti) e ogni idea futura va nella sezione **Backlog**.

- **Produzione:** https://sardegna-concorsi-radar.vercel.app
- **Repository:** https://github.com/kiccop/sardegna-concorsi-radar
- **Stack:** `index.html` (PWA vanilla JS, zero dipendenze) + `api/radar.js` (Vercel serverless, Node 20+) + `sw.js`
- **Deploy:** push su `main` → Vercel Git Integration (produzione automatica)

---

## 📌 Stato attuale — v1.4.1 (13/12/2026)

- Fonte primaria: **API pubblica inPA** (`concorso-public-area/search-better`, `regioneId=14`, `status=OPEN`) **senza SPID/CIE**.
- Fallback: catalogo pubblico concorsando (`filtribandi/v1/bandi/?regione=12399`).
- 16 bandi attivi rilevati, 5 accessibili col profilo IPSIA, 46 scarti motivati (dati al 13/12/2026).
- Aggiornamento: cron Vercel `0 7 * * *` + auto-sync all'apertura (se mancano dati o ultimo sync > 20h) + pulsante **“Aggiorna ora (forza)”** con bypass cache CDN e cooldown 60 s.
- Pulsante **⌂ Home** nell'header su tutte le sezioni diverse dalla lista.
- Persistenza locale dei bandi live (`localStorage: scr.items.v1`).
- Service worker: navigazione **network-first**, API network-first, asset cache-first.

---

## 🕓 Cronologia rilasci

### v1.4.1 — 13/12/2026
- **Aggiornamento manuale sicuro:** `?refresh=1` sul backend → `Cache-Control: no-store`, header `X-Radar-Refresh: forced`, cooldown client di 60 secondi.
- Pannello Sync arricchito: bandi attivi, scarti, fonte attiva, nota “sola lettura / nessuna credenziale”.
- Toast di esito con conteggi: attivi · accessibili · scarti.
- **Tasto Home** (`#homeChip`) visibile nelle sezioni Strategia / Quiz / Sync, oltre alla voce “Lista” della bottom nav mobile.
- Creato questo registro `DEVELOPMENT.md`.
- `sw.js` → cache `sc-radar-v3`.

### v1.4.0 — 13/12/2026
- Scoperta e integrazione dell'**API pubblica inPA** senza autenticazione (l'endpoint precedente restituiva 401).
- Paginazione fino a 500 bandi, filtro sede Sardegna / esclusione bandi nazionali e multi-regione.
- Nuove regole Scudo: stabilizzazioni/procedure riservate, avvisi di prova e graduatorie, licenze taxi/autorizzazioni.
- Migliorata classificazione del titolo richiesto: laurea sanitaria, docenza/AFAM, profili tecnici.
- Corretto il riconoscimento di “tempo pieno indeterminato” (senza “e”).
- Persistenza dei bandi live e auto-sync anche a dati locali vuoti.
- Service worker: navigazione network-first (aggiornamenti immediati), cache `sc-radar-v2`.

### v1.3.2 — 13/12/2026
- Header adattivo: sottotitolo logo e chip bonus compattati sotto 1100 px, profilo con ellissi sotto 620 px, testo logo nascosto sotto 480 px.
- Eliminato l'overflow orizzontale dell'header.

### v1.3.1 — 13/12/2026
- Badge header **✅ accessibili** con contatore live, aggiornato al cambio profilo.
- Click sul badge → filtro “Accessibili col mio titolo”.
- Stato zero e stile dedicato.

### v1.3 — 13/12/2026
- Distanze **stradali reali** (OSRM, profilo auto) da San Sperate per **tutti i 377 comuni sardi**.
- Tabella generata da script e iniettata identica in frontend e backend.
- Filtro “✅ Accessibili col mio titolo”, contatori su tutte le pillole, ordinamento ✅ → ⚠️ → ⛔.

### v1.3 (fix) — 13/12/2026
- Singolare/plurale corretto per i posti in lista (“1 posto” / “N posti”).

### v1.2 — 13/12/2026
- Motore di eleggibilità ✅⚠️⛔ basato su: diploma generico, indirizzo tecnico specifico, laurea.
- Guida al titolo con fonti giuridiche (DPR 253/1970 Tab. H, DPR 88/2010, CNPI, Consiglio di Stato, CCNL).
- Titolo IPSIA esatto: “Tecnico delle Industrie Elettriche ed Elettroniche — Meucci, Cagliari, 5 anni”.

### v1.1 — 13/12/2026
- Selettore multi-profilo con **19 titoli** (default IPSIA Meucci).
- Affinità, eleggibilità e piano di studio ricalcolati per profilo.

### v1.0 — 13/12/2026
- Prima PWA: timeline concorsi TI in Sardegna, Scudo contratti, ricerca, filtri, scheda strategica, checklist, `.ics`, quiz, analizzatore manuale, bonus ISEE, export/import.
- Aggiunto `WORKFLOW.md` con procedura di deploy.

---

## 🏗 Decisioni tecniche stabili

1. **Nessuna credenziale nel progetto.** La lettura dei bandi avviene da API/cataloghi pubblici. SPID/CIE serve solo all'utente per presentare la domanda sul portale.
2. **Una sola fonte primaria per volta.** inPA pubblico prima; concorsando solo se inPA fallisce o non restituisce item.
3. **Scudo server + client.** Il backend scarta e registra; il client riapplica le regole per difesa in profondità.
4. **Dati verificabili.** Ogni bando ha fonte ufficiale e, se disponibile, PDF. La baseline verificata resta disponibile offline.
5. **Distanze generate, non scritte a mano.** `scripts/build-distances.mjs` + `scripts/apply-distances.mjs`; correzioni coordinate in `COORD_OVERRIDE`.
6. **Zero dipendenze runtime.** Frontend in un solo file; backend ESM senza npm.
7. **Deploy = push.** Niente build; Vercel pubblica `index.html`, `api/` e `sw.js`.

---

## ⚠️ Limiti noti

- L'API pubblica inPA espone **titolo e descrizione breve**: requisiti di indirizzo del diploma e contratto possono richiedere la lettura del PDF ufficiale.
- Alcuni bandi riportano sedi regionali senza comune: la distanza usa la sede legale nota dell'ente (es. ARES → Cagliari) o la provincia.
- I concorsi nazionali multi-regione sono esclusi quando non hanno una sede sarda specifica (distanza non significativa).
- La disponibilità dell'API inPA non è documentata ufficialmente: se cambia, scatta il fallback concorsando.
- La tabella distanze è duplicata in `index.html` e `api/radar.js`: va rigenerata con gli script dopo modifiche.

---

## 🚀 Backlog / sviluppi futuri

### Priorità alta
- [ ] Arricchire i bandi inPA leggendo il **PDF/allegato** per estrarre requisito di studio e contratto con maggiore certezza.
- [ ] Notifiche push (Web Push) oltre ai promemoria locali.
- [ ] Filtro per provincia e per ente, oltre ai filtri attuali.
- [ ] Storico versioni dei bandi (variazioni di scadenza/posti).

### Priorità media
- [ ] Dettaglio bando con estratto del PDF e link diretti a domanda/graduatorie.
- [ ] Confronto multi-profilo (quali bandi cambiano stato passando da IPSIA a laurea).
- [ ] Esportazione calendario completa (tutti i bandi in un unico `.ics`).
- [ ] Tema chiaro opzionale.

### Priorità bassa / idee
- [ ] PWA installabile con prompt discreto (oggi nessun banner).
- [ ] Statistiche personali di preparazione (ore di studio, quiz, checklist).
- [ ] Integrazione con altri cataloghi pubblici regionali.
- [ ] Versione multilingua (IT/EN) per bandi con prove in inglese.

---

## ✅ Checklist di rilascio

1. Modificare `index.html` / `api/radar.js` / `sw.js`.
2. Se cambia il frontend: **incrementare `VERSION` in `sw.js`**.
3. Aggiornare `package.json` (version) e questo file (`DEVELOPMENT.md`).
4. Test locale:
   ```powershell
   npm run test:api
   npm run audit:api
   npm run dev:local   # http://localhost:4173
   ```
5. Verificare badge, filtri, Sync, Home, nessun errore console.
6. `git add -A && git commit -m "vX.Y.Z: ..." && git push`.
7. Controllare il deploy Vercel e l'API di produzione (`ok:true`, `sources`).
