/**
 * SardegnaConcorsi Radar — /api/radar
 * Serverless Function Vercel · Node.js 20+ ESM · zero dipendenze npm.
 *
 * Pipeline:
 *  1. Tenta l'API pubblica ufficiale inPA (portale.inpa.gov.it) con AbortController (timeout 7s).
 *     Nota: l'area bandi di portale.inpa.gov.it richiede autenticazione SPID/CIE; il tentativo
 *     viene comunque eseguito e il suo esito è riportato in `sources` per trasparenza.
 *  2. Fonte live strutturata verificata: endpoint JSON pubblico del catalogo bandi Sardegna
 *     (wp-json/filtribandi/v1/bandi/?regione=12399) che espone per ogni bando: ente, sede,
 *     descrizione integrale, data_fine, numero_posti, titolo_studio e — soprattutto —
 *     link_pagina_ufficiale (inPA) e link_bando (PDF ufficiale). Timeout 7s.
 *  3. Applica lato server lo SCUDO FERREO (solo tempo indeterminato / apprendistato
 *     professionalizzante) e il calcolo chilometrico da San Sperate.
 *  4. Fonde i risultati live con la baseline verificata SENZA duplicati
 *     (chiave: concorso_id inPA, fallback ente+scadenza normalizzati).
 *  5. Restituisce JSON pulito con edge caching s-maxage=1800, stale-while-revalidate=3600.
 *
 * Cron giornaliero (vercel.json): "0 7 * * *" = 07:00 UTC = 08:00 italiane (CET).
 */

const ORIGIN = "San Sperate (SU)";
const BASELINE_VERSION = "2026-12-13";
const FETCH_TIMEOUT_MS = 7000;

/* ---------------- Distanze stradali da San Sperate (km, min auto) ---------------- */
const DIST = {
  "san sperate":[0,0],"villasor":[6,8],"decimomannu":[8,10],"monastir":[9,12],"decimoputzu":[12,14],
  "sestu":[13,16],"serramanna":[12,14],"assemini":[15,18],"samassi":[16,18],"elmas":[17,19],
  "uta":[18,20],"ussana":[18,20],"vallermosa":[20,22],"monserrato":[21,23],"cagliari":[22,26],
  "selargius":[24,26],"quartucciu":[27,28],"dolianova":[28,30],"quartu sant'elena":[30,32],
  "sinnai":[30,33],"capoterra":[28,30],"senorbi":[30,32],"sanluri":[30,30],"villaspeciosa":[15,17],
  "serrenti":[20,22],"nuraminis":[15,17],"samatzai":[20,22],"guasila":[35,35],"mandas":[45,45],
  "villacidro":[35,38],"san gavino monreale":[36,36],"guspini":[46,45],"arbus":[52,50],"pula":[45,45],
  "sarroch":[40,40],"villa san pietro":[42,42],"carbonia":[68,58],"iglesias":[62,52],
  "sant'antioco":[82,70],"portoscuso":[75,62],"carloforte":[95,85],"oristano":[88,65],
  "marrubiu":[80,60],"cabras":[95,72],"cuglieri":[120,95],"narbolia":[100,78],"nuoro":[160,115],
  "ollolai":[175,130],"desulo":[150,120],"elini":[120,100],"barisardo":[115,95],"tortoli":[120,100],
  "lanusei":[115,95],"muravera":[65,60],"san vito":[60,55],"gesico":[45,45],"barumini":[55,50],
  "isili":[70,60],"sassari":[195,130],"alghero":[225,150],"osilo":[205,140],"ittiri":[210,140],
  "bessude":[215,145],"olbia":[255,160],"palau":[265,170],"trinita d'agultu e vignola":[240,160],
  "budoni":[240,155],"tempio pausania":[240,160],"oschiri":[220,145],"bonorva":[150,105],
  "macomer":[130,90],"abbasanta":[110,80],"ghilarza":[105,78],"laconi":[90,75],"aritzo":[120,100],
  "sorgono":[110,95],"tonara":[125,105],"donori":[30,32],"soleminis":[25,27],"serdiana":[25,27],
  "nurri":[60,55],"orroli":[55,50],"genoni":[60,55],"lunamatrona":[40,38],"villamar":[45,42],
  "segariu":[35,33],"furtei":[30,30],"tuili":[45,43],"gesturi":[50,48],"las plassas":[52,48],
  "villanovafranca":[40,38],"pauli arbarei":[42,40],"sant'anna arresi":[80,68],"perfugas":[210,140]
};
const PROV_FALLBACK = { CA:[25,28], SU:[60,55], OR:[90,70], NU:[150,110], SS:[200,135], OT:[250,160], OG:[115,95] };
const fasciaOf = km => (km < 15 ? 1 : km < 30 ? 2 : km < 60 ? 3 : 4);
const stripAcc = s => String(s || "").toLowerCase().replace(/[’]/g, "'").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const DIST_N = {}; for (const k in DIST) DIST_N[stripAcc(k)] = DIST[k];

