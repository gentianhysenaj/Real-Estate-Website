// Facebook and Instagram lead forms, read straight from Meta with Gentian's own key (no Make.com or Zapier).
//   connect()   checks the key pasted on the Connections page, finds the page and its forms, and saves it here on the server
//   pullMeta()  asks Meta for new leads. Runs every 5 minutes with the new-lead alerts, so nothing is missed
//   metaHook()  Meta calls this the moment a form is sent, once the Meta app is published. Leads then arrive in seconds
// The key stays in the "crm" store under meta/conn. It's never sent back to the browser and isn't part of the book or its daily copies.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { addLead } from "./crm-lib.mjs";
import { sendPush } from "./crm-auto.mjs";

const GRAPH = "https://graph.facebook.com/v26.0/";
const HOUR = 36e5, DAY = 24 * HOUR;
const NEED = { leads_retrieval: "read your leads", pages_show_list: "see your page", pages_read_engagement: "see your page's forms", pages_manage_ads: "see your page's forms" };

/* ---------- talking to Meta ---------- */
class MetaError extends Error {
  constructor(e = {}, status = 0) { super(String(e.message || "Meta didn't answer").slice(0, 300)); this.code = Number(e.code) || 0; this.sub = Number(e.error_subcode) || 0; this.status = status; }
  get kind() {
    if (/requires? an appsecret_proof/i.test(this.message)) return "nosecret";
    if (/appsecret_proof/i.test(this.message)) return "secret";
    if ([190, 102, 463, 467].includes(this.code)) return "key";
    if (this.code === 103 || /leads? access manager/i.test(this.message)) return "leadaccess";
    if (this.code === 10 || (this.code >= 200 && this.code < 300)) return "allow";
    if ([4, 17, 32, 613].includes(this.code) || this.code >= 80000) return "busy";
    if (!this.code || this.code === 1 || this.code === 2 || this.status >= 500) return "down";
    return "other";
  }
  // What went wrong and what to do about it, in plain words.
  get plain() {
    return { nosecret: "This Meta app also wants its app secret. Copy it from App settings, Basic, and paste it in the second box.",
      secret: "The app secret doesn't match this key. Copy it again from App settings, Basic, in the same Meta app.",
      key: "Meta no longer accepts the key. Make a new one (steps 1 to 4) and paste it in.",
      leadaccess: "Meta's Leads Access setting is blocking this app. In Business settings, open Integrations, Leads access, and give the app access to the page.",
      allow: "Meta says the key isn't allowed to do this. Make a new key with every permission in step 2 ticked, and choose your page in the Facebook window (step 3).",
      busy: "Meta asked us to slow down. It will try again by itself.",
      down: "Meta can't be reached right now. It will try again by itself.",
      other: "Meta answered with an error." }[this.kind];
  }
}
async function graph(path, token, { secret = "", method = "GET", params = {}, wait = 6000 } = {}) {
  const q = new URLSearchParams({ ...params, access_token: token });
  if (secret && !token.includes("|")) q.set("appsecret_proof", createHmac("sha256", secret).update(token).digest("hex"));
  let r, b;
  try {
    r = await fetch(GRAPH + path + (method === "POST" ? "" : "?" + q), { method, signal: AbortSignal.timeout(wait), ...(method === "POST" ? { body: q } : {}) });
    b = await r.json();
  } catch { throw new MetaError(); } // the web address holds the key, so the original error is never logged or shown
  if (!r.ok || b.error) throw new MetaError(b.error, r.status);
  return b;
}
const asPage = (c, path, o = {}) => graph(path, c.pageToken, { secret: c.secret, ...o });
const asOwner = (c, path, o = {}) => graph(path, c.token, { secret: c.secret, ...o });

