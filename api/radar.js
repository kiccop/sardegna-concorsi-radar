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
  "abbasanta":[112,88],"aggius":[233,188],"aglientu":[262,216],"aidomaggiore":[122,100],"ala dei sardi":[197,164],
  "albagiara":[57,62],"ales":[61,58],"alghero":[187,183],"allai":[95,84],"anela":[164,135],"arborea":[73,64],
  "arbus":[47,50],"ardara":[177,147],"ardauli":[125,104],"aritzo":[92,85],"armungia":[57,63],"arzachena":[273,228],
  "arzana":[136,123],"assemini":[10,12],"assolo":[64,69],"asuni":[81,78],"atzara":[96,90],"austis":[109,105],
  "badesi":[232,189],"ballao":[52,51],"banari":[179,144],"baradili":[49,52],"baratili san pietro":[92,74],
  "baressa":[50,55],"bari sardo":[123,120],"barrali":[20,20],"barumini":[46,49],"bauladu":[93,71],"baunei":[147,141],
  "belvi":[94,89],"benetutti":[173,142],"berchidda":[211,171],"bessude":[168,135],"bidoni":[124,102],
  "birori":[128,100],"bitti":[197,168],"bolotana":[146,118],"bonarcado":[102,82],"bonnanaro":[167,132],
  "bono":[161,131],"bonorva":[149,116],"boroneddu":[116,92],"borore":[122,96],"bortigali":[131,103],
  "bortigiadas":[228,183],"borutta":[165,131],"bosa":[144,130],"bottidda":[159,129],"budduso":[188,155],
  "budoni":[223,188],"buggerru":[78,81],"bultei":[168,137],"bulzi":[217,176],"burcei":[54,61],"burgos":[162,133],
  "busachi":[113,97],"cabras":[89,75],"cagliari":[20,22],"calangianus":[241,198],"calasetta":[85,96],
  "capoterra":[35,33],"carbonia":[59,63],"cardedu":[117,115],"cargeghe":[187,151],"carloforte":[78,98],
  "castelsardo":[238,194],"castiadas":[66,63],"cheremule":[160,129],"chiaramonti":[198,158],"codrongianos":[181,144],
  "collinas":[44,39],"cossoine":[153,120],"cuglieri":[123,106],"curcuris":[58,54],"decimomannu":[7,9],
  "decimoputzu":[14,17],"desulo":[107,103],"dolianova":[18,20],"domus de maria":[68,68],"domusnovas":[36,38],
  "donori":[17,17],"dorgali":[198,170],"dualchi":[130,103],"elini":[135,124],"elmas":[14,16],"erula":[211,177],
  "escalaplano":[62,62],"escolca":[46,44],"esporlatu":[158,132],"esterzili":[80,72],"florinas":[182,144],
  "fluminimaggiore":[68,69],"flussio":[136,119],"fonni":[131,131],"fordongianus":[101,85],"furtei":[29,31],
  "gadoni":[87,81],"gairo":[123,110],"galtelli":[191,163],"gavoi":[138,132],"genoni":[66,63],"genuri":[54,60],
  "gergei":[48,47],"gesico":[36,37],"gesturi":[52,55],"ghilarza":[113,90],"giave":[154,124],"giba":[59,60],
  "girasole":[136,129],"golfo aranci":[264,217],"goni":[44,44],"gonnesa":[54,53],"gonnoscodina":[52,48],
  "gonnosfanadiga":[38,40],"gonnosno":[54,58],"gonnostramatza":[49,45],"guamaggiore":[30,32],"guasila":[27,28],
  "guspini":[44,47],"iglesias":[46,48],"ilbono":[129,125],"illorai":[155,126],"irgoli":[192,165],"isili":[53,49],
  "ittireddu":[178,149],"ittiri":[185,154],"jerzu":[102,98],"la maddalena":[282,255],"laconi":[71,66],
  "laerru":[210,169],"lanusei":[136,121],"las plassas":[43,45],"lei":[140,112],"loceri":[121,118],"loculi":[190,163],
  "lode":[233,207],"lodine":[137,135],"loiri porto san paolo":[246,207],"lotzorai":[137,131],"lula":[192,164],
  "lunamatrona":[40,42],"luogosanto":[253,206],"luras":[241,199],"macomer":[128,102],"magomadas":[136,119],
  "mamoiada":[166,146],"mandas":[39,38],"mara":[163,130],"maracalagonis":[29,29],"marrubiu":[65,53],
  "martis":[204,165],"masainas":[61,63],"masullas":[55,48],"meana sardo":[87,81],"milis":[96,76],"modolo":[137,122],
  "mogorella":[68,75],"mogoro":[52,46],"monastir":[6,6],"monserrato":[20,20],"monteleone rocca doria":[177,147],
  "monti":[224,180],"montresta":[158,151],"mores":[169,135],"morgongiori":[62,53],"muravera":[81,81],
  "muros":[188,149],"musei":[35,36],"narbolia":[96,81],"narcao":[51,51],"neoneli":[121,105],"noragugume":[130,106],
  "norbello":[114,90],"nughedu san nicolo":[193,165],"nughedu santa vittoria":[127,106],"nule":[176,147],
  "nulvi":[203,171],"nuoro":[146,162],"nurachi":[90,75],"nuragus":[57,59],"nurallao":[60,56],"nuraminis":[12,15],
  "nureci":[73,71],"nurri":[55,52],"nuxis":[46,46],"olbia":[245,199],"oliena":[175,155],"ollastra":[90,74],
  "ollolai":[158,135],"olmedo":[217,171],"olzai":[148,127],"onani":[192,165],"onifai":[194,168],"oniferi":[152,128],
  "orani":[149,130],"orgosolo":[155,156],"oristano":[93,74],"orosei":[199,172],"orotelli":[148,126],"orroli":[51,49],
  "ortacesus":[28,27],"ortueri":[107,102],"orune":[182,155],"oschiri":[201,163],"osidda":[183,154],"osilo":[207,170],
  "osini":[106,101],"ossi":[195,155],"ottana":[135,111],"ovodda":[121,116],"ozieri":[188,155],"pabillonis":[50,44],
  "padria":[164,130],"padru":[222,193],"palau":[277,233],"palmas arborea":[78,65],"pattada":[188,157],"pau":[65,63],
  "pauli arbarei":[42,44],"paulilatino":[105,82],"perdasdefogu":[80,77],"perdaxius":[57,59],"perfugas":[212,169],
  "pimentel":[18,20],"piscinas":[57,57],"ploaghe":[184,148],"pompu":[58,52],"porto torres":[218,172],
  "portoscuso":[67,67],"posada":[212,180],"pozzomaggiore":[160,126],"pula":[50,46],"putifigari":[195,170],
  "quartu sant elena":[26,26],"quartu sant'elena":[26,26],"quartucciu":[24,24],"riola sardo":[94,77],
  "romana":[176,145],"ruinas":[74,85],"sadali":[77,70],"sagama":[137,123],"samassi":[20,25],"samatzai":[20,22],
  "samugheo":[96,94],"san basilio":[31,31],"san gavino monreale":[39,37],"san giovanni suergiu":[66,71],
  "san nicolo d arcidano":[58,52],"san nicolo d'arcidano":[58,52],"san nicolo gerrei":[42,41],"san sperate":[0,0],
  "san teodoro":[235,198],"san vero milis":[92,74],"san vito":[77,75],"sanluri":[29,30],"sant andrea frius":[26,26],
  "sant anna arresi":[67,71],"sant antioco":[75,81],"sant antonio di gallura":[256,212],"sant'andrea frius":[26,26],
  "sant'anna arresi":[67,71],"sant'antioco":[75,81],"sant'antonio di gallura":[256,212],"santa giusta":[74,60],
  "santa maria coghinas":[221,177],"santa teresa gallura":[287,241],"santadi":[55,57],"santu lussurgiu":[109,91],
  "sardara":[39,35],"sarroch":[44,41],"sarule":[149,127],"sassari":[208,172],"scano di montiferro":[130,114],
  "sedilo":[124,100],"sedini":[220,180],"segariu":[33,35],"selargius":[22,23],"selegas":[29,30],"semestene":[151,119],
  "seneghe":[101,83],"senis":[66,71],"sennariolo":[127,110],"sennori":[206,171],"senorbi":[25,25],"serdiana":[16,18],
  "serramanna":[13,18],"serrenti":[20,21],"serri":[45,43],"sestu":[12,15],"settimo san pietro":[25,26],
  "setzu":[51,55],"seui":[86,77],"seulo":[77,72],"siamaggiore":[86,68],"siamanna":[82,73],"siapiccia":[83,73],
  "siddi":[43,45],"silanus":[135,107],"siligo":[172,139],"siliqua":[23,24],"silius":[41,40],"simala":[55,50],
  "simaxis":[85,68],"sindia":[141,120],"sini":[53,59],"siniscola":[206,175],"sinnai":[29,30],"siris":[59,50],
  "siurgus donigala":[36,35],"soddi":[116,94],"solarussa":[86,69],"soleminis":[23,25],"sorgono":[101,95],
  "sorradile":[124,103],"sorso":[207,173],"stintino":[240,196],"suelli":[28,28],"suni":[138,122],"tadasuni":[117,94],
  "talana":[166,148],"telti":[233,189],"tempio pausania":[231,186],"tergu":[215,189],"terralba":[63,55],
  "tertenia":[109,108],"teti":[114,114],"teulada":[82,83],"thiesi":[165,131],"tiana":[116,111],"tinnura":[137,120],
  "tissi":[198,158],"tonara":[106,101],"torpe":[214,181],"torralba":[162,128],"tortoli":[133,127],"tramatza":[90,70],
  "tratalias":[63,66],"tresnuraghes":[134,116],"triei":[146,142],"trinita d agultu e vignola":[241,197],
  "trinita d'agultu e vignola":[241,197],"tuili":[49,52],"tula":[198,166],"turri":[47,51],"ula tirso":[121,101],
  "ulassai":[105,99],"uras":[54,46],"uri":[196,163],"urzulei":[161,152],"usellus":[60,66],"usini":[204,163],
  "ussana":[8,10],"ussaramanna":[45,48],"ussassai":[102,91],"uta":[12,15],"valledoria":[227,184],"vallermosa":[27,29],
  "viddalba":[223,179],"villa san pietro":[48,43],"villa sant antonio":[70,76],"villa sant'antonio":[70,76],
  "villa verde":[66,64],"villacidro":[30,34],"villagrande strisaili":[144,130],"villamar":[35,37],
  "villamassargia":[40,41],"villanova monteleone":[187,157],"villanova truschedu":[94,78],"villanova tulo":[62,57],
  "villanovaforru":[41,40],"villanovafranca":[38,44],"villaperuccio":[54,55],"villaputzu":[96,95],
  "villasalto":[53,58],"villasimius":[78,75],"villasor":[7,11],"villaspeciosa":[11,13],"villaurbana":[87,78],
  "zeddiani":[89,70],"zerfaliu":[89,73]
};
const PROV_FALLBACK = { CA:[25,28], SU:[60,55], OR:[90,70], NU:[150,110], SS:[200,135], OT:[250,160], OG:[115,95] };
const fasciaOf = km => (km < 15 ? 1 : km < 30 ? 2 : km < 60 ? 3 : 4);
const stripAcc = s => String(s || "").toLowerCase().replace(/[’]/g, "'").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const DIST_N = {}; for (const k in DIST) DIST_N[stripAcc(k)] = DIST[k];
const DIST_NAMES = Object.keys(DIST_N).sort((a, b) => b.length - a.length);