function findComune(text) {
  if (!text) return null;
  const t = " " + stripAcc(text) + " ";
  const names = Object.keys(DIST_N).sort((a, b) => b.length - a.length);
  for (const n of names) {
    if (n === "san sperate") continue;
    if (t.includes(" " + n + " ") || t.includes(" " + n + ",") || t.includes(" " + n + ")") ||
        t.includes("di " + n + " ") || t.includes("comune di " + n)) return n;
  }
  return null;
}
function distanceFor(comune, prov) {
  const c = stripAcc(comune || "");
  if (DIST_N[c]) { const [km, min] = DIST_N[c]; return { km, min, fascia: fasciaOf(km), stima: false }; }
  const p = String(prov || "").toUpperCase().match(/\b(CA|SU|OR|NU|SS|OT|OG)\b/);
  if (p) { const [km, min] = PROV_FALLBACK[p[1]]; return { km, min, fascia: fasciaOf(km), stima: true }; }
  return { km: 120, min: 90, fascia: 4, stima: true };
}

/* ---------------- SCUDO DI FILTRAGGIO FERREO (lato server) ---------------- */
const SHIELD_RULES = [
  { id:"mobilita", re:/mobilit[àa]|passaggio diretto|art\.?\s*30\s*(del|d\.?lgs)|progressione verticale|scavalco|comando\b|riservat[ao]\s+(a[l]?\s+)?(personale|dipendenti|docenti|interni)|personale\s+(gi[àa]\s+)?in servizio|riservata\s+al\s+personale|essere\s+(in servizio|dipendente|docente)|docenti\s+a\s+tempo\s+indeterminato|gi[àa]\s+in servizio/i,
    label:"Mobilità / riservata a dipendenti PA", why:"Riservata a chi è già dipendente PA: non accessibile dall'esterno." },
  { id:"td", re:/tempo\s+determinato|a\s+termine|contratto\s+di\s+(lavoro\s+)?durata|della\s+durata\s+di\s+\d+\s*(mesi|anno|anni)|\d+\s*mesi\s*(prorogabil|salvo)|art\.?\s*(90|110)\s*(del|d\.?lgs|tuel)|sostituzione\s+(di\s+)?personale|stagionale|supplenza|incarico\s+a\s+tempo/i,
    label:"Tempo Determinato / a termine", why:"Contratto a termine (TD, PNRR a termine, art.90/110 TUEL, sostituzioni): viola il requisito di stabilità." },
  { id:"cococo", re:/co\.?co\.?co\.?|collaborazione\s+coordinata|partita\s+iva|lavoro\s+autonomo|prestazione\s+occasionale|incarico\s+professionale|libero\s+professionista/i,
    label:"Co.Co.Co. / P.IVA / incarico", why:"Non è lavoro subordinato stabile: collaborazione, partita IVA o incarico autonomo." },
  { id:"borsa", re:/borsa\s+di\s+studio|assegno\s+di\s+ricerca|dottorato|tirocinio|stage\b|percorso\s+formativo\s+non\s+lavorativo/i,
    label:"Borsa / tirocinio / ricerca", why:"Borsa di studio, assegno di ricerca o tirocinio: non è assunzione." }
];
function shieldCheck(text) {
  let t = String(text || "");
  // normalizza le varianti reali dei bandi: "tempo pieno e indeterminato", "tempo indeterminato e pieno", ecc.
  t = t.replace(/tempo\s+(pieno|parziale)\s+(e|ed)\s+indeterminato/gi, "tempo indeterminato")
       .replace(/tempo\s+indeterminato\s+(e|ed)\s+(pieno|parziale)/gi, "tempo indeterminato");
  for (const r of SHIELD_RULES) if (r.re.test(t)) return { pass:false, rule:r.id, label:r.label, why:r.why };
  if (/tempo\s+indeterminato|apprendistato\s+professionalizzante/i.test(t))
    return { pass:true, rule:"ti", label:"Tempo Indeterminato ✓", why:"Contratto stabile verificato sul testo del bando." };
  return { pass:false, rule:"verify", label:"Contratto non specificato", why:"Il testo non dichiara il tipo di contratto: escluso in attesa di verifica manuale del bando.", verify:true };
}

