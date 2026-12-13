import handler from "../api/radar.js";

const res = {
  statusCode: 0, headers: {}, body: "",
  setHeader(k, v) { this.headers[k.toLowerCase()] = v; return this; },
  status(c) { this.statusCode = c; return this; },
  json(o) { this.body = JSON.stringify(o); return this; },
  end(s) { if (s) this.body = s; return this; }
};
await handler({ method: "GET", url: "/api/radar", headers: { host: "localhost" } }, res);
const j = JSON.parse(res.body);

const seen = new Map();
for (const it of j.items) {
  const k = (it.inpaId || "") + "|" + it.ente + "|" + String(it.scadenza).slice(0, 10);
  seen.set(k, (seen.get(k) || 0) + 1);
}
const dupes = [...seen.entries()].filter(([, n]) => n > 1);

console.log("TOTALE:", j.items.length, "| attivi:", j.stats.active, "| scartati:", j.stats.discarded);
console.log("\nDUPLICATI:", dupes.length ? dupes : "nessuno");
console.log("\nBANDI:");
for (const it of j.items) {
  console.log([
    it.storico ? "STORICO" : "ATTIVO ",
    (it.km + "km").padEnd(6),
    (it.prov || "--").padEnd(2),
    (it.titoloStudio || "").slice(0, 28).padEnd(28),
    (it.ente || "").slice(0, 28).padEnd(28),
    (it.titolo || "").slice(0, 60).replace(/\s+/g, " "),
    "|", (it.scadenza || "").slice(0, 10), "| posti:", it.posti, "| live:", !!it.live
  ].join(" "));
}
console.log("\nSCARTI per regola:");
const byRule = {};
for (const d of j.shield.discarded) byRule[d.rule] = (byRule[d.rule] || 0) + 1;
console.log(byRule);