/* ---------- turning Meta's answer into a lead ---------- */
const clean = (v, n = 300) => String(v ?? "").replace(/[<>\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
// "how_many_bedrooms?" and "3_bedrooms" are how Meta stores a question or answer when it can't show the wording.
const words = v => { const t = clean(v); if (!/_/.test(t) || /[\s@]/.test(t)) return t; const w = t.replace(/_+/g, " ").trim(); return w.charAt(0).toUpperCase() + w.slice(1); };
const KIND_BY_NAME = { full_name: "FULL_NAME", first_name: "FIRST_NAME", last_name: "LAST_NAME", email: "EMAIL", work_email: "WORK_EMAIL", phone_number: "PHONE", phone: "PHONE", work_phone_number: "WORK_PHONE_NUMBER" };
const ABOUT_THEM = new Set(Object.values(KIND_BY_NAME));
const when = t => { const d = new Date(String(t || "").replace(/\+0000$/, "Z")); return isNaN(d) ? new Date() : d; };

export function toLead(raw, form = {}) {
  const qs = Object.fromEntries((form.questions || []).map(q => [q.key, q])), who = {}, answers = {};
  let test = false;
  for (const f of raw.field_data || []) {
    const q = qs[f.name] || {}, kind = ABOUT_THEM.has(q.type) ? q.type : KIND_BY_NAME[f.name];
    const vals = (f.values || []).map(v => { if (/^<test lead:/i.test(v)) { test = true; return ""; }
      const o = (q.options || []).find(x => x.key === v); return kind ? clean(v) : o ? clean(o.value) : words(v); }).filter(Boolean);
    if (!vals.length) continue; // Meta lets people skip questions that aren't required
    if (kind) who[kind] = vals[0]; else answers[clean(q.label, 120) || words(f.name)] = vals.join(", ");
  }
  const full = (who.FULL_NAME || "").split(" ");
  // The tick boxes on the form's consent screen. Only a box that starts empty and that they ticked counts as a yes.
  const ticks = (raw.custom_disclaimer_responses || []).map(d => { const box = (form.boxes || []).find(b => b.key === d.checkbox_key) || {};
    return { text: clean(box.text, 300), yes: d.is_checked === true || d.is_checked === "1" || d.is_checked === 1 || d.is_checked === "true", pre: !!box.pre }; });
  ticks.forEach((t, i) => { answers["Consent box" + (ticks.length > 1 ? " " + (i + 1) : "")] = t.yes ? "Ticked" : "Not ticked"; });
  if (test) answers["Test lead"] = "Made with Meta's testing tool";
  return { kind: "meta", first: (test ? "Test" : who.FIRST_NAME || full[0] || "").slice(0, 80), last: (test ? "lead" : who.LAST_NAME || (who.FIRST_NAME ? "" : full.slice(1).join(" ")) || "").slice(0, 80),
    email: (who.EMAIL || who.WORK_EMAIL || "").slice(0, 160), phone: (who.PHONE || who.WORK_PHONE_NUMBER || "").slice(0, 40),
    ad: clean(raw.ad_name, 160), adset: clean(raw.adset_name, 160), campaign: clean(raw.campaign_name, 160), form: clean(form.name, 160), formId: String(raw.form_id || form.id || ""), adId: String(raw.ad_id || ""),
    platform: { fb: "Facebook", ig: "Instagram", facebook: "Facebook", instagram: "Instagram" }[String(raw.platform || "").toLowerCase()] || "",
    organic: !raw.ad_id, ticks, answers };
}

const LEAD_BASE = "id,created_time,ad_id,form_id,field_data", LEAD_ALL = LEAD_BASE + ",ad_name,adset_name,campaign_name,platform,custom_disclaimer_responses";
// Some keys can read a lead but not its ad's name. Then the lead still comes in, and the name is looked up on the ad itself.
async function readLeads(c, path, params = {}) {
  for (const fields of [LEAD_ALL, LEAD_BASE + ",custom_disclaimer_responses", LEAD_BASE]) {
    try { return await asPage(c, path, { params: { ...params, fields } }); }
    catch (e) { if (fields === LEAD_BASE || !["allow", "other"].includes(e.kind)) throw e; }
  }
}
async function findAd(c, id) {
  for (const as of [asOwner, asPage]) {
    try { const a = await as(c, id, { params: { fields: "name,adset{name},campaign{name}" } }); return { ad_name: a.name, adset_name: (a.adset || {}).name, campaign_name: (a.campaign || {}).name }; } catch {}
  }
  return { ad_name: "Ad " + id, unnamed: true };
}
// The wording of the consent tick boxes sits on the form.
async function readBoxes(c, id) {
  try {
    const b = await asPage(c, id, { params: { fields: "legal_content{custom_disclaimer{checkboxes{key,text,is_checked_by_default}}}" } });
    const list = ((b.legal_content || {}).custom_disclaimer || {}).checkboxes || [];
    return (Array.isArray(list) ? list : list.data || []).map(x => ({ key: x.key, text: clean(x.text, 300), pre: !!x.is_checked_by_default }));
  } catch { return []; }
}
// Adds one lead, once, however many times Meta or a check brings it up. ctx remembers the ads and forms already looked up.
async function take(s, c, raw, form, ctx) {
  const id = "m" + String(raw.id).replace(/\D/g, "").slice(0, 30), key = "meta/seen/" + id, now = Date.now();
  if (!(await s.setJSON(key, { t: now }, { onlyIfNew: true })).modified) {
    const was = await s.get(key, { type: "json" });
    if (was && (was.ok || now - was.t < 2 * 6e4)) return false;
    await s.setJSON(key, { t: now }); // an earlier try stopped half way
  }
  try {
    if (raw.ad_id && !raw.ad_name) { const a = await (ctx.ads[raw.ad_id] ??= findAd(c, raw.ad_id)); if (a.unnamed) ctx.unnamed = true; raw = { ...raw, ...a }; }
    const boxes = (raw.custom_disclaimer_responses || []).length ? await (ctx.boxes[raw.form_id] ??= readBoxes(c, raw.form_id)) : [];
    const at = when(raw.created_time);
    // Leads from before the connection come in quietly: no "just came in" email or phone alert for something a day old.
    await addLead(toLead(raw, { ...form, boxes }), { id, received: at.toISOString(), quiet: now - at > DAY });
  } catch (e) { await s.delete(key); throw e; }
  await s.setJSON(key, { t: now, ok: true });
  return true;
}
const newCtx = () => ({ ads: {}, boxes: {} });

/* ---------- checking for new leads ---------- */
const getForms = async c => (await asPage(c, c.page.id + "/leadgen_forms", { params: { fields: "id,name,status,leads_count,questions", limit: "100" } })).data || [];

export async function pullMeta(s, { all = false, budget = 7000 } = {}) {
  const c = await s.get("meta/conn", { type: "json" });
  if (!c) return null;
  const st = (await s.get("meta/state", { type: "json" })) || {}, start = Date.now(), ctx = newCtx();
  st.forms = st.forms || {}; st.last = new Date(start).toISOString();
  let added = 0, unfinished = false;
  try {
    const forms = await getForms(c), whole = all || !st.whole || start - st.whole > HOUR;
    for (const f of forms) {
      const was = st.forms[f.id] || {};
      // Meta says how many leads each form has. Most checks stop there; once an hour every form is read anyway.
      if (!whole && was.t && f.leads_count != null && was.n === f.leads_count) { was.name = clean(f.name, 160); was.status = f.status; continue; }
      const params = { limit: "100" };
      if (was.t) params.filtering = JSON.stringify([{ field: "time_created", operator: "GREATER_THAN", value: Math.floor((was.t - DAY) / 1000) }]);
      if (was.after) params.after = was.after; // the last check ran out of time part way through
      let done = false;
      while (!done && Date.now() - start < budget) {
        const r = await readLeads(c, f.id + "/leads", params), list = r.data || [];
        for (let i = 0; i < list.length; i += 10) added += (await Promise.all(list.slice(i, i + 10).map(raw => take(s, c, raw, f, ctx)))).filter(Boolean).length;
        const after = r.paging && r.paging.next && r.paging.cursors && r.paging.cursors.after;
        if (after) params.after = after; else done = true;
      }
      if (!done) unfinished = true;
      st.forms[f.id] = { name: clean(f.name, 160), status: f.status, n: done ? f.leads_count ?? null : null, t: done ? start : was.t || null, ...(done ? {} : { after: params.after }) };
    }
    for (const id of Object.keys(st.forms)) if (!forms.some(f => f.id === id)) delete st.forms[id];
    if (whole && !unfinished) st.whole = start;
    st.ok = new Date().toISOString(); st.problem = null; if (added) st.unnamed = !!ctx.unnamed;
  } catch (e) {
    if (!(e instanceof MetaError)) throw e;
    st.problem = { ...(st.problem || { since: st.last }), text: e.plain, detail: e.message, kind: e.kind };
    // These don't fix themselves, and quiet would mean lost leads. Say so once.
    if (["key", "allow", "leadaccess", "secret", "nosecret"].includes(e.kind) && !st.problem.told) {
      st.problem.told = true;
      try { await sendPush(s, { title: "Your ad leads have stopped", body: "Meta isn't sharing your leads with your client book. Open Connections to fix it.", tag: "meta" }); } catch {}
    }
  }
  if (added) st.lastLead = new Date().toISOString();
  // Someone may have turned the connection off, or changed the key, while this was running.
  const cur = await s.get("meta/conn", { type: "json" });
  if (cur && cur.since === c.since) await s.setJSON("meta/state", st);
  return { added, unfinished, problem: st.problem };
}

/* ---------- Meta calling us ---------- */
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };
export async function metaHook(req, url, s) {
  const c = await s.get("meta/conn", { type: "json" }), text = (t, code = 200) => new Response(t, { status: code, headers: { "content-type": "text/plain", "cache-control": "no-store", "x-content-type-options": "nosniff" } });
  if (!c || !c.secret) return text("not set up", 404);
  if (req.method === "GET") {
    const q = url.searchParams, ok = q.get("hub.mode") === "subscribe" && same(q.get("hub.verify_token") || "", c.verify);
    return ok ? text((q.get("hub.challenge") || "").replace(/[^\w-]/g, "").slice(0, 200)) : text("no", 403);
  }
  if (req.method !== "POST") return text("no", 405);
  const body = await req.text();
  if (body.length > 3e5 || !same(req.headers.get("x-hub-signature-256") || "", "sha256=" + createHmac("sha256", c.secret).update(body).digest("hex"))) return text("no", 403);
  let b = {}; try { b = JSON.parse(body); } catch {}
  const ids = new Set();
  for (const e of Array.isArray(b.entry) ? b.entry : []) for (const ch of e.changes || []) {
    const v = ch.value || {};
    if (ch.field === "leadgen" && String(v.page_id || e.id) === c.page.id && /^\d{1,30}$/.test(String(v.leadgen_id))) ids.add(String(v.leadgen_id));
  }
  if (!ids.size) return text("ok");
  await s.setJSON("meta/hook", { last: new Date().toISOString() });
  const ctx = newCtx(), forms = {};
  for (const id of ids) {
    try {
      const raw = await readLeads(c, id), f = raw.form_id;
      if (f && !forms[f]) { try { forms[f] = await asPage(c, f, { params: { fields: "id,name,questions" } }); } catch { forms[f] = { id: f }; } }
      await take(s, c, raw, forms[f] || {}, ctx);
    } catch (e) {
      // "Try again later" goes back to Meta for problems that pass. The 5-minute check picks up anything else.
      if (!(e instanceof MetaError) || ["busy", "down"].includes(e.kind)) { console.error("ad lead not read yet", e.kind || e.message); return text("later", 500); }
      console.error("ad lead not readable", e.kind, e.code);
    }
  }
  return text("ok");
}

/* ---------- the Connections page ---------- */
// Tells Meta to call us for each new lead on this page. It only starts once the app is published.
async function turnOnInstant(c, origin) {
  if (!c.secret) return { on: false, why: "" };
  try {
    await graph(c.app.id + "/subscriptions", c.app.id + "|" + c.secret, { method: "POST", params: { object: "page", callback_url: origin + "/api/crm/meta-webhook", fields: "leadgen", verify_token: c.verify, include_values: "true" }, wait: 15000 });
    await asPage(c, c.page.id + "/subscribed_apps", { method: "POST", params: { subscribed_fields: "leadgen" } });
    return { on: true };
  } catch (e) { return { on: false, why: e.message }; }
}
export async function connect(s, { token, secret, page }, origin) {
  const old = await s.get("meta/conn", { type: "json" });
  token = String(token || "").trim() || (old ? old.token : ""); secret = String(secret || "").trim() || (old ? old.secret : ""); // an empty box keeps what's saved
  if (!/^[\w.|-]{40,700}$/.test(token)) return { error: "That doesn't look like a Meta key. It's one long line of letters and numbers that starts with EAA." };
  if (secret && !/^[0-9a-f]{32}$/i.test(secret)) return { error: "That doesn't look like an app secret. It's 32 letters and numbers. You can leave it empty and add it later." };
  try {
    let info = {};
    try { info = (await graph("debug_token", token, { params: { input_token: token } })).data || {}; } catch (e) { if (["key", "down"].includes(e.kind)) throw e; }
    if (info.is_valid === false) throw new MetaError({ code: 190, message: (info.error || {}).message || "This key isn't valid" });
    let app = { id: String(info.app_id || ""), name: clean(info.application, 80) };
    if (!app.id) { const a = await graph("app", token, { params: { fields: "id,name" } }); app = { id: String(a.id), name: clean(a.name, 80) }; }
    if (secret) await graph("me", token, { secret, params: { fields: "id" } }); // fails here if the secret belongs to another app
    const missing = info.scopes ? Object.keys(NEED).filter(k => !info.scopes.includes(k)) : [];
    if (missing.length) return { error: "The key is missing a permission, so it can't " + NEED[missing[0]] + ". Make a new key and tick: " + missing.join(", ") + ".", missing };
    // A key made for a person ends after an hour or two. With the app secret it can be swapped for one that lasts.
    if (info.type === "USER" && info.expires_at) {
      if (!secret) return { error: "This key only lasts a short time. Add the app secret too (step 5), so it can be swapped for a lasting one." };
      token = (await graph("oauth/access_token", token, { params: { grant_type: "fb_exchange_token", client_id: app.id, client_secret: secret, fb_exchange_token: token } })).access_token;
    }
    const pages = info.type === "PAGE" ? [{ ...(await graph("me", token, { secret, params: { fields: "id,name" } })), access_token: token }]
      : ((await graph("me/accounts", token, { secret, params: { fields: "id,name,access_token", limit: "100" } })).data || []).filter(p => p.access_token);
    if (!pages.length) return { error: "The key works, but it can't see any of your Facebook pages. Make a new key and choose your page in the Facebook window (step 3), then try again." };
    const want = page || (old && old.page.id), pick = pages.find(p => p.id === String(want)) || (!page && pages.length === 1 ? pages[0] : null);
    if (!pick) return { pages: pages.map(p => ({ id: p.id, name: clean(p.name, 120) })) };
    const ends = info.type === "USER" ? info.data_access_expires_at : info.expires_at;
    const c = { token, pageToken: pick.access_token, secret, app, page: { id: String(pick.id), name: clean(pick.name, 120) }, verify: randomBytes(18).toString("hex"),
      ends: ends ? new Date(ends * 1000).toISOString() : null, adNames: !info.scopes || ["ads_read", "ads_management"].some(k => info.scopes.includes(k)), since: new Date().toISOString() };
    // Try the two things it needs before saving anything.
    const forms = await getForms(c);
    if (forms[0]) await asPage(c, forms[0].id + "/leads", { params: { fields: "id", limit: "1" } });
    await s.setJSON("meta/conn", c); // saved first, because Meta checks our address while turning on instant leads
    if (old && old.page.id !== c.page.id) await s.delete("meta/state");
    c.instant = await turnOnInstant(c, origin);
    await s.setJSON("meta/conn", c);
    const r = await pullMeta(s, { all: true, budget: 15000 });
    return { ok: true, added: r ? r.added : 0 };
  } catch (e) {
    if (!(e instanceof MetaError)) throw e;
    return { error: e.plain, detail: e.message.replaceAll(token, "…") };
  }
}
export async function disconnect(s) {
  const c = await s.get("meta/conn", { type: "json" });
  if (c && c.secret) try { await asPage(c, c.page.id + "/subscribed_apps", { method: "DELETE" }); } catch {}
  await s.delete("meta/conn"); // meta/state and meta/seen stay, so connecting again carries on where it left off
}

// What the app needs to show: never the key or the secret.
export async function metaStatus(s) {
  const c = await s.get("meta/conn", { type: "json" });
  if (!c) return { on: false };
  const st = (await s.get("meta/state", { type: "json" })) || {}, hook = await s.get("meta/hook", { type: "json" }), now = Date.now(), p = st.problem;
  const daysLeft = c.ends ? Math.floor((new Date(c.ends) - now) / DAY) : null;
  const warn = p && (!["busy", "down"].includes(p.kind) || now - new Date(p.since) > HOUR) ? p.text
    : daysLeft !== null && daysLeft < 10 ? (daysLeft < 0 ? "The Meta key has ended. Make a new one and paste it in." : "The Meta key ends in " + daysLeft + (daysLeft === 1 ? " day" : " days") + ". Make a new one and paste it in.") : "";
  return { on: true, page: c.page.name, app: c.app.name, since: c.since, ends: c.ends, adNames: c.adNames && !st.unnamed, instant: !!(c.instant && c.instant.on), instantWhy: (c.instant || {}).why || "",
    hasSecret: !!c.secret, called: hook ? hook.last : null, last: st.last || null, ok: st.ok || null, lastLead: st.lastLead || null, warn, detail: warn && p ? p.detail : "",
    stale: !st.last || now - new Date(st.last) > 10 * 6e4,
    forms: Object.entries(st.forms || {}).map(([id, f]) => ({ id, name: f.name, status: f.status, n: f.n })) };
}