/* ---------------- Baseline verificata (fonti consultate il 13/12/2026) ---------------- */
const BASELINE = [
  { id:"ca-gpg-2026", ente:"Comune di Cagliari", titolo:"8 Guardie Particolari Giurate Armate — Area Operatori Esperti",
    comune:"cagliari", prov:"CA", contratto:"Tempo pieno e indeterminato", posti:8, scadenza:"2026-12-18T12:00",
    titoloStudio:"Licenza media + qualifica professionale inerente al profilo",
    inpaId:"1a3c43e8edf5420a89f789ff3d1cd5f4",
    fonte:"https://www.inpa.gov.it/bandi-e-avvisi/dettaglio-bando-avviso/?concorso_id=1a3c43e8edf5420a89f789ff3d1cd5f4",
    pdf:"https://portale.inpa.gov.it/api/media/eab75328-805e-4368-8b0b-301e4c413ee9",
    subjects:["gpg","amm","info"], affinita:45 },
  { id:"palau-istr-2026", ente:"Comune di Palau", titolo:"1 Istruttore Amministrativo — servizi bibliotecari e pubblica istruzione",
    comune:"palau", prov:"SS", contratto:"Tempo pieno e indeterminato", posti:1, scadenza:"2026-12-24T23:59",
    titoloStudio:"Diploma di istruzione secondaria di secondo grado",
    inpaId:"74c66aa884664059b005b44574bb438c",
    fonte:"https://www.inpa.gov.it/bandi-e-avvisi/dettaglio-bando-avviso/?concorso_id=74c66aa884664059b005b44574bb438c",
    pdf:"", subjects:["amm","info"], affinita:72 },
  { id:"trinita-amm-2027", ente:"Comune di Trinità d'Agultu e Vignola", titolo:"1 Istruttore Amministrativo — Area degli Istruttori",
    comune:"trinità d'agultu e vignola", prov:"SS", contratto:"Tempo pieno e indeterminato", posti:1, scadenza:"2027-01-03T23:59",
    titoloStudio:"Diploma di istruzione secondaria di secondo grado",
    inpaId:"d6d113573a5e49858e0ef834ff065e5a",
    fonte:"https://www.inpa.gov.it/bandi-e-avvisi/dettaglio-bando-avviso/?concorso_id=d6d113573a5e49858e0ef834ff065e5a",
    pdf:"", subjects:["amm","cont","info"], affinita:75 },
  { id:"trinita-vig-2027", ente:"Comune di Trinità d'Agultu e Vignola", titolo:"1 Istruttore di Vigilanza — Agente di Polizia Locale",
    comune:"trinità d'agultu e vignola", prov:"SS", contratto:"Tempo pieno e indeterminato", posti:1, scadenza:"2027-01-03T23:59",
    titoloStudio:"Diploma quinquennale che consenta accesso all'università",
    inpaId:"a82700cde2e74c0cbcafe8423abfc8a6",
    fonte:"https://www.inpa.gov.it/bandi-e-avvisi/dettaglio-bando-avviso/?concorso_id=a82700cde2e74c0cbcafe8423abfc8a6",
    pdf:"", subjects:["vig","amm"], affinita:62 },
  { id:"cip-ss-rag-2027", ente:"Consorzio Industriale Provinciale di Sassari", titolo:"1 Impiegato Ragioniere — Cat. B2",
    comune:"sassari", prov:"SS", contratto:"Tempo pieno e indeterminato", posti:1, scadenza:"2027-01-03T13:00",
    titoloStudio:"Diploma AFM / SIA o Ragioniere e Perito Commerciale",
    inpaId:"", fonte:"https://www.cipsassari.it/albo-pretorio/atti-in-pubblicazione/?action=visatto&id=55873",
    pdf:"", subjects:["cont","amm"], affinita:35 },
  { id:"olbia-funz-2026", ente:"Comune di Olbia", titolo:"1 Funzionario Amministrativo-Contabile — Area Funzionari/EQ (riserva L.68/99)",
    comune:"olbia", prov:"SS", contratto:"Tempo pieno e indeterminato", posti:1, scadenza:"2026-12-31T23:59",
    titoloStudio:"LAUREA (classe prevista dal bando)",
    inpaId:"", fonte:"https://servizi.comune.olbia.ot.it/L190/sezione/show/753974?idSezione=68",
    pdf:"", subjects:["amm","cont"], affinita:15 },
  { id:"decimoputzu-2026", ente:"Comune di Decimoputzu", titolo:"2 Istruttori Amministrativo Contabile — Area Istruttori",
    comune:"decimoputzu", prov:"SU", contratto:"Tempo pieno e indeterminato", posti:2, scadenza:"2026-11-30T23:59",
    titoloStudio:"Diploma quinquennale", storico:true, statoNota:"Chiuso il 30/11/2026 · preselezione 04/12/2026",
    inpaId:"105a7fc0637747f29c18a51da6fde90b",
    fonte:"https://www.inpa.gov.it/bandi-e-avvisi/dettaglio-bando-avviso?concorso_id=105a7fc0637747f29c18a51da6fde90b",
    pdf:"", subjects:["amm","cont","info"], affinita:88 },
  { id:"ca-info-2026", ente:"Comune di Cagliari", titolo:"7 posti: Istruttori e Funzionari Informatici",
    comune:"cagliari", prov:"CA", contratto:"Tempo pieno e indeterminato", posti:7, scadenza:"2026-08-12T23:59",
    titoloStudio:"Diploma (istruttori) / Laurea (funzionari)", storico:true,
    statoNota:"Termini chiusi · prove in corso (210/109 ammessi ad agosto 2026)",
    inpaId:"", fonte:"https://www.concorsando.it/blog/concorso-comune-cagliari-istruttori-e-funzionari-informatici-2026/",
    pdf:"", subjects:["info","amm"], affinita:95 },
  { id:"santantioco-2026", ente:"Comune di Sant'Antioco", titolo:"5 Istruttori Amministrativo Contabili — Area Istruttori",
    comune:"sant'antioco", prov:"SU", contratto:"Tempo pieno e indeterminato", posti:5, scadenza:"2026-08-28T23:59",
    titoloStudio:"Diploma di scuola secondaria di secondo grado", storico:true,
    statoNota:"Chiuso il 28/08/2026 · assunzioni scaglionate 2026-2028",
    inpaId:"", fonte:"https://www.concorsando.it/blog/concorso-comune-santantioco-istruttori-amministrativi-2026/",
    pdf:"", subjects:["amm","cont"], affinita:80 }
];

