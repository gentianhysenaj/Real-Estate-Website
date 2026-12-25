// Client book API. Everything except sign-in needs a valid session cookie.
//   POST /api/crm/login   {pin}         -> sets the session cookie
//   POST /api/crm/logout
//   GET  /api/crm/data                  -> {db, etag, inbox:[new leads]}
//   PUT  /api/crm/data    {db, etag}    -> saves; 409 if another device saved first
//   POST /api/crm/lead    (header x-crm-key) -> adds a lead from Make/Zapier (Meta lead ads)
//   GET/POST /api/crm/meta-webhook      (signed by Meta) -> a Facebook or Instagram lead form was just sent (crm-meta.mjs)
//   GET  /api/crm/meta, POST meta/connect {token, secret, page}, meta/check, meta/off -> the Meta lead form connection
//   GET  /api/crm/hook/deals, POST /api/crm/hook/email (header x-crm-key) -> the twice-daily Gmail check
//   GET  /api/crm/hook/alerts, GET /api/crm/hook/summary (header x-crm-key) -> new-lead alerts and the morning email
//   POST /api/crm/hook/file (header x-crm-key) -> a document from an email about a deal, filed on that deal
//   GET  /api/crm/hook/chase  (header x-crm-key) -> chase-up emails for missing paperwork (made into Gmail drafts)
//   POST /api/crm/google-lead           (google_key in the body) -> Google Ads lead form webhook
//   PUT/GET/DELETE /api/crm/files/<deal>/<file>  -> documents attached to a deal (signed in)
//   POST /api/crm/hook/replied (header x-crm-key) -> an automatic reply went out; noted on the lead's card
//   GET  /api/crm/push, POST push/on {subscription}, push/off {endpoint}, push/test -> phone alerts
//   GET  /api/crm/setup                 -> the key and URLs shown on the Connections page
//   GET  /api/crm/2fa, POST 2fa/start, 2fa/confirm {code}, 2fa/off {code}, 2fa/recovery {code} -> the phone code at sign-in
//   GET  /api/crm/backups, GET backups/<day>, POST backups/<day>/restore -> the daily copies of the book
import { createHash } from "node:crypto";
import { store, pinMatches, makeToken, tokenOk, addLead, json, buildSummary, buildChase,
  checkSecondFactor, totpMatch, newTotpSecret, newRecoveryCodes, hashCode, backupBook } from "./crm-lib.mjs";

import { buildReply, REPLY_TEXT, REPLY_SIGN, pushKey, savePhone, removePhone, sendPush } from "./crm-auto.mjs";
import { connect, disconnect, metaHook, metaStatus, pullMeta } from "./crm-meta.mjs";

const OLD_COOKIE = "crm_session"; // kept a device signed in until December 2026; no longer accepted
const SESSION_MIN = 12 * 60, FILE_MIN = 2;
const MAX_FAILS = 8, LOCK_MIN = 15;
const MAX_FILE = 5 * 1024 * 1024;

