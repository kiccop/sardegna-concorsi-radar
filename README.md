# 📡 SardegnaConcorsi Radar

PWA professionale di monitoraggio dei **concorsi pubblici in Sardegna** (comunali, provinciali, regionali, enti e partecipate), con origine **San Sperate (SU)** e **Scudo di filtraggio ferreo: solo TEMPO INDETERMINATO** (incluso apprendistato professionalizzante ex lege).

**Multi-profilo:** selettore del titolo di studio con **21 profili** (diplomi professionali, tecnici, licei e lauree), inclusi i diplomi agrari: **IT Agrario (Perito Agrario)** e **IP Agrario (Servizi per l'Agricoltura e lo Sviluppo Rurale)**. Profilo principale predefinito: **IPSIA Industria e Artigianato "Meucci" (Cagliari), quinquennale**. Affinità, eleggibilità (requisiti di laurea/titolo specifico) e piano di studio si ricalcolano sul profilo scelto e restano salvati in locale. L'app è quindi utilizzabile da più persone.

---

## ✨ Funzionalità

| Area | Cosa fa |
|---|---|
| **Timeline & filtri** | Ordine cronologico per scadenza, semaforo d'urgenza (🔴 ≤7 gg, 🟢 >7 gg), ricerca istantanea, pillole con contatore: Tutti gli attivi · Entro 25 km · Sud Sardegna <60 km · Top Match profilo · ✅ Accessibili col mio titolo · Benchmark storici. In lista i ✅ vengono prima, poi ⚠️ e ⛔ |
| **Selettore profilo 🎓** | 21 titoli di studio (IPSIA Meucci default, ITIS, AFM/SIA, CAT, IT Agrario/Perito Agrario, IP Agrario, licei, lauree…). Affinità ed eleggibilità ricalcolate per profilo; i bandi non compatibili col titolo sono segnalati in rosso |
| **Motore di eleggibilità ✅⚠️⛔** | Per ogni bando e profilo: Accessibile (diploma generico), Verifica bando (indirizzo tecnico specifico / equipollenza Tabella H DPR 253/70 / esperienza), Non accessibile (laurea o titolo specifico). Include una **Guida al titolo** con fonti giuridiche (CNPI, Consiglio di Stato, DPR 253/1970, DPR 88/2010, CCNL, bandi reali) |
| **Badge ✅ accessibili** | Nell'header, accanto allo Scudo, il **contatore live dei bandi attivi accessibili col titolo selezionato**; si aggiorna al cambio profilo e con un click filtra la lista (pillola "Accessibili col mio titolo" attiva) |
| **Aggiornamento sicuro** | Pulsante **“Aggiorna ora (forza)”** nella sezione Sync: bypassa la cache CDN (`?refresh=1` → `Cache-Control: no-store`), cooldown di 60 s, esito con conteggi (attivi · accessibili · scarti). È solo **lettura di dati pubblici**: nessuna credenziale SPID/CIE viene chiesta, salvata o inviata |
| **Tasto Home ⌂** | Nell'header compare **⌂ Home** in tutte le sezioni diverse dalla lista (Strategia, Quiz, Sync): riporta subito alla timeline dei bandi |
| **Avvisi email nuovi concorsi** | Cron giornaliero `/api/notify` (08:05 italiane): se il giorno prima è stato pubblicato su inPA almeno un nuovo bando TI che supera lo Scudo, invia **una sola email riepilogativa** (via Resend o Brevo) con i bandi ✅ accessibili col titolo IPSIA in cima, poi ⚠️ e ⛔, link ufficiali e PDF. Nessuna email se non c'è nulla di nuovo; chiavi solo nelle variabili d'ambiente Vercel, mai nel sito |
| **Fasce chilometriche** | Distanza **stradale reale** (routing OSRM) e minuti d'auto da San Sperate per **tutti i 377 comuni della Sardegna**: F1 <15 km · F2 <30 km (Cagliari+hinterland) · F3 <60 km (Sud Sardegna) · F4 resto regione. Tabella generata da `scripts/build-distances.mjs` e mantenuta identica tra frontend e API |
| **Scudo trasparente** | Badge 🛡 nell'header + modale con il registro completo degli scarti (TD, PNRR a termine, Co.Co.Co., P.IVA, borse, mobilità/progressioni riservate), ognuno con motivo e fonte verificabile |
| **Scheda strategica** | KPI (km/min, contratto verificato, posti, affinità %, fonte ufficiale), paragrafo "Cosa Studiare / Come Prepararsi" calibrato sul profilo, checklist persistente con barra di progresso (localStorage) |
| **Calendario .ics** | Generazione al volo del file `.ics` con promemoria a **3 giorni** dalla scadenza (VTIMEZONE Europe/Rome) |
| **Quiz contestuale** | 3 domande per bando sulle materie dell'avviso, correzione istantanea + spiegazione normativa, statistiche persistenti |
| **Analizzatore manuale** | Incolli il testo grezzo di un avviso → Scudo lo verifica (blocca se viola), stima comune/distanza, genera checklist e piano di studio, aggiunge alla timeline |
| **Backup** | Export/Import JSON di tutti i progressi locali |
| **Bonus ISEE <20.000** | 17 misure nazionali e locali sarde verificate (2026), ognuna con spiegazione, guida passo-passo, fonte ufficiale e simulatore di accessibilità con il tuo ISEE |
| **PWA nativa** | Icona 512×512 generata via `<canvas>`, manifest via `Blob`, meta iOS, service worker offline. Nessun banner "Installa": UI pulita definitiva |

## 🏗 Architettura

```
sardegna-concorsi-radar/
├── index.html        # Frontend completo: HTML5 + CSS3 + Vanilla JS ES6+. ZERO dipendenze CDN.
├── api/radar.js      # Serverless Vercel (Node 20+ ESM, zero npm): API pubblica inPA + fallback
│                     #   catalogo concorsando, Scudo lato server, km, merge live+baseline.
├── api/notify.js     # Cron email nuovi concorsi: finestra UTC deterministica, email HTML via
│                     #   Resend/Brevo (chiavi solo in env Vercel), protetto da CRON_SECRET.
├── sw.js             # Service worker: navigazione network-first, asset cache-first, API network-first.
├── vercel.json       # Cron giornaliero + edge caching + header di sicurezza.
├── package.json      # "type": "module", engines node >=20, nessuna dipendenza.
├── DEVELOPMENT.md    # Registro sviluppi passati/futuri, decisioni tecniche, backlog.
└── README.md
```

### Frontend ultra-affidabile (zero pagine bianche)
- Nessun React/Babel/Tailwind via CDN: tutto è nel file, parte anche da `file://`.
- La **baseline verificata** è embedded: l'app è pienamente funzionante anche offline o se il backend è irraggiungibile.
- Layout desktop **split-view** (lista a sinistra, scheda a destra); sotto 920 px **bottom navigation** fissa a 4 schede (Lista · Strategia/Studio · Simulatore Quiz · Sync/+Nuovo) con `env(safe-area-inset-bottom)`.

### Backend & aggiornamento dati (mai perdere un concorso)
1. **Cron Vercel gratuito**: `0 7 * * *` → ogni giorno alle **08:00 italiane** (07:00 UTC; in ora legale CEST le 09:00 — il schedule richiesto è mantenuto).
2. `api/radar.js` interroga la **ricerca pubblica di inPA** (`concorsi-smart/api/concorso-public-area/search-better`, `regioneId=14`, stato `Aperto`) **senza SPID/CIE**: restituisce i bandi aperti in Sardegna con ente, sedi, scadenza, posti, descrizione e link al dettaglio ufficiale. Se inPA non risponde, usa come fallback il **catalogo pubblico concorsando** (`wp-json/filtribandi/v1/bandi/?regione=12399`).
3. Sono esclusi e conteggiati in `sources`: bandi **nazionali/multi-regione** senza una sede sarda specifica, categorie non pertinenti (mobilità interna, OIV, scelta sede, incarichi a professionisti) e sedi fuori Sardegna.
4. Lo **Scudo** viene applicato lato server (e ri-applicato lato client per difesa in profondità); ogni scarto è registrato con motivo e fonte.
5. I risultati live sono **fusi con la baseline verificata senza duplicati** (chiave: `concorso_id` inPA, fallback ente+scadenza normalizzati).
6. **Edge caching**: `Cache-Control: public, s-maxage=1800, stale-while-revalidate=3600`.
7. **Auto-sync client**: all'apertura (e al ritorno online/visibilità) sincronizza se non ci sono dati locali o se l'ultimo sync è più vecchio di **20 ore**. Gli item live sono persistiti in `localStorage`, quindi restano visibili anche dopo un reload o offline. Nella sezione Sync il pulsante **“Aggiorna ora (forza)”** richiede dati freschi al server (bypass cache, max 1 volta al minuto).
8. **Notifiche locali** opzionali: avvisi per le scadenze entro 3 giorni (una volta al giorno per bando).
9. **Notifica email nuovi concorsi** (`api/notify.js`, cron `5 7 * * *`): seleziona i bandi TI attivi con `dataPubblicazione` nel giorno UTC precedente (nessun database: finestra deterministica), calcola l'eleggibilità col profilo IPSIA e invia un'email riepilogativa con Resend o Brevo. Variabili d'ambiente Vercel: `NOTIFY_EMAIL`, `RESEND_API_KEY` (o `BREVO_API_KEY`), `EMAIL_FROM` (o `BREVO_SENDER_EMAIL`), `CRON_SECRET`. Senza chiavi l'endpoint resta inattivo e l'app mostra "Avvisi email non configurati". Dettagli in `DEVELOPMENT.md`.

## 🚀 Deploy in produzione (GitHub + Vercel)

```bash
# 1. Repo GitHub
cd sardegna-concorsi-radar
git init && git add . && git commit -m "SardegnaConcorsi Radar v1.0"
git branch -M main
git remote add origin https://github.com/<tuo-utente>/sardegna-concorsi-radar.git
git push -u origin main

# 2. Vercel
#    Dashboard → Add New → Project → importa il repo → Framework preset: "Other" → Deploy.
#    Nessuna variabile d'ambiente necessaria. Il cron in vercel.json si attiva da solo
#    (piano Hobby: 1 cron giornaliero incluso).
```

Verifica post-deploy:
- `https://<tuo-progetto>.vercel.app/` → l'app parte subito con la baseline.
- `https://<tuo-progetto>.vercel.app/api/radar` → JSON con `ok:true`, `sources`, `stats`, `items`, `shield.discarded`.
- Vercel Dashboard → Settings → Cron Jobs → deve comparire `/api/radar` alle 07:00 UTC.

Sviluppo locale con API: `npx vercel dev` (oppure apri `index.html` direttamente: funziona in modalità baseline).

## 🛡 Regole dello Scudo (non negoziabili)

**Passa**: assunzioni a tempo indeterminato (anche part-time), apprendistato professionalizzante.
**Scarta automaticamente**, con registro trasparente:
1. Mobilità ex art.30 D.Lgs 165/2001, progressioni verticali, scavalchi, comandi, selezioni riservate a personale già in servizio;
2. Tempo determinato / a termine (inclusi PNRR a termine, art.90 e art.110 TUEL, sostituzioni, stagionali);
3. Co.Co.Co., collaborazioni coordinate, P.IVA, incarichi autonomi/occasionali;
4. Borse di studio, assegni di ricerca, dottorati, tirocini/stage;
5. Procedure di **stabilizzazione** o riservate a lavoratori interni/categorie protette;
6. **Avvisi di prova / scorrimento di graduatorie** (non sono nuove candidature);
7. **Licenze e autorizzazioni** (es. licenze taxi): non sono assunzioni;
8. Testo senza contratto dichiarato → **non inserito automaticamente**: richiede verifica manuale confermata dall'utente.

## 📌 Stato al 22/12/2026 (live inPA + baseline)

**21 bandi attivi**, **6 accessibili col titolo IPSIA** (Palau, Trinità d'Agultu ×2, Quartucciu, Villanova Monteleone, Pula), **52 scarti** registrati con motivo. Benchmark storici: Decimoputzu (14 km), Cagliari informatici, Sant'Antioco. La lista live include anche bandi ⛔ non accessibili col diploma (laurea/AFAM) come benchmark di studio.

> ⚠️ **Disclaimer**: i dati della baseline sono stati verificati alla data indicata su fonti pubbliche (inPA, siti istituzionali, albo pretorio). Per ogni dettaglio vincolante fa **sempre** fede il bando ufficiale linkato in ogni scheda. Il radar è uno strumento di monitoraggio e studio, non una fonte sostitutiva.

## 🎁 Bonus ISEE < 20.000 €

Sezione dedicata con 17 misure (nazionali + locali sarde) verificate sulle fonti 2026: bonus sociale bollette, TARI, ADI, SFL, Carta Dedicata a Te, Carta Acquisti, Assegno Unico, Bonus Nuovi Nati, Bonus Nido, No Tax Area, Bonus Psicologo, Assegno Maternità Comuni, esenzione ticket, **Bonus Idrico Integrativo EGAS/Abbanoa**, **ERSU Sardegna**, contributi affitto/morosità, contributi PLUS/Comune. Ognuna con: spiegazione, importo, soglia, stato della finestra, guida passo-passo e link ufficiale. Il simulatore ISEE evidenzia cosa è accessibile con il tuo indicatore.