/* ---------------- util ---------------- */
const norm = s => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const profileSig = t => { const m = String(t || "").toLowerCase().match(/amministrativ|contabil|vigilanza|polizia|guardi|giurat|ragionier|informatic|tecnic|dirigente|assistente|collaboratore|funzionario|operatore|docente|tecnologo|bibliotec/); return m ? m[0] : ""; };
const stripHtml = s => String(s || "").replace(/<!--[\s\S]*?-->/g, " ").replace(/<[^>]+>/g, " ").replace(/&#0?39;/g, "'").replace(/&quot;/g, '"').replace(/&agrave;/g, "à").replace(/&egrave;/g, "è").replace(/&igrave;/g, "ì").replace(/&ograve;/g, "ò").replace(/&ugrave;/g, "ù").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

async function fetchWithTimeout(url, ms = FETCH_TIMEOUT_MS) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { "User-Agent": "SardegnaConcorsiRadar/1.0 (+serverless; public data)", "Accept": "application/json, text/html" }
    });
    return res;
  } finally {
    clearTimeout(timer);
  }
}

function detectSubjects(text) {
  const t = String(text || "").toLowerCase();
  const s = [];
  if (/informatic|tecnolog|digital|sistemi informativi|database|reti/.test(t)) s.push("info");
  if (/amministrativ|istruttore|procedimento|enti locali|segret|protocollo|demograf/.test(t)) s.push("amm");
  if (/contabil|ragionier|bilancio|tribut|finanziar|econom/.test(t)) s.push("cont");
  if (/vigilanza|polizia locale|polizia municipale|agente/.test(t)) s.push("vig");
  if (/guardia|giurata|pubblica sicurezza|tulps/.test(t)) s.push("gpg");
  if (!s.length) s.push("amm", "info");
  return [...new Set(s)];
}
function affinityFor(titolo, titoloStudio) {
  const t = (titolo + " " + (titoloStudio || "")).toLowerCase();
  let a = 50;
  if (/informatic/.test(t)) a = 92;
  else if (/amministrativ/.test(t) && /contabil/.test(t)) a = 85;
  else if (/amministrativ/.test(t)) a = 74;
  else if (/contabil|ragionier/.test(t)) a = 60;
  else if (/vigilanza|polizia locale/.test(t)) a = 62;
  else if (/guardia|giurata/.test(t)) a = 45;
  else if (/tecnic/.test(t)) a = 55;
  if (/laurea|dirigente|funzionario/.test(t) && !/informatic/.test(t))
    a = Math.min(a, /laurea/.test(String(titoloStudio || "").toLowerCase()) ? 20 : 40);
  return a;
}
function inpaIdFrom(url) {
  const m = String(url || "").match(/concorso_id=([a-f0-9]{20,})/i);
  return m ? m[1] : "";
}

