# 📓 Sviluppo — SardegnaConcorsi Radar

Registro unico degli sviluppi **passati e futuri** del progetto.
Ogni rilascio va annotato qui (in alto i più recenti) e ogni idea futura va nella sezione **Backlog**.

- **Produzione:** https://sardegna-concorsi-radar.vercel.app
- **Repository:** https://github.com/kiccop/sardegna-concorsi-radar
- **Stack:** `index.html` (PWA vanilla JS, zero dipendenze) + `api/radar.js` (Vercel serverless, Node 20+) + `sw.js`
- **Deploy:** push su `main` → Vercel Git Integration (produzione automatica)

---

## 📌 Stato attuale — v1.6.0 (22/12/2026)

- **Profili agrari**: aggiunti **IT Agrario (Perito Agrario)** e **IP Agrario (Servizi per l'Agricoltura e lo Sviluppo Rurale)** → 21 profili totali. Nuova famiglia di eleggibilità `agrario` (titoli/requisiti agrari, agronomici, forestali, zootecnici, agricoli) e riconoscimento del requisito "diploma agrario/perito agrario" in `guessTitoloStudio`.
- **Avvisi email nuovi concorsi** (`api/notify.js`, cron `5 7 * * *`): rileva i bandi TI pubblicati su inPA nel giorno UTC precedente, li classifica col profilo IPSIA e invia **una sola email riepilogativa** via Resend o Brevo. Inattivo finché non vengono impostate le env vars su Vercel.
- Endpoint di anteprima senza invio: `/api/notify?dry=1` (oppure `&test=1`, `&date=YYYY-MM-DD`, `&days=N`).
- I bandi inPA includono ora il campo `pubblicato` (`dataPubblicazione`); `/api/radar` espone `email: { configured, provider }` e il pannello Sync mostra se gli avvisi sono attivi.
- **Bonus ISEE**: le guide sono statiche nell'app, non esiste un feed live affidabile dei nuovi bonus → nessuna email automatica per i bonus (vedi Backlog).

- Fonte primaria: **API pubblica inPA** (`concorso-public-area/search-better`, `regioneId=14`, `status=OPEN`) **senza SPID/CIE**.
- Fallback: catalogo pubblico concorsando (`filtribandi/v1/bandi/?regione=12399`).
- 21 bandi attivi rilevati, 6 accessibili col profilo IPSIA, 52 scarti motivati (dati al 22/12/2026).
- Aggiornamento: cron Vercel `0 7 * * *` + auto-sync all'apertura (se mancano dati o ultimo sync > 20h) + pulsante **“Aggiorna ora (forza)”** con bypass cache CDN e cooldown 60 s.
- Pulsante **⌂ Home** nell'header su tutte le sezioni diverse dalla lista.
- Persistenza locale dei bandi live (`localStorage: scr.items.v1`).
- Service worker: navigazione **network-first**, API network-first, asset cache-first.

---

## 🕓 Cronologia rilasci

### v1.6.0 — 22/12/2026
- Aggiunti due profili agrari al selettore (ora **21 profili**):
  - `agrario` — **Istituto Tecnico Agrario** (Agraria, Agroalimentare e Agroindustria / Perito Agrario), gruppo "Diplomi tecnici";
  - `agrario-ip` — **Istituto Professionale Agrario** (Servizi per l'Agricoltura e lo Sviluppo Rurale), gruppo "Diplomi professionali".
- Nuova famiglia `FAMILIES.agrario` (Agrario/Ambiente); `detectFamily` riconosce i titoli con agrar/agronom/forestal/zootecnic/agricol prima della famiglia `tecnico`.
- Motore eleggibilità: per i bandi agrari con requisito esplicito → ITAA ✅, IPAA ✅ (⚠️ se il bando chiede specificamente il "perito agrario"), laurea ✅, altri diplomi ⛔; se il testo sintetico non dichiara l'indirizzo → agrari ✅, altri diplomi ⚠️ "Verifica indirizzo tecnico".
- `api/radar.js`: `guessTitoloStudio` riconosce "Diploma agrario (perito agrario/agrotecnico)"; `affinityFor` assegna 60 ai profili agrari.
- `api/notify.js`: parità di classificazione agraria per il profilo IPSIA (⛔ se richiesto indirizzo agrario, ⚠️ se generico).
- `sw.js` → `sc-radar-v5`; `package.json` → `1.6.0`.

### v1.5.0 — 22/12/2026
- Nuovo `api/notify.js` + cron Vercel `5 7 * * *` (08:05 italiane): email giornaliera sui nuovi bandi TI.
- Refactoring `api/radar.js`: esportata `buildRadar()` (riusata da radar e notify) e `emailStatus()`; aggiunto campo `pubblicato` agli item inPA (e propagato nel merge con la baseline); `/api/radar` restituisce `email`.
- Selezione nuovi bandi **senza database**: finestra deterministica sul giorno UTC precedente basata su `dataPubblicazione` (nessun duplicato tra giorni, nessun email se il giorno è vuoto).
- Email HTML + testo: badge ✅/⚠️/⛔, ente, comune/km, posti, scadenza, link bando ufficiale + PDF, CTA al Radar.
- Provider supportati: **Resend** (`RESEND_API_KEY`, `EMAIL_FROM` opzionale) e **Brevo** (`BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, `BREVO_SENDER_NAME`). Invio solo se `CRON_SECRET` è configurato e la richiesta arriva con `Authorization: Bearer <secret>` (i cron Vercel lo inviano da soli). `NOTIFY_EMAIL` = destinatario unico.
- Pannello Sync: riga "📧 Avvisi email nuovi concorsi" (attivi/non configurati) + nota sul cron 08:05; `S.meta.lastEmail` persistito.
- `scripts/dev-server.mjs`: aggiunto `/api/notify`. `sw.js` → `sc-radar-v4`.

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

## 📧 Attivare gli avvisi email (Vercel → Project → Settings → Environment Variables, Production)

| Variabile | Obbligatoria | Significato |
|---|---|---|
| `NOTIFY_EMAIL` | sì | destinatario unico delle email (solo per uso personale: nessun dato raccolto dal sito) |
| `RESEND_API_KEY` | sì (Resend) | chiave API Resend; mittente di default `SardegnaConcorsi Radar <onboarding@resend.dev>` (funziona solo verso l'email dell'account Resend finché non verifichi un dominio) |
| `EMAIL_FROM` | no | mittente personalizzato per Resend, es. `Radar Concorsi <avvisi@tuodominio.it>` |
| `BREVO_API_KEY` | sì (Brevo) | alternativa a Resend (300 email/giorno gratis) |
| `BREVO_SENDER_EMAIL` | sì (Brevo) | email mittente verificata in Brevo (se omessa usa `NOTIFY_EMAIL`, che va comunque verificata come sender) |
| `BREVO_SENDER_NAME` | no | nome mittente Brevo (default `SardegnaConcorsi Radar`) |
| `CRON_SECRET` | sì | segreto lungo e casuale; protegge `/api/notify` e viene inviato automaticamente da Vercel Cron come `Authorization: Bearer` |

Dopo aver salvato le variabili serve un **redeploy** (nuovo commit o Redeploy da dashboard) perché i cron e le funzioni le leggano. Dopo il deploy: `GET /api/notify?dry=1` mostra l'anteprima del giorno precedente; `GET /api/notify?dry=1&test=1` mostra un esempio con gli ultimi bandi attivi; per inviare subito una prova: `GET /api/notify?test=1` con header `Authorization: Bearer $CRON_SECRET` (invia una sola email di test).
Le chiavi restano solo su Vercel: non sono mai esposte nel frontend, nel repository o nei log.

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
- [ ] Iscrizioni email pubbliche (multi-utente): form nel sito, doppia conferma, link di disiscrizione, database KV (Upstash/Vercel KV) e privacy policy. Oggi l'email è a destinatario unico (`NOTIFY_EMAIL`).
- [ ] Avviso email anche per i **nuovi bonus ISEE**: serve una fonte dati affidabile oppure un trigger manuale protetto da chiamare quando aggiorniamo la guida bonus (i bonus attuali sono statici in `index.html`).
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
