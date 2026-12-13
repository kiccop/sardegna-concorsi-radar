import handler from "../api/radar.js";

const res = {
  statusCode: 0,
  headers: {},
  body: "",
  setHeader(k, v) { this.headers[k.toLowerCase()] = v; return this; },
  status(c) { this.statusCode = c; return this; },
  json(o) { this.body = JSON.stringify(o); return this; },
  end(s) { if (s) this.body = s; return this; },
  write(s) { this.body += s; },
};

const req = { method: "GET", url: "/api/radar", headers: { host: "localhost" }, query: {} };
await handler(req, res);
const j = JSON.parse(res.body);
const byEnte = {};
for (const it of j.items) byEnte[it.ente.replace("Comune di ", "")] = it;
console.log(JSON.stringify({
  status: res.statusCode,
  ok: j.ok,
  stats: j.stats,
  sources: j.sources?.map(s => s.id || s.name),
  sample: j.items.slice(0, 4).map(it => ({ e: it.ente, c: it.comune, km: it.km, min: it.min, fascia: it.fascia, stima: it.stima })),
  hasKm: j.items.every(it => typeof it.km === "number"),
}, null, 2));