/* ---------------- handler ---------------- */
export default async function handler(req, res) {
  if (req.method && req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const t0 = Date.now();
  const sources = [];
  const discarded = [];
  let liveItems = [];

  // 1) API pubblica ufficiale inPA (tentativo documentato; l'area bandi richiede SPID/CIE)
  // 2) Fonte live strutturata con link ufficiali inPA per ogni bando (Sardegna, regione=12399)
  const [inpaRes, catRes] = await Promise.allSettled([
    fetchWithTimeout("https://portale.inpa.gov.it/api/pub/bandi?regione=Sardegna").then(async r => ({ status: r.status, body: await r.text() })),
    fetchWithTimeout("https://www.concorsando.it/blog/wp-json/filtribandi/v1/bandi/?regione=12399").then(async r => {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    })
  ]);

  if (inpaRes.status === "fulfilled") {
    const v = inpaRes.value;
    let parsed = null;
    try { parsed = JSON.parse(v.body); } catch { /* non JSON */ }
    const usable = v.status === 200 && parsed && (Array.isArray(parsed) || Array.isArray(parsed.bandi));
    sources.push({ name: "inPA API pubblica (portale.inpa.gov.it)", status: v.status, usable,
      note: usable ? "OK" : "Endpoint bandi ad accesso autenticato (SPID/CIE): si usa il catalogo strutturato con link ufficiali inPA." });
    if (usable) {
      const arr = Array.isArray(parsed) ? parsed : parsed.bandi;
      arr.forEach(b => { /* eventuale mapping diretto se un giorno l'API diventa pubblica */ });
    }
  } else {
    sources.push({ name: "inPA API pubblica (portale.inpa.gov.it)", status: "timeout/errore", usable: false, note: String(inpaRes.reason).slice(0, 120) });
  }

  if (catRes.status === "fulfilled" && catRes.value && Array.isArray(catRes.value.bandi)) {
    const bandi = catRes.value.bandi;
    sources.push({ name: "Catalogo bandi Sardegna (JSON pubblico, link ufficiali inPA per bando)", status: 200, usable: true, count: bandi.length });
    const now = Date.now();
    for (const b of bandi) {
      const desc = stripHtml(b.descrizione);
      const fullText = (b.titolo || "") + " " + desc;
      const verdict = shieldCheck(fullText);
      const fonte = b.link_pagina_ufficiale || b.link_bando || b.link_guida_partecipazione || "";
      if (!verdict.pass) {
        discarded.push({ ente: stripHtml(b.ente) || "Ente", titolo: stripHtml(b.titolo) || "Bando", rule: verdict.rule, label: verdict.label, why: verdict.why, fonte, data: new Date().toISOString().slice(0, 10) });
        continue;
      }
      const scad = String(b.data_fine || "").replace(" ", "T");
      const expired = scad && new Date(scad).getTime() < now;
      const comune = findComune((b.ente || "") + " " + (b.sede || "") + " " + (b.titolo || ""));
      const prov = String(b.provincia || "").match(/\((CA|SU|OR|NU|SS|OT|OG)\)/)?.[1] || "";
      const d = distanceFor(comune, prov);
      liveItems.push({
        id: "live-" + b.id, live: true, verifiedLive: true,
        ente: stripHtml(b.ente) || "Ente", titolo: stripHtml(b.titolo) || "Bando",
        comune: comune || "", prov,
        contratto: /apprendistato/i.test(fullText) ? "Apprendistato professionalizzante (TI)" : "Tempo indeterminato",
        posti: b.numero_posti || null,
        scadenza: scad || new Date(now + 30 * 86400000).toISOString(),
        titoloStudio: b.titolo_studio || "Vedi bando",
        inpaId: inpaIdFrom(b.link_pagina_ufficiale),
        fonte, pdf: b.link_bando || "",
        subjects: detectSubjects(fullText),
        affinita: affinityFor(b.titolo || "", b.titolo_studio || ""),
        km: d.km, min: d.min, fascia: d.fascia, stima: d.stima,
        storico: !!expired,
        statoNota: expired ? "Scaduto il " + new Date(scad).toLocaleDateString("it-IT") + " (rilevato dal live sync)" : undefined
      });
    }
  } else {
    sources.push({ name: "Catalogo bandi Sardegna (JSON pubblico)", status: "errore", usable: false,
      note: catRes.status === "rejected" ? String(catRes.reason).slice(0, 120) : "Risposta non valida" });
  }

  // 3) Merge baseline + live senza duplicati (doppia chiave: inPA id, poi ente+scadenza)
  const out = [];
  const byInpa = new Map(), byED = new Map();
  const edKey = it => norm(it.ente) + "|" + String(it.scadenza).slice(0, 10) + "|" + profileSig(it.titolo);
  const upsert = (it, isLive) => {
    if (!isLive) {
      const c = { ...it };
      out.push(c);
      if (c.inpaId) byInpa.set(c.inpaId, c);
      byED.set(edKey(c), c);
      return false;
    }
    const ex = (it.inpaId && byInpa.get(it.inpaId)) || byED.get(edKey(it));
    if (ex) {
      ex.scadenza = it.scadenza; ex.posti = it.posti ?? ex.posti;
      ex.fonte = it.fonte || ex.fonte; ex.pdf = it.pdf || ex.pdf;
      ex.live = true; ex.verifiedLive = true;
      ex.storico = ex.storico || it.storico;
      if (it.inpaId) { ex.inpaId = it.inpaId; byInpa.set(it.inpaId, ex); }
      return true;
    }
    const c = { ...it };
    out.push(c);
    if (c.inpaId) byInpa.set(c.inpaId, c);
    byED.set(edKey(c), c);
    return false;
  };
  for (const it of BASELINE) upsert({ ...it, live: false }, false);
  let merged = 0;
  for (const it of liveItems) if (upsert(it, true)) merged++;
  const items = out.map(it => {
    if (it.km == null) {
      const d = distanceFor(it.comune, it.prov);
      return { ...it, km: d.km, min: d.min, fascia: d.fascia, stima: d.stima };
    }
    return it;
  });

  res.setHeader("Cache-Control", "public, s-maxage=1800, stale-while-revalidate=3600");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("X-Radar-Baseline", BASELINE_VERSION);
  return res.status(200).json({
    ok: true,
    generatedAt: new Date().toISOString(),
    baselineVersion: BASELINE_VERSION,
    origin: ORIGIN,
    elapsedMs: Date.now() - t0,
    sources,
    stats: {
      baseline: BASELINE.length,
      liveParsed: liveItems.length,
      mergedWithBaseline: merged,
      total: items.length,
      active: items.filter(i => !i.storico && new Date(i.scadenza).getTime() >= Date.now()).length,
      discarded: discarded.length
    },
    items,
    shield: { rules: SHIELD_RULES.map(r => ({ id: r.id, label: r.label })), discarded }
  });
}
