import { readFile } from "node:fs/promises";
const d = JSON.parse(await readFile(new URL("./distances.json", import.meta.url), "utf8"));
const pick = ["arzana","carloforte","la maddalena","sant'antioco","sant antioco","assemini","decimoputzu","san sperate","teulada","baunei","santa teresa gallura","golfo aranci","porto torres","tempio pausania"];
const out = {};
for (const k of pick) out[k] = d[k] ?? null;
console.log(JSON.stringify(out));
