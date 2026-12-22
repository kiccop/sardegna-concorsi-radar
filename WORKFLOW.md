# 🔄 Workflow di deploy e aggiornamento

## Link live
- **App (produzione):** https://sardegna-concorsi-radar.vercel.app
- **API radar:** https://sardegna-concorsi-radar.vercel.app/api/radar
- **Repository GitHub:** https://github.com/kiccop/sardegna-concorsi-radar
- **Dashboard Vercel:** https://vercel.com/cycling-projects/sardegna-concorsi-radar

## Come funziona il deploy automatico
Il progetto Vercel è **collegato al repository GitHub** (Git Integration attiva).
Questo significa:

| Azione | Risultato |
|---|---|
| Push su `main` | **Deploy di produzione automatico** su sardegna-concorsi-radar.vercel.app |
| Push su un branch / Pull Request | **Preview deployment** automatico (URL temporaneo di anteprima) |
| Ogni giorno alle 08:00 italiane | Il **Cron** (`0 7 * * *`) aggiorna i dati del radar |
| Ogni giorno alle 08:05 italiane | Il **Cron** `/api/notify` (`5 7 * * *`) invia l'email dei nuovi bandi TI (se configurata) |

Non serve più lanciare `vercel deploy` a mano: **basta un `git push`**.

## Aggiornare l'app (procedura standard, sempre valida)
Dalla cartella del progetto:

```powershell
cd C:\Users\kicco\Documents\lavoro\Idee\Concorsi\sardegna-concorsi-radar

# 1. Modifica i file (index.html, api/radar.js, ecc.)

# 2. Controlla cosa è cambiato
git status

# 3. Aggiungi e committa
git add -A
git commit -m "Descrizione breve della modifica"

# 4. Pubblica -> Vercel fa il deploy da solo in ~30 secondi
git push
```

Dopo il push, controlla lo stato del deploy:
```powershell
vercel ls                 # elenco deployment (l'ultimo è quello appena avviato)
vercel inspect <url>      # dettaglio di un deployment
```

## Anteprima locale prima di pubblicare
- **Solo frontend (baseline):** apri `index.html` nel browser — funziona anche offline.
- **Con API live:** `npm run dev:local` (server Node minimo su `http://localhost:4173`, senza dipendenze) oppure `vercel dev`.
- **Controllo API:** `npm run audit:api` stampa bandi attivi, duplicati, distanze e scarti per regola.

## Aggiornare i dati del radar
- I dati si aggiornano **da soli** ogni giorno (cron) e all'apertura dell'app se mancano dati locali o l'ultimo sync è >20h.
- Fonte primaria: **API pubblica inPA** (`/concorsi-smart/api/concorso-public-area/search-better`, `regioneId=14`, `status=["OPEN"]`) — **nessun SPID/CIE**. Fallback: catalogo pubblico concorsando.
- Per forzare un aggiornamento immediato dei dati: nell'app, sezione **Sync / +Nuovo → "Aggiorna ora (forza)"**.
- **Avvisi email nuovi concorsi** (`api/notify.js`): inviano un'email riepilogativa (profilo IPSIA) se il giorno prima è stato pubblicato su inPA almeno un nuovo bando TI che supera lo Scudo. Anteprima senza inviare: `/api/notify?dry=1` (es. `&dry=1&test=1` per un esempio). Variabili d'ambiente Vercel: `NOTIFY_EMAIL`, `RESEND_API_KEY` (o `BREVO_API_KEY`), `EMAIL_FROM` (o `BREVO_SENDER_EMAIL`), `CRON_SECRET`. Dettagli in `DEVELOPMENT.md`.
- Per aggiungere un bando manualmente: sezione **Sync → Analizzatore Manuale** (lo Scudo lo verifica prima di inserirlo).
- La **baseline verificata** è embedded in `index.html` e `api/radar.js`: se modifichi i bandi strutturali, aggiorna entrambi i file.
- Se cambi `index.html`, **incrementa `VERSION` in `sw.js`**: la navigazione è network-first, ma il bump forza la pulizia delle cache vecchie sui client già installati.

## Aggiornare la tabella distanze (tutti i 377 comuni)
La tabella è generata, non scritta a mano:

```powershell
node scripts/build-distances.mjs   # riscarica comuni+coordinate, ricalcola con OSRM -> scripts/distances.json
node scripts/apply-distances.mjs   # inietta la tabella in index.html e api/radar.js (identica nei due file)
node scripts/check-distances.mjs   # controllo rapido su comuni campione
```

- Sorgenti: `matteocontrini/comuni-json` (ISTAT) + `opendatasicilia/comuni-italiani` (coordinate) + routing **OSRM** (profilo auto).
- Le distanze sono **stradali reali** da San Sperate; in caso di routing assente/implausibile si usa la linea d'aria ×1.32 (marcate con `*` nell'app).
- Eventuali coordinate errate nel dataset si correggono in `COORD_OVERRIDE` dentro lo script (già fatto per Arzana).

## Note
- `.env.local` (token OIDC generato da Vercel) è **gitignored**: non va mai committato.
- Nessuna dipendenza npm esterna: il deploy non richiede build complesse.
- Piano Vercel **Hobby**: cron giornalieri (radar + notifica email).
