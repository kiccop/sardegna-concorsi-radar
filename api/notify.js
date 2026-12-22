/**
 * SardegnaConcorsi Radar — notifica email nuovi concorsi (Vercel Serverless, zero dipendenze)
 *
 * Cron giornaliero (vercel.json): /api/notify
 * Seleziona i bandi TI attivi pubblicati su inPA nel giorno UTC precedente (finestra deterministica,
 * senza database) e invia UNA email riepilogativa. Se non ci sono nuovi bandi non invia nulla.
 *
 * Variabili d'ambiente (Vercel → Settings → Environment Variables):
 *   NOTIFY_EMAIL       destinatario (obbligatoria per inviare)
 *   RESEND_API_KEY     chiave Resend  ─┐ almeno una delle due
 *   BREVO_API_KEY      chiave Brevo   ─┘
 *   EMAIL_FROM         mittente, es. "Radar Concorsi <onboarding@resend.dev>" (Resend)
 *                      Per Brevo: BREVO_SENDER_EMAIL (email mittente verificata) + BREVO_SENDER_NAME
 *   CRON_SECRET        segreto condiviso: Vercel lo invia automaticamente come Bearer nei cron
 *                      e protegge l'endpoint dalle chiamate pubbliche.
 *
 * Parametri di test (solo lettura, nessun invio):
 *   /api/notify?dry=1                     anteprima dei nuovi bandi di ieri
 *   /api/notify?dry=1&date=2026-12-16     anteprima di un giorno specifico (UTC)
 *   /api/notify?dry=1&days=7              finestra più ampia (max 14)
 *   /api/notify?dry=1&test=1              anteprima con gli ultimi bandi attivi (esempio email)
 */
import { buildRadar } from "./radar.js";

const APP_URL = "https://sardegna-concorsi-radar.vercel.app";
const TZ_IT = "Europe/Rome";

