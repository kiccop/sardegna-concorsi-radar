/**
 * apply-distances.mjs
 * Inietta la tabella distanze (377 comuni) in index.html e api/radar.js.
 * Aggiunge alias senza apostrofo (es. "sant antioco") per il matching dei bandi.
 */
import { readFile, writeFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const table = JSON.parse(await readFile(new URL("./distances.json", import.meta.url), "utf8"));

// alias: apostrofo -> spazio, cosi' "Sant Antioco" combacia con "sant'antioco"
for (const [k, v] of Object.entries(table)) {
  if (k.includes("'")) {
    const alias = k.replace(/'/g, " ");
    if (!(alias in table)) table[alias] = v;
  }
}

const keys = Object.keys(table).sort((a, b) => a.localeCompare(b));
const entries = keys.map((k) => `${JSON.stringify(k)}:[${table[k][0]},${table[k][1]}]`);

const lines = [];
let cur = "  ";
for (const e of entries) {
  const piece = e + ",";
  if ((cur + piece).length > 118 && cur.trim()) { lines.push(cur); cur = "  "; }
  cur += piece;
}
if (cur.trim()) lines.push(cur.replace(/,$/, ""));

const block = `const DIST = {\n${lines.join("\n")}\n};`;

const files = ["index.html", "api/radar.js"];
for (const f of files) {
  const p = new URL(f, root);
  const src = await readFile(p, "utf8");
  const re = /const DIST = \{[\s\S]*?\n\};/;
  if (!re.test(src)) throw new Error(`blocco DIST non trovato in ${f}`);
  const out = src.replace(re, block);
  await writeFile(p, out, "utf8");
  console.log(`${f}: ${src.length} -> ${out.length} byte, ${keys.length} comuni`);
}
