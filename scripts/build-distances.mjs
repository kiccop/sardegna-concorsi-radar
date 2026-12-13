/**
 * build-distances.mjs
 * Calcola la distanza stradale reale (auto) da San Sperate a TUTTI i 377 comuni della Sardegna.
 * Fonte comuni: matteocontrini/comuni-json (ISTAT). Coordinate: opendatasicilia/comuni-italiani.
 * Routing: OSRM demo server (profilo car). Fallback: linea d'aria * 1.32 quando il routing
 * fallisce o restituisce un risultato implausibile (isole con traghetto, coordinate errate).
 *
 * Output: scripts/distances.json  ->  { "cagliari": [22, 26], ... }
 */
import { writeFile } from "node:fs/promises";

const ORIGIN_NAME = "San Sperate";
const COMUNI_URL = "https://raw.githubusercontent.com/matteocontrini/comuni-json/master/comuni.json";
const COORD_URL = "https://raw.githubusercontent.com/opendatasicilia/comuni-italiani/main/dati/coordinate.csv";
const OSRM = "https://router.project-osrm.org/table/v1/driving/";
const UA = "SardegnaConcorsiRadar/1.2 (distance build; public data)";

// Correzioni manuali: coordinate assenti/errate nel dataset open data (verificate su ISTAT/OSM).
const COORD_OVERRIDE = {
  Arzana: [39.9189, 9.5275], // dataset riporta un punto errato (distanza > 14.000 km)
};

const stripAcc = (s) =>
  String(s || "").toLowerCase().replace(/[’`]/g, "'").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();

const hav = (a, b, c, d) => {
  const R = 6371, t = (x) => (x * Math.PI) / 180;
  const dLa = t(c - a), dLo = t(d - b);
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(t(a)) * Math.cos(t(c)) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getText(url) {
  const r = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`${url} -> ${r.status}`);
  return r.text();
}

async function osrmTable(points) {
  const coords = points.map((p) => `${p.lon},${p.lat}`).join(";");
  const url = `${OSRM}${coords}?sources=0&annotations=distance,duration`;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(25000) });
      if (r.status === 429) { await sleep(1200 * (attempt + 1)); continue; }
      if (!r.ok) { await sleep(400); continue; }
      const j = await r.json();
      if (j.code === "Ok" && j.distances && j.durations) return j;
    } catch { await sleep(500); }
  }
  return null;
}

const comuniRaw = JSON.parse(await getText(COMUNI_URL));
const coordTxt = await getText(COORD_URL);

const coordMap = {};
for (const line of coordTxt.trim().split(/\r?\n/).slice(1)) {
  const [code, lat, lon] = line.split(",");
  const a = parseFloat(lat), b = parseFloat(lon);
  if (Number.isFinite(a) && Number.isFinite(b)) coordMap[parseInt(code, 10)] = [a, b];
}

const list = comuniRaw
  .filter((c) => c.regione && c.regione.nome === "Sardegna")
  .map((c) => {
    const co = coordMap[parseInt(c.codice, 10)] || [null, null];
    let lat = co[0], lon = co[1];
    if (COORD_OVERRIDE[c.nome]) [lat, lon] = COORD_OVERRIDE[c.nome];
    // coordinate mancanti o fuori dal bounding box della Sardegna: prova lo swap
    const inBox = (la, lo) => la > 38.7 && la < 41.4 && lo > 7.9 && lo < 10.0;
    if (!inBox(lat, lon) && inBox(lon, lat)) [lat, lon] = [lon, lat];
    return { nome: c.nome, sigla: c.sigla, lat, lon, valid: inBox(lat, lon) };
  });

const invalid = list.filter((c) => !c.valid);
const origin = list.find((c) => c.nome === ORIGIN_NAME);
if (!origin) throw new Error("San Sperate non trovata nel dataset");

const dests = list
  .filter((c) => c.nome !== ORIGIN_NAME)
  .map((c) => ({
    ...c,
    // se la coordinata non e' valida, ripiega sul capoluogo di provincia
    ...(c.valid ? {} : provincePoint(c.sigla, list)),
    hav: null,
  }));

function provincePoint(sigla, all) {
  const cap = { CA: "Cagliari", SU: "Cagliari", OR: "Oristano", NU: "Nuoro", SS: "Sassari" }[sigla];
  const p = all.find((x) => x.nome === cap) || origin;
  return { lat: p.lat, lon: p.lon };
}

for (const d of dests) d.hav = hav(origin.lat, origin.lon, d.lat, d.lon);

const BATCH = 25;
const table = { [stripAcc(ORIGIN_NAME)]: [0, 0] };
const stats = { osrm: 0, estimate: 0, anomalies: [], suspects: [] };

for (let i = 0; i < dests.length; i += BATCH) {
  const batch = dests.slice(i, i + BATCH);
  const j = await osrmTable([origin, ...batch]);
  batch.forEach((d, k) => {
    const dist = j?.distances?.[0]?.[k + 1];
    const dur = j?.durations?.[0]?.[k + 1];
    const kmRoad = Number.isFinite(dist) ? dist / 1000 : null;
    const plausible =
      Number.isFinite(kmRoad) &&
      kmRoad >= d.hav * 0.85 &&
      kmRoad <= Math.max(d.hav * 3.2, d.hav + 60) &&
      kmRoad <= 430;
    if (plausible && Number.isFinite(dur)) {
      table[stripAcc(d.nome)] = [Math.round(kmRoad), Math.round(dur / 60)];
      stats.osrm++;
      if (kmRoad > d.hav * 2.2) stats.suspects.push(`${d.nome}: ${Math.round(kmRoad)} km vs ${Math.round(d.hav)} aria`);
    } else {
      const km = Math.round(d.hav * 1.32);
      table[stripAcc(d.nome)] = [km, Math.round((km / 55) * 60)];
      stats.estimate++;
      if (Number.isFinite(kmRoad)) stats.anomalies.push(`${d.nome}: osrm ${Math.round(kmRoad)} km / aria ${Math.round(d.hav)} -> stima ${km}`);
      else stats.anomalies.push(`${d.nome}: routing assente -> stima ${km}`);
    }
  });
  await sleep(250);
}

// ---- controlli di plausibilita' su comuni noti ----
const checks = ["cagliari", "sassari", "olbia", "alghero", "oristano", "nuoro", "carbonia", "palau", "trinita d'agultu e vignola"]
  .map((n) => [n, table[n] || null]);

const sorted = {};
for (const k of Object.keys(table).sort((a, b) => a.localeCompare(b))) sorted[k] = table[k];

await writeFile(new URL("./distances.json", import.meta.url), JSON.stringify(sorted, null, 0) + "\n", "utf8");

const values = Object.values(table).map((v) => v[0]);
console.log(JSON.stringify({
  total: Object.keys(table).length,
  invalidCoords: invalid.map((c) => `${c.nome} (${c.sigla})`),
  ...stats,
  checks,
  km: { min: Math.min(...values), max: Math.max(...values) },
}, null, 2));