/* ---------------- utilità ---------------- */
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const stripHtml = s => String(s ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

function fmtDate(iso) {
  try {
    return new Intl.DateTimeFormat("it-IT", { timeZone: TZ_IT, day: "2-digit", month: "short", year: "numeric" }).format(new Date(iso));
  } catch { return String(iso || "").slice(0, 10); }
}
function fmtDay(iso) {
  try {
    return new Intl.DateTimeFormat("it-IT", { timeZone: TZ_IT, weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(iso));
  } catch { return String(iso || "").slice(0, 10); }
}
function maskEmail(e) {
  const [u, d] = String(e || "").split("@");
  if (!d) return "***";
  return (u ? u[0] + "***" : "***") + "@" + d;
}

/* ---------------- finestra temporale (UTC, deterministica) ---------------- */
function windowFor(url) {
  const dateParam = url.searchParams.get("date");
  const days = Math.max(1, Math.min(14, parseInt(url.searchParams.get("days") || "1", 10) || 1));
  const now = new Date();
  let end;
  if (dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
    end = new Date(Date.parse(dateParam + "T00:00:00Z") + 86400000);
  } else {
    end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  }
  const start = new Date(end.getTime() - days * 86400000);
  return { start, end, days };
}

/* ---------------- eleggibilità col profilo IPSIA Meucci (stessa logica del frontend) ---------------- */
const FAMILIES = {
  info: { tags: ["informatica", "software", "reti", "database", "elettronica", "tecnico"], label: "Informatico" },
  amm: { tags: ["amministrazione", "diritto", "procedure", "cultura"], label: "Amministrativo" },
  ammcont: { tags: ["amministrazione", "contabilita", "diritto", "bilancio"], label: "Amministrativo-contabile" },
  cont: { tags: ["contabilita", "economia", "bilancio", "amministrazione"], label: "Contabile/Ragioniere", reqDiploma: ["afm", "sia", "ragioniere"] },
  vig: { tags: ["vigilanza", "polizia", "sanzioni", "diritto"], label: "Polizia Locale/Vigilanza" },
  gpg: { tags: ["vigilanza", "sicurezza", "pubblica sicurezza"], label: "Guardia Giurata", qualifica: true },
  tecnico: { tags: ["tecnico", "edilizia", "impianti", "elettrica", "elettronica", "manutenzione"], label: "Tecnico" },
  agrario: { tags: ["agraria", "agricoltura", "ambiente", "territorio", "tecnico", "impianti", "manutenzione"], label: "Agrario/Ambiente" },
  sociale: { tags: ["sociale", "assistenza", "diritto"], label: "Sociale/Assistenziale", reqLevel: "laurea" },
  dirigente: { tags: ["diritto", "amministrazione", "management"], label: "Dirigenziale", reqLevel: "laurea" },
  docente: { tags: ["cultura", "didattica", "diritto"], label: "Docente/Educativo", reqLevel: "laurea" },
  sanitario: { tags: ["sanitario", "salute", "assistenza"], label: "Sanitario", reqLevel: "laurea" },
  operatore: { tags: ["manutenzione", "tecnico", "servizi"], label: "Operatore/Esecutore", reqLevel: "media", qualifica: true },
  culturale: { tags: ["cultura", "biblioteca", "amministrazione", "diritto"], label: "Culturale/Bibliotecario" }
};
function detectFamily(it) {
  const t = String(it.titolo || "").toLowerCase();
  if (/dirigente/.test(t)) return "dirigente";
  if (/informatic/.test(t)) return "info";
  if (/agrar|agronom|forestal|zootecnic|agricol/.test(t)) return "agrario";
  if (/guardi|giurat/.test(t)) return "gpg";
  if (/vigilanza|polizia locale|polizia municipale|agente/.test(t)) return "vig";
  if (/ragionier/.test(t)) return "cont";
  if (/assistente sociale|servizio sociale/.test(t)) return "sociale";
  if (/docente|educator|insegnante/.test(t)) return "docente";
  if (/infermier|sanitar|oss\b|medico/.test(t)) return "sanitario";
  if (/geometr|tecnic/.test(t)) return "tecnico";
  if (/amministrativ/.test(t) && /contabil/.test(t)) return "ammcont";
  if (/contabil|bilancio|tribut|finanziar/.test(t)) return "ammcont";
  if (/amministrativ|collaboratore|istruttore|segret|protocollo|demograf/.test(t)) return "amm";
  if (/bibliotec|cultur|archiv/.test(t)) return "culturale";
  if (/operatore|operatori|esecutore|ausiliari/.test(t)) return "operatore";
  return "amm";
}
function eligibilityIpsia(it) {
  const famKey = detectFamily(it);
  const fam = FAMILIES[famKey] || FAMILIES.amm;
  const ts = String(it.titoloStudio || "").toLowerCase();
  const tit = String(it.titolo || "").toLowerCase();
  const reqLevel = (/laurea/.test(ts) && !/diploma/.test(ts)) ? "laurea" : (/licenza media|obbligo scolastico/.test(ts) ? "media" : (fam.reqLevel || "diploma"));
  if (reqLevel === "laurea") return { status: "no", label: "Non accessibile", note: "Richiede laurea: utile come benchmark di studio." };
  const reqDip = fam.reqDiploma || (/afm|sia|ragionier|perito commercial/.test(ts) ? ["afm", "sia", "ragioniere"] : (/geometr|costruzioni ambiente/.test(ts) ? ["cat"] : null));
  if (reqDip) return { status: "no", label: "Titolo non compatibile", note: "Richiede un titolo specifico (" + reqDip.join("/") + ")." };
  if (famKey === "info") return { status: "verify", label: "Verifica bando", note: "Richiede indirizzo informatico: l'IPSIA elettrico/elettronico non è automaticamente equiparato." };
  if (famKey === "agrario") {
    const reqAgr = /agrar|agronom|forestal|zootecnic|agricol/.test(ts);
    if (!reqAgr) return { status: "verify", label: "Verifica indirizzo tecnico", note: "Profilo tecnico agrario: verifica nel bando se è ammesso qualsiasi diploma quinquennale o serve un indirizzo agrario." };
    return { status: "no", label: "Titolo non compatibile", note: "Richiede diploma ad indirizzo agrario (perito agrario/agrotecnico) o laurea." };
  }
  if (famKey === "tecnico") {
    if (/geometr|costruzioni ambiente|edil/.test(ts)) return { status: "no", label: "Titolo non compatibile", note: "Richiede geometra/CAT o laurea tecnica." };
    if (/elettron|elettrotec|elettric/.test(ts) || /elettron|elettrotec|elettric/.test(tit)) return { status: "verify", label: "Equipollenza da verificare", note: "Richiesto perito elettronico/elettrotecnico: verifica l'equipollenza Tabella H nel bando." };
    return { status: "verify", label: "Verifica indirizzo tecnico", note: "Verifica nel bando se è ammesso qualsiasi diploma quinquennale o un indirizzo specifico." };
  }
  if (fam.qualifica) return { status: "verify", label: "Verifica qualifica", note: "Serve una qualifica professionale specifica (es. GPG: art. 138 TULPS + porto d'armi)." };
  return { status: "ok", label: "Accessibile col tuo titolo", note: "Diploma quinquennale valido per l'accesso." };
}

/* ---------------- costruzione email ---------------- */
const BADGE = {
  ok: { bg: "#0e6b4f", fg: "#ffffff", icon: "✅" },
  verify: { bg: "#8a5a00", fg: "#ffffff", icon: "⚠️" },
  no: { bg: "#7a1f1f", fg: "#ffffff", icon: "⛔" }
};
const RANK = { ok: 0, verify: 1, no: 2 };

function selectItems(data, url) {
  const now = Date.now();
  const active = (data.items || []).filter(i => !i.storico && new Date(i.scadenza).getTime() >= now);
  const test = url.searchParams.get("test") === "1";
  let picked;
  let win;
  if (test) {
    const sorted = [...active].sort((a, b) => new Date(a.scadenza) - new Date(b.scadenza));
    const ok = sorted.filter(i => eligibilityIpsia(i).status === "ok");
    const rest = sorted.filter(i => eligibilityIpsia(i).status !== "ok");
    picked = [...ok, ...rest].slice(0, 5);
    win = { start: new Date(now - 86400000), end: new Date(now), days: 1, test: true };
  } else {
    win = windowFor(url);
    picked = active.filter(i => {
      const t = i.pubblicato ? Date.parse(i.pubblicato) : NaN;
      return Number.isFinite(t) && t >= win.start.getTime() && t < win.end.getTime();
    });
  }
  const seen = new Set();
  picked = picked.filter(i => {
    const k = i.inpaId || i.id || (i.ente + "|" + i.titolo);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  }).map(i => ({ ...i, _el: eligibilityIpsia(i) }))
    .sort((a, b) => (RANK[a._el.status] - RANK[b._el.status]) || (new Date(a.scadenza) - new Date(b.scadenza)));
  return { picked, win, test };
}

function buildEmail(picked, win) {
  const n = picked.length;
  const nOk = picked.filter(i => i._el.status === "ok").length;
  const nVerify = picked.filter(i => i._el.status === "verify").length;
  const labelWin = win.test ? "Esempio con gli ultimi bandi attivi" : ("Nuovi bandi pubblicati il " + fmtDay(new Date((win.end.getTime() + win.start.getTime()) / 2)));
  const subject = (win.test ? "[TEST] " : "") + (n === 1
    ? "📡 Nuovo concorso TI in Sardegna"
    : "📡 " + n + " nuovi concorsi TI in Sardegna")
    + (nOk ? " — " + nOk + " accessibil" + (nOk === 1 ? "e" : "i") + " col tuo titolo" : "");

  const cards = picked.map(it => {
    const b = BADGE[it._el.status];
    const luogo = [it.comune ? String(it.comune).replace(/\b\p{L}/gu, c => c.toUpperCase()) : "", it.km != null ? it.km + " km da San Sperate" : ""].filter(Boolean).join(" · ");
    const posti = it.posti ? (it.posti + (it.posti === 1 ? " posto" : " posti")) : "posti non indicati";
    const linkBando = it.fonte || APP_URL;
    return `
    <tr><td style="padding:0 0 14px 0">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #d8dee9;border-radius:12px;border-collapse:separate;overflow:hidden;background:#ffffff">
        <tr><td style="padding:14px 16px 4px 16px">
          <span style="display:inline-block;font-size:11.5px;font-weight:700;letter-spacing:.3px;padding:3px 9px;border-radius:999px;background:${b.bg};color:${b.fg}">${b.icon} ${esc(it._el.label)}</span>
        </td></tr>
        <tr><td style="padding:6px 16px 0 16px;font-size:16px;line-height:1.35;font-weight:700;color:#111827">
          <a href="${esc(linkBando)}" style="color:#111827;text-decoration:none">${esc(it.titolo)}</a>
        </td></tr>
        <tr><td style="padding:8px 16px 0 16px;font-size:13.5px;color:#374151;line-height:1.55">
          <b>${esc(it.ente)}</b><br>
          ${luogo ? esc(luogo) + "<br>" : ""}
          ${posti} · Scadenza <b>${esc(it.pubblicato && it.scadenza ? fmtDate(it.scadenza) : fmtDate(it.scadenza))}</b>${it.contratto ? " · " + esc(it.contratto) : ""}
        </td></tr>
        <tr><td style="padding:8px 16px 0 16px;font-size:12.5px;color:#6b7280;line-height:1.5">${esc(it._el.note)}</td></tr>
        <tr><td style="padding:12px 16px 16px 16px">
          <a href="${esc(linkBando)}" style="display:inline-block;background:#1f2937;color:#ffffff;text-decoration:none;font-size:12.5px;font-weight:700;padding:8px 14px;border-radius:8px">Apri il bando ufficiale →</a>${it.pdf ? `&nbsp; <a href="${esc(it.pdf)}" style="display:inline-block;border:1px solid #cbd5e1;color:#111827;text-decoration:none;font-size:12.5px;font-weight:700;padding:8px 14px;border-radius:8px">PDF</a>` : ""}
        </td></tr>
      </table>
    </td></tr>`;
  }).join("");

  const html = `<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#f1f4f8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f4f8;padding:22px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:620px;width:100%">
  <tr><td style="padding:0 4px 14px 4px">
    <div style="font-size:20px;font-weight:800;color:#0f172a">📡 SardegnaConcorsi <span style="color:#0e7490">Radar</span></div>
    <div style="font-size:12.5px;color:#64748b;margin-top:3px">Solo tempo indeterminato · origine San Sperate (SU)</div>
  </td></tr>
  <tr><td style="padding:0 4px 16px 4px">
    <div style="font-size:15px;font-weight:700;color:#0f172a;text-transform:capitalize">${esc(labelWin)}</div>
    <div style="font-size:13.5px;color:#475569;margin-top:4px">
      <b>${n}</b> nuov${n === 1 ? "o bando" : "i bandi"} a tempo indeterminato in Sardegna${nOk || nVerify ? " · " + nOk + " ✅ accessibil" + (nOk === 1 ? "e" : "i") + (nVerify ? " · " + nVerify + " ⚠️ da verificare" : "") : ""}
    </div>
    <div style="font-size:12px;color:#64748b;margin-top:4px">Profilo di riferimento: <b>IPSIA A. Meucci — Tecnico industrie elettriche ed elettroniche</b></div>
  </td></tr>
  ${cards}
  <tr><td align="center" style="padding:6px 0 18px 0">
    <a href="${APP_URL}" style="display:inline-block;background:#0e7490;color:#ffffff;text-decoration:none;font-size:14px;font-weight:800;padding:12px 22px;border-radius:10px">Apri il Radar completo →</a>
  </td></tr>
  <tr><td style="padding:0 4px;font-size:11.5px;color:#64748b;line-height:1.55">
    Email automatica generata dal cron giornaliero di SardegnaConcorsi Radar leggendo l'API pubblica di inPA (nessuna credenziale SPID/CIE usata). Le date e i requisiti vanno sempre verificati nel bando ufficiale. Per sospendere gli avvisi rimuovi <code>NOTIFY_EMAIL</code> dalle variabili d'ambiente del progetto.
  </td></tr>
</table>
</td></tr></table></body></html>`;

  const lines = picked.map((it, idx) => {
    const luogo = [it.comune ? String(it.comune).replace(/\b\p{L}/gu, c => c.toUpperCase()) : "", it.km != null ? it.km + " km" : ""].filter(Boolean).join(" · ");
    return `${idx + 1}. [${it._el.status === "ok" ? "ACCESSIBILE" : it._el.status === "verify" ? "DA VERIFICARE" : "NON ACCESSIBILE"}] ${it.titolo}\n   ${it.ente}${luogo ? " · " + luogo : ""}${it.posti ? " · " + it.posti + " posti" : ""} · scadenza ${fmtDate(it.scadenza)}\n   ${it._el.note}\n   ${it.fonte || APP_URL}`;
  }).join("\n\n");
  const text = `SardegnaConcorsi Radar — ${labelWin}\n${n} nuov${n === 1 ? "o bando" : "i bandi"} TI in Sardegna` + (nOk ? ` (${nOk} accessibili col titolo IPSIA)` : "") + `\n\n${lines}\n\nRadar completo: ${APP_URL}\n\nEmail automatica da dati pubblici inPA (nessuna credenziale SPID/CIE). Verifica sempre il bando ufficiale.`;

  return { subject, html, text, count: n, accessible: nOk, verify: nVerify };
}

/* ---------------- invio ---------------- */
async function sendEmail({ to, subject, html, text }) {
  const from = (process.env.EMAIL_FROM || "").trim();
  if (process.env.RESEND_API_KEY) {
    const fromAddr = from || "SardegnaConcorsi Radar <onboarding@resend.dev>";
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { "Authorization": "Bearer " + process.env.RESEND_API_KEY, "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify({ from: fromAddr, to: [to], subject, html, text })
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error("Resend HTTP " + r.status + ": " + String(j.message || JSON.stringify(j)).slice(0, 180));
    return { provider: "resend", id: j.id || null };
  }
  if (process.env.BREVO_API_KEY) {
    const senderEmail = (process.env.BREVO_SENDER_EMAIL || "").trim() || to;
    const senderName = (process.env.BREVO_SENDER_NAME || "").trim() || "SardegnaConcorsi Radar";
    const r = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": process.env.BREVO_API_KEY, "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify({ sender: { email: senderEmail, name: senderName }, to: [{ email: to }], subject, htmlContent: html, textContent: text })
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error("Brevo HTTP " + r.status + ": " + String(j.message || JSON.stringify(j)).slice(0, 180));
    return { provider: "brevo", id: j.messageId || null };
  }
  throw new Error("Nessun provider email configurato (RESEND_API_KEY o BREVO_API_KEY)");
}

function json(res, status, obj) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store, max-age=0");
  return res.status(status).json(obj);
}

/* ---------------- handler ---------------- */
export default async function handler(req, res) {
  const url = new URL(req.url || "/", "http://localhost");
  const dry = url.searchParams.get("dry") === "1";

  if (!dry) {
    if (!process.env.CRON_SECRET) {
      return json(res, 503, { ok: false, error: "CRON_SECRET non configurato: endpoint di invio disabilitato." });
    }
    const auth = String((req.headers && req.headers.authorization) || "");
    if (auth !== "Bearer " + process.env.CRON_SECRET) {
      return json(res, 401, { ok: false, error: "Non autorizzato" });
    }
  }

  try {
    const data = await buildRadar();
    const { picked, win, test } = selectItems(data, url);
    const mail = buildEmail(picked, win);
    const base = {
      ok: true,
      window: { start: win.start.toISOString(), end: win.end.toISOString(), days: win.days, test },
      count: mail.count,
      accessible: mail.accessible,
      verify: mail.verify,
      subject: mail.subject,
      items: picked.map(i => ({ ente: i.ente, titolo: i.titolo, comune: i.comune || "", km: i.km, scadenza: i.scadenza, stato: i._el.status, pubblicato: i.pubblicato || null }))
    };

    if (!picked.length) {
      return json(res, 200, { ...base, sent: false, reason: "Nessun nuovo bando pubblicato nella finestra selezionata: nessuna email inviata." });
    }
    if (dry) {
      return json(res, 200, { ...base, sent: false, dry: true, to: process.env.NOTIFY_EMAIL ? maskEmail(process.env.NOTIFY_EMAIL) : null, emailStatus: { configured: !!(process.env.NOTIFY_EMAIL && (process.env.RESEND_API_KEY || process.env.BREVO_API_KEY)) }, html: mail.html });
    }
    const to = (process.env.NOTIFY_EMAIL || "").trim();
    if (!to) return json(res, 503, { ...base, sent: false, error: "NOTIFY_EMAIL non configurata." });
    if (!process.env.RESEND_API_KEY && !process.env.BREVO_API_KEY) {
      return json(res, 503, { ...base, sent: false, error: "Nessun provider configurato (RESEND_API_KEY o BREVO_API_KEY)." });
    }
    const sent = await sendEmail({ to, subject: mail.subject, html: mail.html, text: mail.text });
    return json(res, 200, { ...base, sent: true, provider: sent.provider, id: sent.id, to: maskEmail(to) });
  } catch (e) {
    return json(res, 502, { ok: false, error: String((e && e.message) || e).slice(0, 220) });
  }
}
