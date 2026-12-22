// Server locale minimo per verificare UI + API senza Vercel CLI.
// Uso: node scripts/dev-server.mjs  (poi aprire http://localhost:4173)
import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import handler from "../api/radar.js";
import notifyHandler from "../api/notify.js";

const ROOT = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const PORT = Number(process.env.PORT || 4173);
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".webmanifest": "application/manifest+json" };

const srv = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname === "/api/radar" || url.pathname === "/api/notify") {
      const h = url.pathname === "/api/notify" ? notifyHandler : handler;
      const adapter = {
        statusCode: 200,
        headers: {},
        setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
        getHeader(k) { return this.headers[k.toLowerCase()]; },
        status(c) { this.statusCode = c; return this; },
        json(o) {
          this.setHeader("Content-Type", "application/json; charset=utf-8");
          this.body = JSON.stringify(o);
          res.writeHead(this.statusCode, this.headers);
          res.end(this.body);
        },
        end(s) { res.writeHead(this.statusCode, this.headers); res.end(s || this.body || ""); }
      };
      return h(req, adapter);
    }
    let p = decodeURIComponent(url.pathname);
    if (p === "/") p = "/index.html";
    const file = normalize(join(ROOT, p));
    if (!file.startsWith(normalize(ROOT))) { res.writeHead(403); return res.end(); }
    const data = await readFile(file);
    res.writeHead(200, { "Content-Type": MIME[extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
    res.end(data);
  } catch (e) {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("Not found: " + e.message);
  }
});
srv.listen(PORT, () => console.log("http://localhost:" + PORT));