function findComune(text) {
  if (!text) return null;
  const t = " " + stripAcc(text) + " ";
  for (const n of DIST_NAMES) {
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
  { id:"mobilita", re:/mobilit[àa]|passaggio diretto|art\.?\s*30\s*(del|d\.?lgs)|progressione verticale|scavalco|comando\b|riservat[ao]\s+(a[l]?\s+)?(personale|dipendenti|docenti|interni)|personale\s+(gi[àa]\s+)?in servizio|riservata\s+al\s+personale|essere\s+(in servizio|dipendente|docente)|docenti\s+a\s+tempo\s+indeterminato|gi[àa]\s+in servizio|concorso[^.]{0,60}\binterni\b/i,
    label:"Mobilità / riservata a dipendenti PA", why:"Riservata a chi è già dipendente PA: non accessibile dall'esterno." },
  { id:"stabilizzazione", re:/stabilizzazione|procedura\s+riservata|avviso\s+riservato|riservat[ao]\s+(ai|a[l]?|alle?|agli)\s+(lavorator|dipendenti|personale|interni|categorie)|riservat[ao]\s+esclusivamente/i,
    label:"Procedura riservata / stabilizzazione", why:"Riservata a lavoratori già in servizio o a categorie interne: non è un concorso pubblico aperto a tutti." },
  { id:"graduatorie", re:/ricerca\s+graduatorie|utilizzo\s+(di\s+)?graduatorie|scorrimento\s+(di\s+)?graduator|avviso\s+integrativo|prova\s+pratica|prove\s+orali/i,
    label:"Avviso / graduatoria (non nuova candidatura)", why:"Avviso di prova o scorrimento di graduatoria: riguarda candidati già ammessi, non è una nuova candidatura." },
  { id:"licenze", re:/licenz[ae]\s+(per\s+)?taxi|licenz[ae]\s+taxi|licenz[ae]\s+autopubblica/i,
    label:"Licenza / autorizzazione (non assunzione)", why:"Rilascio di licenze o autorizzazioni: non è un rapporto di lavoro." },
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
  t = t.replace(/tempo\s+(pieno|parziale)\s+(e|ed)?\s*indeterminato/gi, "tempo indeterminato")
       .replace(/tempo\s+indeterminato\s+(e|ed)?\s*(pieno|parziale)/gi, "tempo indeterminato");
  for (const r of SHIELD_RULES) if (r.re.test(t)) return { pass:false, rule:r.id, label:r.label, why:r.why };
  if (/\bdeterminat[oa]\b/i.test(t) && !/indeterminat/i.test(t))
    return { pass:false, rule:"td", label:"Tempo Determinato / a termine", why:"Il testo dichiara un contratto determinato (TD): viola il requisito di stabilità." };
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

async function fetchWithTimeout(url, ms = FETCH_TIMEOUT_MS, opts = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, {
      ...opts,
      signal: ctrl.signal,
      headers: {
        "User-Agent": "SardegnaConcorsiRadar/1.4 (+serverless; public data)",
        "Accept": "application/json, text/html",
        ...(opts.headers || {})
      }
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
  else if (/agrar|agronom|forestal|zootecnic|agricol/.test(t)) a = 60;
  else if (/tecnic/.test(t)) a = 55;
  if (/laurea|dirigente|funzionario/.test(t) && !/informatic/.test(t))
    a = Math.min(a, /laurea/.test(String(titoloStudio || "").toLowerCase()) ? 20 : 40);
  return a;
}
function inpaIdFrom(url) {
  const m = String(url || "").match(/concorso_id=([a-f0-9]{20,})/i);
  return m ? m[1] : "";
}

/* ---------------- inPA — API pubblica del portale (senza SPID) ---------------- */
const INPA_SEARCH = "https://portale.inpa.gov.it/concorsi-smart/api/concorso-public-area/search-better";
const INPA_REGIONE_SARDEGNA = "14";
const INPA_CATEGORIE_AMMESSE = new Set(["Concorso", "Bando Apprendistato", "Concorsi DFP – Formez Pa", "Procedure Straordinarie"]);
const PROV_NAME_TO_SIGLA = {
  "cagliari": "CA", "sassari": "SS", "nuoro": "NU", "oristano": "OR", "sud sardegna": "SU",
  "olbia-tempio": "OT", "olbia tempio": "OT", "ogliastra": "OG",
  "medio campidano": "SU", "carbonia-iglesias": "SU", "carbonia iglesias": "SU"
};
const inpaDetailUrl = id => "https://www.inpa.gov.it/bandi-e-avvisi/dettaglio-bando-avviso/?concorso_id=" + id;
// Enti a sede regionale/multi-sede: la sede indicata da inPA è solo "Sardegna".
// Per il calcolo distanza si usa la sede legale/operativa principale.
const ENTE_COMUNE_FALLBACK = [
  [/azienda\s+regionale\s+della\s+salute|ares\s*-?\s*sardegna/i, "cagliari"],
  [/regione\s+(autonoma\s+(della\s+)?)?sardegna/i, "cagliari"],
  [/consiglio\s+regionale\s+(della\s+)?sardegna/i, "cagliari"],
  [/universit[àa]\s+degli\s+studi\s+di\s+cagliari/i, "cagliari"],
  [/universit[àa]\s+degli\s+studi\s+di\s+sassari/i, "sassari"]
];
function comuneFromEnte(ente) {
  const t = String(ente || "");
  for (const [re, comune] of ENTE_COMUNE_FALLBACK) if (re.test(t)) return comune;
  return "";
}

function guessTitoloStudio(text) {
  const t = String(text || "").toLowerCase();
  if (/docente\s+di\s+prima\s+fascia|settore\s+artistico\s+disciplinare|reclutamento[^.]{0,40}docenti|afam\d{3}/.test(t))
    return "Laurea / titolo AFAM (docenza)";
  if (/infermier|ostetric|medico chirurgo|tecnico sanitario|professioni sanitarie|fisioterap|logoped|psicolog|farmacist|biologo|veterinari|dirigente|funzionario|elevata qualificazione|avvocato|architett|ingegner|assistente sociale|educatore professionale|ricercatore|tecnologo|personale docente|insegnante/.test(t))
    return "LAUREA (profilo professionale)";
  if (/licenza media|obbligo scolastico|scuola dell'obbligo/.test(t)) return "Licenza media";
  if (/perito agrario|agrotecnico|diploma[^.]{0,50}agrar|indirizzo agrar|maturit[àa] agrar/.test(t))
    return "Diploma agrario (perito agrario/agrotecnico)";
  if (/diploma/.test(t)) return "Diploma (vedi bando)";
  return "Vedi requisiti nel bando";
}

async function fetchInpaSardegna() {
  const body = { text: "", status: ["OPEN"], searchOnDataPubblicazione: true, regioneId: INPA_REGIONE_SARDEGNA };
  const all = [];
  let total = 0;
  for (let page = 0; page < 6; page++) {
    const r = await fetchWithTimeout(INPA_SEARCH + "?page=" + page + "&size=100", 9000, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify(body)
    });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const j = await r.json();
    if (!j || !Array.isArray(j.content)) throw new Error("Risposta non valida");
    total = j.totalElements ?? j.content.length;
    all.push(...j.content);
    if (j.content.length < 100 || all.length >= 500) break;
  }
  return { total, items: all };
}


/* ---------------- costruttore dati (usato da /api/radar e /api/notify) ---------------- */
export function emailStatus() {
  const configured = !!(process.env.NOTIFY_EMAIL && (process.env.RESEND_API_KEY || process.env.BREVO_API_KEY));
  const provider = process.env.RESEND_API_KEY ? "resend" : (process.env.BREVO_API_KEY ? "brevo" : null);
  return { configured, provider };
}

export async function buildRadar() {
  const t0 = Date.now();
  const sources = [];
  const discarded = [];
  let liveItems = [];

  // 1) inPA — API pubblica del portale (nessun SPID): fonte primaria ufficiale
  // 2) Catalogo concorsando (JSON pubblico): fallback se inPA non risponde
  const now = Date.now();
  const today = new Date().toISOString().slice(0, 10);
  let inpaOk = false;

  try {
    const inpa = await fetchInpaSardegna();
    inpaOk = true;
    let fuoriSardegna = 0;
    let fuoriCategoria = 0;
    for (const b of inpa.items) {
      const cats = (b.categorie || []).map(c => String(c).trim()).filter(Boolean);
      const descr = stripHtml(b.descrizioneBreve || b.descrizione || "");
      const ente = stripHtml((b.entiRiferimento || [])[0] || "Ente non indicato");
      const fullText = [b.titolo || "", descr, cats.join(" "), (b.entiRiferimento || []).join(" ")].join(" ");
      const fonte = b.linkReindirizzamento || inpaDetailUrl(b.id);
      const disc = { ente, titolo: stripHtml(b.titolo) || "Bando", fonte, data: today };
      const sedi = (b.sedi || []).map(s => String(s));
      const sediNorm = sedi.map(stripAcc);
      // La ricerca regionale restituisce anche bandi nazionali o di altri territori:
      // si tengono solo quelli con sede in Sardegna o con ente a sede sarda riconoscibile.
      const enteComune = comuneFromEnte(ente);
      // Bandi multi-regione (es. concorsi nazionali con elenco di tutte le regioni):
      // senza una sede sarda specifica la distanza non è calcolabile in modo utile.
      if ((!sediNorm.includes("sardegna") || sedi.length > 2) && !enteComune) {
        fuoriSardegna++;
        continue;
      }

      if (!cats.some(c => INPA_CATEGORIE_AMMESSE.has(c))) {
        fuoriCategoria++;
        discarded.push({ ...disc, rule: "categoria", label: "Categoria non pertinente (" + cats.join(", ") + ")",
          why: "Mobilità interna, OIV, scelta sede o incarichi a professionisti: non sono concorsi pubblici per assunzione a tempo indeterminato." });
        continue;
      }
      const verdict = shieldCheck(fullText);
      if (!verdict.pass) {
        discarded.push({ ...disc, rule: verdict.rule, label: verdict.label, why: verdict.why });
        continue;
      }

      const scad = b.dataScadenza || "";
      const expired = scad && new Date(scad).getTime() < now;
      const provName = sedi.find(s => PROV_NAME_TO_SIGLA[stripAcc(s)]) || "";
      const prov = PROV_NAME_TO_SIGLA[stripAcc(provName)] || "";
      const comune = enteComune || findComune(ente) || findComune(ente + " " + (b.titolo || "") + " " + descr) || "";
      const d = distanceFor(comune, prov);
      const ts = guessTitoloStudio(fullText);
      liveItems.push({
        id: "inpa-" + b.id, live: true, verifiedLive: true,
        ente, titolo: stripHtml(b.titolo) || "Bando",
        comune: comune || "", prov,
        contratto: /apprendistato/i.test(fullText) ? "Apprendistato professionalizzante (TI)" : "Tempo indeterminato",
        posti: b.numPosti || null,
        scadenza: scad || new Date(now + 30 * 86400000).toISOString(),
        pubblicato: b.dataPubblicazione || "",
        titoloStudio: ts,
        inpaId: b.id || "",
        fonte,
        pdf: b.allegatoMediaId ? "https://portale.inpa.gov.it/api/media/" + b.allegatoMediaId : "",
        descrizione: descr.slice(0, 600),
        subjects: detectSubjects(fullText),
        affinita: affinityFor(b.titolo || "", ts),
        km: d.km, min: d.min, fascia: d.fascia, stima: d.stima,
        storico: !!expired,
        statoNota: expired
          ? "Scaduto il " + new Date(scad).toLocaleDateString("it-IT") + " (rilevato dal live sync)"
          : (b.codice ? "Codice bando inPA: " + b.codice : undefined)
      });
    }
    sources.push({
      name: "inPA — API pubblica concorsi (portale.inpa.gov.it, senza SPID)",
      status: 200, usable: true, count: inpa.items.length, total: inpa.total,
      note: "Ricerca pubblica 'search-better' (regioneId=14, stato Aperto). Esclusi " + fuoriSardegna +
        " bandi nazionali/multi-regione o con sede fuori Sardegna e " + fuoriCategoria + " di categoria non pertinente."
    });
  } catch (e) {
    sources.push({ name: "inPA — API pubblica concorsi (portale.inpa.gov.it, senza SPID)", status: "errore", usable: false, note: String(e.message || e).slice(0, 140) });
  }

  if (!inpaOk || !liveItems.length) {
    const catRes = await Promise.allSettled([
      fetchWithTimeout("https://www.concorsando.it/blog/wp-json/filtribandi/v1/bandi/?regione=12399").then(async r => {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      })
    ]);
    if (catRes[0].status === "fulfilled" && catRes[0].value && Array.isArray(catRes[0].value.bandi)) {
      const bandi = catRes[0].value.bandi;
      sources.push({ name: "Catalogo bandi Sardegna (JSON pubblico, fallback)", status: 200, usable: true, count: bandi.length });
      for (const b of bandi) {
        const desc = stripHtml(b.descrizione);
        const fullText = (b.titolo || "") + " " + desc;
        const verdict = shieldCheck(fullText);
        const fonte = b.link_pagina_ufficiale || b.link_bando || b.link_guida_partecipazione || "";
        if (!verdict.pass) {
          discarded.push({ ente: stripHtml(b.ente) || "Ente", titolo: stripHtml(b.titolo) || "Bando", rule: verdict.rule, label: verdict.label, why: verdict.why, fonte, data: today });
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
      sources.push({ name: "Catalogo bandi Sardegna (JSON pubblico, fallback)", status: "errore", usable: false,
        note: catRes[0].status === "rejected" ? String(catRes[0].reason).slice(0, 120) : "Risposta non valida" });
    }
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
      if (it.pubblicato) ex.pubblicato = it.pubblicato;
      if (it.descrizione) ex.descrizione = it.descrizione;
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

  return {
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
  };
}

/* ---------------- handler ---------------- */
export default async function handler(req, res) {
  if (req.method && req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }
  const forceRefresh = (() => {
    try { return new URL(req.url || "/", "http://localhost").searchParams.get("refresh") === "1"; }
    catch { return false; }
  })();
  const data = await buildRadar();

  res.setHeader("Cache-Control", forceRefresh ? "no-store, max-age=0" : "public, s-maxage=1800, stale-while-revalidate=3600");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("X-Radar-Baseline", BASELINE_VERSION);
  res.setHeader("X-Radar-Refresh", forceRefresh ? "forced" : "cached");
  return res.status(200).json({ ...data, forced: forceRefresh, email: emailStatus() });
}