export default async (req, context) => {
  const url = new URL(req.url);
  const route = url.pathname.replace(/^\/api\/crm\/?/, "").replace(/\/$/, "");
  const s = store();

  if (route === "login" && req.method === "POST") {
    const key = "auth/fails/" + (context.ip || "unknown").replace(/[^0-9a-f.:]/gi, "");
    const rec = (await s.get(key, { type: "json" })) || { n: 0, until: 0 };
    if (rec.until > Date.now()) return json({ error: "locked", minutes: Math.ceil((rec.until - Date.now()) / 6e4) }, 429);
    let pin = "", code = "";
    try { const b = await req.json(); pin = b.pin; code = String(b.code || "").slice(0, 40); } catch {}
    const fail = async error => {
      rec.n += 1;
      if (rec.n >= MAX_FAILS) { rec.n = 0; rec.until = Date.now() + LOCK_MIN * 6e4; }
      await s.setJSON(key, rec);
      return json({ error, left: rec.until > Date.now() ? 0 : MAX_FAILS - rec.n }, 401);
    };
    if (!pinMatches(pin)) return fail("wrong_pin");
    // With the phone code turned on, the PIN alone isn't enough.
    const tf = await s.get("auth/totp", { type: "json" });
    if (tf && tf.on) {
      if (!code) return json({ error: "need_code" }, 401);
      if (!(await checkSecondFactor(s, tf, code))) return fail("wrong_code");
    }
    await s.delete(key);
    context.cookies.delete({ name: OLD_COOKIE, path: "/api/crm" });
    // The page keeps this pass in memory only, so closing or reloading it locks the client book.
    return json({ ok: true, token: makeToken(SESSION_MIN, "app") });
  }

  if (route === "lead" && req.method === "POST") {
    const want = Netlify.env.get("CRM_LEAD_KEY");
    if (!want || req.headers.get("x-crm-key") !== want) return json({ error: "bad_key" }, 401);
    let b = {};
    try { b = await req.json(); } catch { return json({ error: "bad_json" }, 400); }
    const name = String(b.full_name || b.name || "").trim().split(/\s+/);
    await addLead({
      kind: b.kind === "contact" ? "contact" : "meta",
      first: String(b.first_name || b.first || name[0] || "").slice(0, 80),
      last: String(b.last_name || b.last || name.slice(1).join(" ") || "").slice(0, 80),
      email: String(b.email || "").slice(0, 160), phone: String(b.phone_number || b.phone || "").slice(0, 40),
      ad: String(b.ad_name || b.ad || "").slice(0, 160), campaign: String(b.campaign_name || b.campaign || "").slice(0, 160),
      answers: typeof b.answers === "object" && b.answers ? b.answers : {},
    });
    return json({ ok: true });
  }

  // Google Ads lead form webhook: Google posts the form with the key typed into the ad's webhook settings.
  if (route === "google-lead" && req.method === "POST") {
    const want = Netlify.env.get("CRM_LEAD_KEY");
    let b = {};
    try { b = await req.json(); } catch { return json({ error: "bad_json" }, 400); }
    if (!want || b.google_key !== want) return json({ error: "bad_key" }, 401);
    const cols = {}, answers = {};
    for (const c of Array.isArray(b.user_column_data) ? b.user_column_data : []) {
      const id = String(c.column_id || ""), v = String(c.string_value ?? "").slice(0, 300);
      cols[id] = v;
      if (!["FULL_NAME", "FIRST_NAME", "LAST_NAME", "EMAIL", "PHONE_NUMBER", "WORK_EMAIL", "WORK_PHONE"].includes(id)) answers[String(c.column_name || id).slice(0, 80)] = v;
    }
    const full = String(cols.FULL_NAME || "").trim().split(/\s+/);
    if (b.is_test) answers["Test lead"] = "Sent from Google Ads to check the connection";
    await addLead({ kind: "google", first: (cols.FIRST_NAME || full[0] || "").slice(0, 80), last: (cols.LAST_NAME || full.slice(1).join(" ") || "").slice(0, 80),
      email: (cols.EMAIL || cols.WORK_EMAIL || "").slice(0, 160), phone: (cols.PHONE_NUMBER || cols.WORK_PHONE || "").slice(0, 40),
      ad: String(b.form_id ? "Lead form " + b.form_id : "").slice(0, 160), campaign: String(b.campaign_id ? "Campaign " + b.campaign_id : "").slice(0, 160), answers });
    return json({});
  }

  if (route === "meta-webhook") return metaHook(req, url, s);

  // Gmail check (Google Apps Script in Gentian's account) and other tools, signed with CRM_LEAD_KEY
  if (route.startsWith("hook/")) {
    const want = Netlify.env.get("CRM_LEAD_KEY");
    if (!want || req.headers.get("x-crm-key") !== want) return json({ error: "bad_key" }, 401);
    if (route === "hook/deals" && req.method === "GET") {
      // what the inbox check should look for: open deals by street address, MLS number and client email
      const cur = await s.get("db", { type: "json" });
      const db = cur || { contacts: [], deals: [] };
      const deals = (db.deals || []).filter(d => d.status !== "Closed" && d.addr).map(d => {
        const c = (db.contacts || []).find(x => x.id === d.client);
        return { id: d.id, addr: d.addr, mls: d.mls || "", email: c && c.email ? c.email : "" };
      });
      return json({ deals });
    }
    if (route === "hook/email" && req.method === "POST") {
      let b = {};
      try { b = await req.json(); } catch { return json({ error: "bad_json" }, 400); }
      const items = (Array.isArray(b.items) ? b.items : []).slice(0, 150).map(i => ({
        deal: String(i.deal || "").slice(0, 40), id: String(i.id || "").slice(0, 80), from: String(i.from || "").slice(0, 200),
        subject: String(i.subject || "").slice(0, 300), snippet: String(i.snippet || "").slice(0, 400), date: String(i.date || "").slice(0, 40) }));
      await addLead({ kind: "email", items, checkedAt: String(b.checkedAt || new Date().toISOString()).slice(0, 40) });
      return json({ ok: true, received: items.length });
    }
    if (route === "hook/alerts" && req.method === "GET") {
      // Ask Meta for new ad leads first, so they go out with this batch. A problem there never holds up the other leads.
      try { await pullMeta(s); } catch (e) { console.error("ad lead check failed", e.message); }
      // new leads to email about; each one is handed out once
      const { blobs } = await s.list({ prefix: "alerts/" });
      const items = [], v3 = Number(req.headers.get("x-script") || 0) >= 3; // older copies of the script can't send replies
      const db = v3 && blobs.length ? await s.get("db", { type: "json" }) : null;
      const st = db ? (await s.get("status/replies", { type: "json" })) || {} : null;
      for (const b of blobs) { const v = await s.get(b.key, { type: "json" }); if (v) { if (db) v.reply = buildReply(v, db, st); items.push(v); } await s.delete(b.key); }
      if (db) await s.setJSON("status/replies", st);
      await s.setJSON("status/alerts", { last: new Date().toISOString(), script: v3 ? 3 : 2 });
      return json({ items, crm: url.origin + "/crm/" });
    }
    if (route === "hook/replied" && req.method === "POST") {
      let b = {};
      try { b = await req.json(); } catch { return json({ error: "bad_json" }, 400); }
      await addLead({ kind: "reply", lead: String(b.lead || "").slice(0, 40), email: String(b.email || "").slice(0, 160), subject: String(b.subject || "").slice(0, 160) });
      return json({ ok: true });
    }
    if (route === "hook/summary" && req.method === "GET") {
      const cur = await s.get("db", { type: "json" });
      await s.setJSON("status/summary", { last: new Date().toISOString() });
      return json(buildSummary(cur, url.origin, Math.max(0, Math.min(99, Number(url.searchParams.get("drafted")) || 0))));
    }
    if (route === "hook/file" && req.method === "POST") {
      const deal = String(req.headers.get("x-deal") || "");
      if (!/^[\w-]{1,40}$/.test(deal)) return json({ error: "bad_deal" }, 400);
      const buf = await req.arrayBuffer();
      if (!buf.byteLength) return json({ error: "empty" }, 400);
      if (buf.byteLength > MAX_FILE) return json({ error: "too_big" }, 413);
      const hdr = (h, n) => { try { return decodeURIComponent(req.headers.get(h) || "").replace(/[\r\n"]/g, "").slice(0, n); } catch { return ""; } };
      const name = hdr("x-file-name", 160) || "Attachment", msg = hdr("x-msg", 80);
      // the same attachment from the same email always gets the same id, so a re-run doesn't file it twice
      const fid = createHash("sha256").update(deal + "|" + msg + "|" + name).digest("hex").slice(0, 20);
      const type = (req.headers.get("content-type") || "application/octet-stream").slice(0, 100);
      await s.set("files/" + deal + "/" + fid, buf, { metadata: { name, type, size: buf.byteLength } });
      await addLead({ kind: "file", deal, fid, name, type, size: buf.byteLength, from: hdr("x-from", 200), subject: hdr("x-subject", 300),
        date: hdr("x-date", 40), single: req.headers.get("x-count") === "1" });
      return json({ ok: true, id: fid });
    }
    if (route === "hook/chase" && req.method === "GET") {
      const cur = await s.get("db", { type: "json" });
      const st = (await s.get("status/chase", { type: "json" })) || {};
      const drafts = buildChase(cur, st, url.searchParams.get("daily") === "1");
      st.last = new Date().toISOString();
      await s.setJSON("status/chase", st);
      if (drafts.length) await addLead({ kind: "chase", items: drafts.map(x => ({ deal: x.deal, to: x.to, who: x.who, docs: x.docs })) });
      return json({ drafts: drafts.map(x => ({ to: x.to, subject: x.subject, body: x.body })) });
    }
    return json({ error: "not_found" }, 404);
  }

  const fm = route.match(/^files\/([\w-]{1,40})\/([\w-]{1,40})(\/link)?$/);
  // A document opens in its own tab, which can't send the pass, so the app asks for a link to that one file that ends after 2 minutes.
  const viewing = fm && !fm[3] && req.method === "GET" && tokenOk(url.searchParams.get("t"), "file:" + fm[1] + "/" + fm[2]);
  if (!viewing && !tokenOk(req.headers.get("x-crm-session"), "app")) return json({ error: "signed_out" }, 401);

  if (route === "setup" && req.method === "GET") {
    const alerts = await s.get("status/alerts", { type: "json" });
    const summary = await s.get("status/summary", { type: "json" });
    const chase = await s.get("status/chase", { type: "json" });
    return json({ key: Netlify.env.get("CRM_LEAD_KEY") || "", base: url.origin + "/api/crm",
      alertsLast: alerts ? alerts.last : null, script: alerts ? alerts.script || 2 : 0, replyText: REPLY_TEXT, replySign: REPLY_SIGN, summaryLast: summary ? summary.last : null, chaseLast: chase ? chase.last : null });
  }

  /* ---------- Facebook and Instagram lead forms ---------- */
  if (route === "meta" && req.method === "GET") return json(await metaStatus(s));
  if (route.startsWith("meta/") && req.method === "POST") {
    let b = {};
    try { b = await req.json(); } catch {}
    if (route === "meta/connect") { const r = await connect(s, b, url.origin); return json({ ...r, ...(r.ok ? { status: await metaStatus(s) } : {}) }, r.error ? 400 : 200); }
    if (route === "meta/check") { const r = await pullMeta(s, { all: b.all === true }); return json({ added: r ? r.added : 0, status: await metaStatus(s) }); }
    if (route === "meta/off") { await disconnect(s); return json({ ok: true, status: { on: false } }); }
    return json({ error: "not_found" }, 404);
  }

  /* ---------- phone alerts ---------- */
  if (route === "push" && req.method === "GET") return json({ key: await pushKey(s) });
  if (route.startsWith("push/") && req.method === "POST") {
    let b = {};
    try { b = await req.json(); } catch {}
    if (route === "push/on") return (await savePhone(s, b.subscription || {})) ? json({ ok: true }) : json({ error: "bad_subscription" }, 400);
    if (route === "push/off") { await removePhone(s, b.endpoint); return json({ ok: true }); }
    if (route === "push/test") return json({ sent: await sendPush(s, { title: "Phone alerts are on", body: "New leads will show up like this.", tag: "test" }) });
    return json({ error: "not_found" }, 404);
  }

  /* ---------- phone code at sign-in ---------- */
  if (route === "2fa" && req.method === "GET") {
    const tf = await s.get("auth/totp", { type: "json" });
    return json({ on: !!(tf && tf.on), since: tf && tf.since || null, recoveryLeft: tf ? (tf.recovery || []).length : 0 });
  }
  if (route.startsWith("2fa/") && req.method === "POST") {
    let b = {};
    try { b = await req.json(); } catch {}
    const tf = await s.get("auth/totp", { type: "json" });
    if (route === "2fa/start") {
      if (tf && tf.on) return json({ error: "already_on" }, 409);
      const secret = newTotpSecret();
      await s.setJSON("auth/totp-pending", { secret, t: Date.now() });
      const label = encodeURIComponent("Client book:Gentian");
      return json({ secret, uri: `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent("Client book")}&digits=6&period=30` });
    }
    if (route === "2fa/confirm") {
      const p = await s.get("auth/totp-pending", { type: "json" });
      if (!p || Date.now() - p.t > 30 * 6e4) return json({ error: "expired" }, 410);
      const step = totpMatch(p.secret, b.code);
      if (step === null) return json({ error: "wrong_code" }, 400);
      const codes = newRecoveryCodes();
      await s.setJSON("auth/totp", { on: true, secret: p.secret, since: new Date().toISOString(), lastStep: step, recovery: codes.map(hashCode) });
      await s.delete("auth/totp-pending");
      return json({ ok: true, recovery: codes });
    }
    if (!tf || !tf.on) return json({ error: "not_on" }, 409);
    if (!(await checkSecondFactor(s, tf, b.code))) return json({ error: "wrong_code" }, 400);
    if (route === "2fa/off") { await s.delete("auth/totp"); return json({ ok: true }); }
    if (route === "2fa/recovery") {
      const codes = newRecoveryCodes();
      tf.recovery = codes.map(hashCode); await s.setJSON("auth/totp", tf);
      return json({ ok: true, recovery: codes });
    }
    return json({ error: "not_found" }, 404);
  }

  /* ---------- daily copies of the book ---------- */
  if (route === "backups" && req.method === "GET") {
    const { blobs } = await s.list({ prefix: "backups/" });
    const st = await s.get("status/backup", { type: "json" });
    return json({ days: blobs.map(b => b.key.slice(8)).sort().reverse(), last: st ? st.last : null });
  }
  const bm = route.match(/^backups\/(\d{4}-\d{2}-\d{2}(?:-before-restore-\d+)?)(\/restore)?$/);
  if (bm) {
    const copy = await s.get("backups/" + bm[1], { type: "json" });
    if (!copy) return json({ error: "not_found" }, 404);
    if (!bm[2] && req.method === "GET") return json({ db: copy }, 200, { "content-disposition": `attachment; filename="client-book-${bm[1]}.json"` });
    if (bm[2] && req.method === "POST") {
      const cur = await s.get("db", { type: "json" });
      if (cur) await s.setJSON("backups/" + bm[1].slice(0, 10) + "-before-restore-" + Date.now(), cur);
      copy.rev = (cur ? (cur.rev || 0) : 0) + 1;
      await s.setJSON("db", copy);
      return json({ ok: true, etag: String(copy.rev) });
    }
  }

  // Documents attached to a deal. The file sits in Blobs under files/<deal>/<file>; the deal keeps the list.
  if (fm && fm[3]) return req.method === "POST" ? json({ url: "/api/crm/files/" + fm[1] + "/" + fm[2] + "?t=" + makeToken(FILE_MIN, "file:" + fm[1] + "/" + fm[2]) }) : json({ error: "not_found" }, 404);
  if (fm) {
    const key = "files/" + fm[1] + "/" + fm[2];
    if (req.method === "PUT") {
      const buf = await req.arrayBuffer();
      if (!buf.byteLength) return json({ error: "empty" }, 400);
      if (buf.byteLength > MAX_FILE) return json({ error: "too_big" }, 413);
      const name = decodeURIComponent(req.headers.get("x-file-name") || "document").replace(/[\r\n"]/g, "").slice(0, 160);
      const type = (req.headers.get("content-type") || "application/octet-stream").slice(0, 100);
      await s.set(key, buf, { metadata: { name, type, size: buf.byteLength } });
      return json({ ok: true, size: buf.byteLength });
    }
    if (req.method === "GET") {
      const got = await s.getWithMetadata(key, { type: "arrayBuffer" });
      if (!got) return json({ error: "not_found" }, 404);
      const md = got.metadata || {};
      const inline = /^(application\/pdf|image\/)/.test(md.type || "");
      return new Response(got.data, { headers: { "content-type": md.type || "application/octet-stream", "cache-control": "no-store",
        "content-disposition": (inline ? "inline" : "attachment") + '; filename="' + encodeURIComponent(md.name || "document") + '"', "x-content-type-options": "nosniff" } });
    }
    if (req.method === "DELETE") { await s.delete(key); return json({ ok: true }); }
  }

  if (route === "data" && req.method === "GET") {
    const cur = await s.get("db", { type: "json" });
    const { blobs } = await s.list({ prefix: "inbox/" });
    const inbox = [];
    for (const b of blobs) { const v = await s.get(b.key, { type: "json" }); if (v) inbox.push(v); }
    // "etag" is the book's revision number; a save must name the revision it was based on
    const m = await metaStatus(s);
    return json({ db: cur, etag: cur ? String(cur.rev || 0) : null, inbox, meta: { on: m.on, warn: m.warn || "", stale: !!m.stale } });
  }

  if (route === "data" && req.method === "PUT") {
    let b;
    try { b = await req.json(); } catch { return json({ error: "bad_json" }, 400); }
    if (!b || typeof b.db !== "object" || !Array.isArray(b.db.contacts)) return json({ error: "bad_db" }, 400);
    const cur = await s.get("db", { type: "json" });
    const curRev = cur ? String(cur.rev || 0) : null;
    if (String(b.etag ?? null) !== String(curRev)) return json({ error: "conflict" }, 409);
    b.db.rev = (cur ? (cur.rev || 0) : 0) + 1;
    // Two saves can pass the check above at the same moment, so each revision number can only be claimed once.
    // (Reads from the store don't return a tag, so a conditional write on "db" itself isn't possible.)
    const claim = "revs/" + b.db.rev, mine = { t: Date.now() };
    if (!(await s.setJSON(claim, mine, { onlyIfNew: true })).modified) {
      const other = await s.get(claim, { type: "json" });
      if (other && Date.now() - other.t < 30000) { await new Promise(ok => setTimeout(ok, 300)); return json({ error: "conflict" }, 409); }
      await s.setJSON(claim, mine); // left behind by a save that never finished
    }
    await s.setJSON("db", b.db);
    if (b.db.rev > 20) await s.delete("revs/" + (b.db.rev - 20));
    try { await backupBook(s, b.db); } catch (e) { console.error("backup failed", e); }
    // leads the app has now folded in can leave the inbox
    for (const id of Array.isArray(b.ack) ? b.ack : []) if (/^[\w-]{1,40}$/.test(id)) await s.delete("inbox/" + id);
    return json({ ok: true, etag: String(b.db.rev) });
  }

  return json({ error: "not_found" }, 404);
};

export const config = { path: "/api/crm/*" };
