/* Client book (/crm/): contacts, pipeline, deal desk, Meta leads.
   Data lives in Netlify Blobs behind /api/crm (netlify/functions/crm.mjs). The PIN is checked on the server.
   The whole book is one JSON document; every change saves it a moment later. New website and Meta leads arrive
   in a separate inbox on the server and are folded in here when the book loads. */
(function () {
"use strict";
// Lists you can change in ⋯ > Customize are "let": applySettings() fills them from db.settings.lists, or the defaults.
let STAGES = ["New lead", "Contacted", "Showing homes", "Offer out", "Firm deal", "Closed"];
// Lead status lives inside "Contacted": c.cold holds the status. Moving to any other stage clears it.
// Hot and Warm stay in the Contacted column. The "parked" ones sit in their own box under it.
const LEAD = [
  { k: "Hot", d: "Ready to move in the next 30 days", follow: 1, note: "Hot lead: book a showing or meeting", parked: false },
  { k: "Warm", d: "Planning to move in 1 to 3 months", follow: 7, note: "Warm lead: check in", parked: false },
  { k: "Nurture", d: "Waiting to buy or sell, 3 to 12 months or more", follow: 60, note: "Nurture: check in on their plans", parked: true },
  { k: "No answer", d: "Tried a few times, no reply yet", follow: 14, note: "Try again: no answer so far", parked: true },
  { k: "Cold", d: "Not interested right now", follow: 180, note: "Cold lead: see if anything changed", parked: true },
  { k: "Bad info", d: "Fake or wrong number or email", follow: null, parked: true },
  { k: "Do not contact", d: "Asked not to be contacted", follow: null, parked: true }];
const LEADK = Object.fromEntries(LEAD.map(l => [l.k, l]));
const PARKED = LEAD.filter(l => l.parked).map(l => l.k);
// Names used by the first version of cold leads.
const LEAD_OLD = { "Not interested": "Cold", "Fake or wrong number": "Bad info", "Waiting to buy or sell later": "Nurture" };
let SOURCES = ["Home search", "Contact form", "Meta ad", "Google ad", "AgentLocator", "Referral", "Open house", "Instagram", "Past client", "Sphere", "Sign call", "Import", "Other"];
const KINDS = { call: "Call", text: "Text", email: "Email", showing: "Showing", note: "Note" };
const KI = { call: "C", text: "T", email: "E", showing: "S", note: "N" };
// Your brokerage's required paperwork ("Required Deals Paperwork", updated Nov 29, 2024): [key, form, document, one Y per column of reps].
const PAPER = {
  "res-sale": { label: "Residential sale or purchase", reps: ["Seller", "Buyer", "Both sides (multiple rep)", "Rep seller/buyer with an SRP", "Self Rep Party - Sale", "Self Rep Party - Purchase", "Referral", "New home (builder)"],
    docs: [
      ["agr", "100/101", "Agreement (Residential)", "YYYYYY.."],
      ["builder", "Builder", "Agreement to Cooperate", ".......Y"],
      ["brda", "371", "Buyer Designated Rep Agreement", ".YY....."],
      ["blaw", "", "Buyer's lawyer", ".YYY.Y.."],
      ["coop", "320", "Confirmation of Cooperation", "YYYYYY.."],
      ["dep", "", "Deposit Receipt", "YYYYYY.."],
      ["fin-bi", "630", "Fintrac - Buyer Individual", ".YYY.Y.."],
      ["fin-bpep", "634", "Fintrac - Buyer Politically Exposed Person", ".YYY.Y.."],
      ["fin-rof", "635", "Fintrac - Receipt of Funds", ".YYY.Y.."],
      ["fin-si", "630", "Fintrac - Seller Individual", "Y.YYY..."],
      ["fin-spep", "634", "Fintrac - Seller Politically Exposed Person", "Y.YYY..."],
      ["mls", "", "MLS numbers for reporting", "Y.YY...."],
      ["mr-b", "326", "Multiple Rep Acknowledgement & Consent - Buyer", "..Y....."],
      ["mr-s", "325", "Multiple Rep Acknowledgement & Consent - Seller", "..Y....."],
      ["srp-b", "Webforms", "RECO - Info & Disclosure to Self Rep Party - Buyer", "...Y.Y.."],
      ["srp-s", "Webforms", "RECO - Info & Disclosure to Self Rep Party - Seller", "....Y..."],
      ["guide-b", "Webforms", "RECO - Info Guide Residential - Buyer", ".YYY.Y.."],
      ["guide-s", "Webforms", "RECO - Info Guide Residential - Seller", "Y.YYY..."],
      ["referral", "641/RE/MAX", "Referral Agreement", "......Y."],
      ["schb", "Office", "Schedule B (only when we hold the deposit)", "Y.YYY..."],
      ["slaw", "", "Seller's lawyer", "Y.YYY..."],
      ["trade", "Office", "Trade Sheet", "YYYYYYYY"]] },
  "res-lease": { label: "Residential lease", reps: ["Landlord only", "Tenant only", "Both sides (multiple rep)", "Lease SRP - Tenant", "Rep landlord/tenant with an SRP", "Lease SRP - Landlord"],
    docs: [
      ["agr", "400", "Agreement to Lease", "YYYYYY"],
      ["coop", "324", "Confirmation of Cooperation", "YYYYYY"],
      ["dep", "", "Deposit Receipt", "YYYYYY"],
      ["mls", "", "MLS numbers for reporting", "Y.Y.Y."],
      ["mr-l", "327", "Multiple Rep - Acknowledgement & Consent Landlord", "..Y..."],
      ["mr-t", "328", "Multiple Rep - Acknowledgement & Consent Tenant", "..Y..."],
      ["ota", "Webforms", "Ontario Tenancy Agreement - Residential Leases only", "YYYYYY"],
      ["srp-l", "Webforms", "RECO - Info & Disclosure to Self Rep Party - Landlord", ".....Y"],
      ["srp-t", "Webforms", "RECO - Info & Disclosure to Self Rep Party - Tenant", "...YY."],
      ["guide-l", "Webforms", "RECO - Info Guide Residential - Landlord", "Y.Y.YY"],
      ["guide-t", "Webforms", "RECO - Info Guide Residential - Tenant", ".YYYY."],
      ["schb", "Office", "Schedule B (only when we hold the deposit)", "Y.Y.YY"],
      ["trda", "372", "Tenant Designated Rep Agreement", ".YY..."],
      ["trade", "Office", "Trade Sheet", "YYYYYY"]] },
  "com-sale": { label: "Commercial sale or purchase", reps: ["Seller", "Buyer", "Both sides (multiple rep)", "Rep seller/buyer with an SRP", "Self Rep Party - Sale", "Self Rep Party - Purchase"],
    docs: [
      ["agr", "500/501/502", "Agreement (Commercial)", "YYYYYY"],
      ["brc", "596", "Buyer Rep Commercial \"Designated Agent\"", ".YY..."],
      ["blaw", "", "Buyer's lawyer", ".YYY.Y"],
      ["coop", "320", "Confirmation of Cooperation", "YYYYYY"],
      ["dep", "", "Deposit Receipt", "YYYYYY"],
      ["fin-bbo", "636", "Fintrac - Buyer Beneficial Ownership", ".YYY.Y"],
      ["fin-bcorp", "631", "Fintrac - Buyer Corporate Fintrac", ".YYY.Y"],
      ["fin-bi", "630", "Fintrac - Buyer Individual", ".YYY.Y"],
      ["fin-bpep", "634", "Fintrac - Buyer Politically Exposed Person", ".YYY.Y"],
      ["fin-bart", "", "Fintrac - Buyer Articles of Incorporation", ".YYY.Y"],
      ["fin-rof", "635", "Fintrac - Receipt of Funds", ".YYY.Y"],
      ["fin-scorp", "631", "Fintrac - Seller Corporate Fintrac", "Y.YYY."],
      ["fin-si", "630", "Fintrac - Seller Individual", "Y.YYY."],
      ["fin-spep", "634", "Fintrac - Seller Politically Exposed Person", "Y.YYY."],
      ["fin-sart", "", "Fintrac - Seller Articles of Incorporation", "Y.YYY."],
      ["fin-sbo", "636", "Fintrac - Seller Beneficial Ownership", "Y.YYY."],
      ["mls", "", "MLS numbers for reporting", "Y.YY.."],
      ["mr-b", "326", "Multiple Rep Acknowledgement & Consent - Buyer", "..Y..."],
      ["mr-s", "325", "Multiple Rep Acknowledgement & Consent - Seller", "..Y..."],
      ["srp-b", "Webforms", "RECO - Info & Disclosure to Self Rep Party - Buyer", "...Y.Y"],
      ["srp-s", "Webforms", "RECO - Info & Disclosure to Self Rep Party - Seller", "....Y."],
      ["guide-b", "Webforms", "RECO - Info Guide Residential - Buyer", ".YYY.Y"],
      ["guide-s", "Webforms", "RECO - Info Guide Residential - Seller", "Y.YYY."],
      ["schb", "Office", "Schedule B (only when we hold the deposit)", "Y.YYY."],
      ["slaw", "", "Seller's lawyer", "Y.YYY."],
      ["trade", "Office", "Trade Sheet", "YYYYYY"]] },
  "com-lease": { label: "Commercial lease", reps: ["Landlord only", "Tenant only", "Both sides (double end)", "Lease SRP - Tenant", "Rep landlord/tenant with an SRP", "Lease SRP - Landlord"],
    docs: [
      ["agr", "510", "Agreement to Lease", "YYYYYY"],
      ["coop", "324", "Confirmation of Cooperation", "YYYYYY"],
      ["dep", "", "Deposit Receipt", "YYYYYY"],
      ["mls", "", "MLS numbers for reporting", "Y.Y.Y."],
      ["mr-l", "327", "Multiple Rep - Acknowledgement & Consent - Landlord", "..Y..."],
      ["mr-t", "328", "Multiple Rep - Acknowledgement & Consent - Tenant", "..Y..."],
      ["srp-l", "Webforms", "RECO - Info & Disclosure to Self Rep Party - Landlord", ".....Y"],
      ["srp-t", "Webforms", "RECO - Info & Disclosure to Self Rep Party - Tenant", "...YY."],
      ["guide-l", "Webforms", "RECO - Info Guide Residential - Landlord", "Y.Y.YY"],
      ["guide-t", "Webforms", "RECO - Info Guide Residential - Tenant", ".YYYY."],
      ["schb", "Office", "Schedule B (only when we hold the deposit)", "Y.Y.YY"],
      ["trc", "597", "Tenant Rep Commercial \"Designated Agent\"", ".YY..."],
      ["trade", "Office", "Trade Sheet", "YYYYYY"]] }
};
// Deal steps that sit under the brokerage list (things to get done, not forms to submit).
let BUY_STEPS = ["Deposit delivered", "Financing condition waived", "Inspection condition waived", "Notice of fulfillment signed", "Lawyer details sent", "Closing and commission paid"];
let SELL_STEPS = ["Listing agreement", "Property info and photos", "Listed on MLS", "Offer accepted", "Deposit received", "Conditions waived by buyer", "Lawyer details sent", "Closing and commission paid"];
let LEASE_STEPS = ["Deposit delivered", "Lease signed by everyone", "Keys and move-in arranged", "Commission paid"];
const isLease = d => /lease/.test(d.kind || "");
const sideOf = d => d.side === "Seller" ? "s" : "b";
const partyOf = d => isLease(d) ? (d.side === "Seller" ? "l" : "t") : sideOf(d);
const defaultRep = d => d.side === "Seller" ? 0 : 1;
const paperFor = d => PAPER[d.kind] ? PAPER[d.kind].docs.filter(x => x[3][+d.rep] === "Y") : [];
// Who the chase-up email for a missing item goes to: the other agent (only when there is one) or your own client.
function askFor(d, k) {
  const s = sideOf(d), single = [0, 1].includes(+d.rep);
  if (single && (k === "agr" || k === "coop" || (k === "dep" && s === "b"))) return "agent";
  if ((k === "blaw" && s === "b") || (k === "slaw" && s === "s") || k === "fin-" + s + "i" || k === "fin-" + s + "pep") return "client";
  return "";
}
// Rebuild the brokerage part of a deal's checklist for its deal type and who you represent. Ticks, files and your
// own steps are kept; a ticked item that no longer applies moves down to the steps instead of disappearing.
function syncPaperwork(d) {
  if (!PAPER[d.kind]) return;
  if (!(+d.rep < PAPER[d.kind].reps.length)) d.rep = defaultRep(d);
  const docs = d.docs || [], old = docs.filter(x => x.req), steps = docs.filter(x => !x.req);
  const want = paperFor(d), keys = want.map(x => x[0]);
  const req = want.map(([k, f, nm]) => { const o = old.find(x => x.k === k) || { done: false, req: 1, k }; o.d = nm; o.f = f; o.ask = askFor(d, k); return o; });
  const kept = old.filter(x => !keys.includes(x.k) && x.done).map(x => ({ d: x.d, done: true }));
  d.docs = [...req, ...kept, ...steps];
  autoTick(d);
}
function autoTick(d) {
  const set = (k, why) => { const x = (d.docs || []).find(y => y.req && y.k === k); if (x && !x.done) { x.done = true; x.by = why; } };
  if (d.mls) set("mls", "MLS number is on the deal");
  if (d.lawyer) set(sideOf(d) === "b" ? "blaw" : "slaw", "Lawyer is on the deal");
  if (d.lawyer2) set(sideOf(d) === "b" ? "slaw" : "blaw", "Lawyer is on the deal");
}
// Open deals made before the brokerage list get it once. Old items that match a form carry their tick across.
function migrateDeals() {
  let n = 0;
  for (const d of db.deals) {
    if (d.kind || d.status === "Closed") continue;
    d.kind = "res-sale"; d.rep = defaultRep(d);
    const old = d.docs || [], carry = {};
    for (const [nm, k] of [["Buyer representation agreement", "brda"], ["Agreement of purchase and sale", "agr"], ["FINTRAC ID check", "fin-" + sideOf(d) + "i"]]) {
      const i = old.findIndex(x => x.d === nm); if (i < 0) continue; if (old[i].done) carry[k] = true; old.splice(i, 1); }
    d.docs = old; syncPaperwork(d);
    d.docs.forEach(x => { if (x.req && carry[x.k]) x.done = true; });
    (d.ups = d.ups || []).unshift({ t: nowISO(), src: "note", x: "Paperwork list set to your brokerage's required documents (residential, " + PAPER[d.kind].reps[d.rep].toLowerCase() + "). Change the deal type on the deal if that's not right." });
    n++;
  }
  return n;
}
// Which checklist item a document is, from its file name (or the email subject when it was the only attachment).
const pty = (t, d) => /tenant/.test(t) ? "t" : /landlord/.test(t) ? "l" : /buyer|purchaser/.test(t) ? (isLease(d) ? "t" : "b") : /seller|vendor/.test(t) ? (isLease(d) ? "l" : "s") : partyOf(d);
const bs = (t, d) => /buyer|purchaser/.test(t) ? "b" : /seller|vendor/.test(t) ? "s" : sideOf(d);
const DOC_RULES = [
  [/schedule[\s_-]*b\b/, () => "schb"],
  [/trade[\s_-]*(record[\s_-]*)?sheet/, () => "trade"],
  [/confirmation[\s_-]*of[\s_-]*co-?op|\bcoc\b|form[\s_#-]*32[04]\b/, () => "coop"],
  [/articles[\s_-]*of[\s_-]*incorp/, (t, d) => "fin-" + bs(t, d) + "art"],
  [/fintrac|form[\s_#-]*63[0-6]\b|\bid[\s_-]*(check|verif)|identification/, (t, d) => { const w = bs(t, d);
    return /pep|politically|\b634\b/.test(t) ? "fin-" + w + "pep" : /receipt[\s_-]*of[\s_-]*funds|\b635\b/.test(t) ? "fin-rof" : /beneficial|\b636\b/.test(t) ? "fin-" + w + "bo" : /corporat|\b631\b/.test(t) ? "fin-" + w + "corp" : "fin-" + w + "i"; }],
  [/multiple[\s_-]*rep|form[\s_#-]*32[5-8]\b/, (t, d) => "mr-" + pty(t, d)],
  [/self[\s_-]*rep|\bsrp\b|info(rmation)?[\s_-]*(&|and)[\s_-]*disclosure/, (t, d) => "srp-" + pty(t, d)],
  [/info(rmation)?[\s_-]*guide|\breco\b/, (t, d) => "guide-" + pty(t, d)],
  [/referral/, () => "referral"],
  [/agreement[\s_-]*to[\s_-]*co-?operate|builder/, () => "builder"],
  [/tenant[\s_-]*(designated[\s_-]*)?rep|form[\s_#-]*(372|597)\b/, (t, d) => /com/.test(d.kind) ? "trc" : "trda"],
  [/buyer[\s_-]*(designated[\s_-]*)?rep|buyer[\s_-]*representation|\bbra\b|\bbrda\b|form[\s_#-]*(371|596)\b/, (t, d) => /com/.test(d.kind) ? "brc" : "brda"],
  [/standard[\s_-]*(form[\s_-]*of[\s_-]*)?lease|tenancy[\s_-]*agreement|form[\s_#-]*2229/, () => "ota"],
  [/deposit|bank[\s_-]*draft|wire[\s_-]*confirm/, () => "dep"],
  [/\baps\b|agreement[\s_-]*of[\s_-]*purchase|purchase[\s_-]*(and|&)[\s_-]*sale|agreement[\s_-]*to[\s_-]*lease|\batl\b|form[\s_#-]*(100|101|400|500|501|502|510)\b|accepted[\s_-]*offer|signed[\s_-]*offer/, () => "agr"],
];
function matchDoc(d, text) {
  const t = String(text || "").toLowerCase();
  if (!t) return null;
  for (const [re, fn] of DOC_RULES) if (re.test(t)) { const k = fn(t, d), x = (d.docs || []).find(y => y.req && y.k === k && !y.done) || (d.docs || []).find(y => y.req && y.k === k); if (x) return x; }
  return null;
}
// A document arrived (uploaded or from Gmail): keep it on the deal and tick the checklist item it matches.
function fileArrived(d, f, src = {}) {
  d.files = d.files || []; d.ups = d.ups || [];
  if (d.files.some(x => x.id === f.id)) return null;
  d.files.push(f);
  const x = matchDoc(d, f.name) || (src.single ? matchDoc(d, src.subject) : null);
  const ticked = x && !x.done ? x : null;
  if (ticked) { ticked.done = true; ticked.got = { file: f.id, name: f.name, from: src.from || "", t: f.t }; delete ticked.by; }
  d.ups.unshift({ t: f.t || nowISO(), src: src.from ? "email" : "note", x: (src.from ? "Filed " + f.name + " from an email by " + src.from : "Attached " + f.name) + (ticked ? " and ticked " + ticked.d : "") });
  return ticked;
}
const paperMissing = d => (d.docs || []).filter(x => x.req && !x.done);
const paperDue = d => ["Conditional", "Firm"].includes(d.status) || (d.status === "Closed" && (d.close || "") >= rel(-60));
const DSTAT = ["Listing", "Offer in", "Conditional", "Firm", "Closed"];
const DAY = 864e5;
const VIEWS = ["today", "pipeline", "deals", "meta", "contacts", "partners", "import"];
// Follow-up plans: each step is [day after the plan starts, what to do]. Ticking a follow-up done moves to the next step.
let PLANS = {
  "New buyer lead": [[0, "Call: intro and what they're looking for"], [1, "Text: thanks for chatting, send 3 listings"], [3, "Call: check in on the listings, offer a showing"], [7, "Email: buyer guide and pre-approval contacts"], [14, "Call: anything new? book showings"], [30, "Text: market update for their area"], [60, "Call: monthly check-in"]],
  "New seller lead": [[0, "Call: intro and their plans"], [1, "Email: home value estimate and recent sales nearby"], [3, "Call: book a walk-through"], [7, "Text: home prep tips"], [14, "Call: check in, timing to list"], [30, "Email: market update"]],
  "Past client": [[0, "Text: say hi and ask how the home is"], [90, "Call: quarterly check-in"], [180, "Email: what their home is worth now"], [270, "Call: quarterly check-in"], [365, "Text: home anniversary wishes"]],
  "Cold lead revival": [[0, "Text: still looking? quick update"], [7, "Email: new listings in their range"], [21, "Call: check in"], [45, "Text: market update"]],
};
const CHECKIN_DAYS = 90;
let PARTNER_KINDS = ["Mortgage agent", "Lawyer", "Home inspector", "Stager", "Contractor", "Agent (referrals)", "Other"];
const TYPES = ["Buyer", "Seller", "Both", "Tenant", "Landlord"];
const AGR_TYPES = ["Buyer representation", "Listing agreement", "Tenant representation", "Landlord listing", "Other"];
// Email consent under Canada's anti-spam law (CASL): an inquiry allows 6 months, a deal 2 years, a clear yes until they unsubscribe.
const CONSENT = [["", "Not recorded"], ["express", "They said yes to emails"], ["inquiry", "They asked about a property or your services"], ["deal", "You did a deal with them"], ["unsub", "Unsubscribed or asked to stop"]];
const DEF = { mid: STAGES.slice(2, -1), sources: SOURCES.slice(), buy: BUY_STEPS.slice(), sell: SELL_STEPS.slice(), lease: LEASE_STEPS.slice(),
  plans: JSON.parse(JSON.stringify(PLANS)), kinds: PARTNER_KINDS.slice(), lead: Object.fromEntries(LEAD.map(l => [l.k, { follow: l.follow, note: l.note || "" }])) };
const lists = () => ((db.settings = db.settings || {}).lists = db.settings.lists || {});
const midStages = () => STAGES.slice(2, -1);
function applySettings() {
  const L = (db && db.settings && db.settings.lists) || {};
  STAGES = ["New lead", "Contacted", ...(L.mid || DEF.mid), "Closed"];
  SOURCES = L.sources || DEF.sources; BUY_STEPS = L.buy || DEF.buy; SELL_STEPS = L.sell || DEF.sell; LEASE_STEPS = L.lease || DEF.lease;
  PLANS = L.plans || DEF.plans; PARTNER_KINDS = L.kinds || DEF.kinds;
  LEAD.forEach(l => { const o = (L.lead || {})[l.k] || DEF.lead[l.k]; l.follow = o.follow; l.note = o.note; });
}

const $id = id => document.getElementById(id);
const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const iso = d => { const x = new Date(d); return x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0"); };
const rel = n => iso(today().getTime() + n * DAY);
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const money = n => n ? "$" + Number(n).toLocaleString("en-CA") : "";
const num = v => +String(v || "").replace(/[^\d]/g, "") || 0;
const nowISO = () => new Date().toISOString();
const store = (k, v) => { try { v === undefined ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} };
const load = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };

let db = null, etag = null, pendingAck = [], view = "today";
let base = null;   // the book as it was last loaded or saved, to tell which changes were made on this device
let dirty = false; // true while this device has changes the server doesn't

/* ---------- server ---------- */
// The pass from signing in. It is only ever kept here, never saved in the browser, so every visit starts at the PIN.
let pass = "";
const server = (path, opts = {}) => fetch("/api/crm/" + path, { ...opts, headers: { "content-type": "application/json", ...opts.headers, "x-crm-session": pass } });
async function api(path, opts) {
  const r = await server(path, opts);
  let body = {};
  try { body = await r.json(); } catch (e) {}
  return { status: r.status, body };
}
function setState(t, bad) { const s = $id("saveState"); s.textContent = t; s.classList.toggle("bad", !!bad); }

async function fetchBook() {
  const r = await api("data");
  if (r.status === 401) { lock(); return false; }
  if (r.status !== 200) { setState("Can't reach the server", true); return false; }
  const fresh = !r.body.db;
  db = r.body.db || { contacts: [], deals: [], meta: [], v: 1 };
  db.contacts = db.contacts || []; db.deals = db.deals || []; db.meta = db.meta || []; db.partners = db.partners || [];
  base = CRMMerge.copy(db); dirty = false;
  applySettings();
  db.contacts.forEach(c => { if (LEAD_OLD[c.cold]) c.cold = LEAD_OLD[c.cold]; });
  etag = r.body.etag; metaNow = r.body.meta || metaNow;
  const moved = migrateDeals();
  const n = foldInbox(r.body.inbox || []);
  const tidied = tidyPhones();
  if (fresh || moved || tidied || (r.body.inbox || []).length) queueSave(0);
  if (n) toast(n === 1 ? "1 new lead came in" : n + " new leads came in");
  return true;
}

// Every phone number in the book in the same format, however it got here. True if any changed.
function tidyPhones() {
  let changed = false;
  const tidy = (o, k, fn) => { if (!o[k]) return; const v = fn(o[k]); if (v !== o[k]) { o[k] = v; changed = true; } };
  [db.contacts, db.partners || [], db.meta].forEach(list => list.forEach(x => tidy(x, "phone", CRMPhone.format)));
  db.deals.forEach(d => ["otherAgent", "lawyer", "lawyer2"].forEach(k => tidy(d, k, CRMPhone.inText)));
  return changed;
}
// Phone boxes format as you type; other boxes and notes tidy any number in them when you leave the box.
document.addEventListener("input", e => { const el = e.target;
  if (el.type !== "tel" || /^delete/.test(e.inputType || "") || el.selectionStart !== el.value.length) return;
  const v = CRMPhone.typing(el.value); if (v !== el.value) el.value = v; });
document.addEventListener("change", e => { const el = e.target;
  const fn = el.type === "tel" ? CRMPhone.format : !el.readOnly && !["paste", "au-body", "mlKey", "mlSecret"].includes(el.id) && (el.type === "textarea" || (el.type === "text" && sheet.contains(el))) ? CRMPhone.inText : null;
  if (fn) { const v = fn(el.value); if (v !== el.value) el.value = v; } }, true); // before the box's own handler saves it

function foldInbox(items) {
  let n = 0;
  const seen = db.seen = db.seen || [];
  for (const it of items) {
    if (pendingAck.includes(it.id)) continue;
    pendingAck.push(it.id);
    if (seen.includes(it.id)) continue; // another device already added it
    seen.push(it.id); if (seen.length > 400) seen.splice(0, seen.length - 400);
    n++;
    if (it.kind === "email") {
      db.mail = db.mail || { last: null, recent: [] };
      if (!db.mail.last || it.checkedAt > db.mail.last) db.mail.last = it.checkedAt;
      for (const m of it.items || []) {
        const d = db.deals.find(x => x.id === m.deal); if (!d) continue;
        d.mailIds = d.mailIds || []; if (m.id && d.mailIds.includes(m.id)) continue;
        if (m.id) d.mailIds.push(m.id);
        d.ups = d.ups || [];
        d.ups.unshift({ t: m.date || it.checkedAt, src: "email", x: m.subject + " (from " + shortFrom(m.from) + ")" + (m.snippet ? ": " + m.snippet.slice(0, 180) : "") });
        db.mail.recent.unshift({ deal: d.id, subject: m.subject, from: shortFrom(m.from), t: m.date || it.checkedAt });
      }
      db.mail.recent = db.mail.recent.slice(0, 12);
      n--; continue;
    }
    if (it.kind === "file") {
      n--; const d = db.deals.find(x => x.id === it.deal); if (!d) continue;
      fileArrived(d, { id: it.fid, name: it.name || "Attachment", size: it.size || 0, type: it.type || "", t: it.date || it.received || nowISO(), via: "email" }, { from: shortFrom(it.from || ""), subject: it.subject || "", single: !!it.single });
      continue;
    }
    if (it.kind === "chase") {
      n--;
      for (const c of it.items || []) { const d = db.deals.find(x => x.id === c.deal); if (!d) continue;
        const names = []; (d.docs || []).forEach(x => { if (x.req && (c.docs || []).includes(x.k)) { x.chased = { who: c.who, t: it.received }; names.push(x.d); } });
        d.chaseDone = it.received;
        (d.ups = d.ups || []).unshift({ t: it.received, src: "email", x: "Wrote a chase-up email to " + c.who + " (" + c.to + ") asking for: " + names.join(", ") + ". It's waiting in your Gmail Drafts." }); }
      continue;
    }
    if (it.kind === "reply") {
      n--; const c = db.contacts.find(x => x.id === "in-" + it.lead) || findContact(it.email); if (!c) continue;
      logOnce(c, { id: "r-" + it.lead, t: it.received || nowISO(), k: "note", auto: "reply", x: "Automatic reply sent: \"" + (it.subject || "") + "\"" });
      continue;
    }
    const ad = it.kind === "meta" || it.kind === "google";
    if (ad) {
      const m = { id: "ad-" + it.id, first: it.first || "", last: it.last || "", phone: it.phone || "", email: it.email || "", ad: it.ad || "", campaign: it.campaign || "", t: it.received || nowISO(), a: it.answers || {}, isNew: true, auto: true, via: it.kind === "google" ? "Google" : "Meta",
        ...(it.form ? { form: it.form, formId: it.formId, adset: it.adset || "", platform: it.platform || "", organic: !!it.organic, ticks: it.ticks || [] } : {}) };
      db.meta.push(m);
      // A test from the ad platform, or a form with no way to reach anyone, stays out of the client book.
      if (!m.a["Test lead"] && (m.phone || m.email)) adToContact(m, it.id);
      continue;
    }
    const source = it.kind === "search" ? "Home search" : "Contact form";
    const note = it.kind === "search" ? "Asked for a listing alert" + (it.consent ? " (agreed to be contacted)" : "") + "." + (it.message ? " Looking for: " + it.message : "")
      : "Sent the contact form" + (it.reason ? " about " + it.reason.toLowerCase() : "") + "." + (it.message ? " Message: " + it.message : "");
    const type = it.reason === "Buying" ? "Buyer" : it.reason === "Both" ? "Both" : it.kind === "search" ? "Buyer" : "Seller";
    leadToContact({ inbox: it.id, first: it.first, last: it.last, phone: it.phone, email: it.email, t: it.received, type, source, note,
      tags: it.reason === "Home value" ? ["Home evaluation"] : [], again: "Reply to new " + source.toLowerCase() + " request",
      consent: { type: it.consent ? "express" : "inquiry", how: it.consent ? "Ticked yes on the home search sign-up" : "Sent a request from your website" } });
  }
  return n;
}

// Someone already in the book with this email or phone number.
function findContact(email, phone, notId) {
  const em = String(email || "").trim().toLowerCase(), ph = digits(phone);
  return db.contacts.find(c => c.id !== notId && ((em && (c.email || "").trim().toLowerCase() === em) || (ph && digits(c.phone) === ph)));
}
const logOnce = (c, entry) => { c.log = c.log || []; if (!c.log.some(l => l.id === entry.id)) c.log.unshift(entry); };
// Every lead comes through here: it joins the contact they already have, or becomes a new one on the right follow-up plan.
// Ids come from the lead itself, so two devices adding the same lead end up with one contact.
function leadToContact(l) {
  const t = l.t || nowISO(), entry = { id: "l-" + l.inbox, t, k: "note", x: l.note };
  const found = findContact(l.email, l.phone);
  if (found) {
    logOnce(found, entry);
    if (!found.email && l.email) found.email = l.email;
    if (!found.phone && l.phone) found.phone = l.phone;
    if (!found.ad && l.ad) found.ad = l.ad;
    found.crit = { ...(l.crit || {}), ...Object.fromEntries(Object.entries(found.crit || {}).filter(([, v]) => v)) }; // only fills in what was empty
    found.tags = [...new Set((found.tags || []).concat(l.tags || []))];
    if (l.consent.type === "express" && !["express", "unsub"].includes((found.consent || {}).type)) found.consent = { ...l.consent, date: t.slice(0, 10) };
    if (!found.follow || found.follow > rel(0)) { found.follow = rel(0); found.followNote = l.again; }
    return { c: found, fresh: false };
  }
  const c = { id: "in-" + l.inbox, first: l.first || "", last: l.last || "", phone: l.phone || "", email: l.email || "", type: l.type, source: l.source, stage: "New lead",
    tags: l.tags || [], follow: rel(0), followNote: "Call new lead", crit: l.crit || {}, log: [entry], created: t, consent: { ...l.consent, date: t.slice(0, 10) }, ...(l.ad ? { ad: l.ad } : {}) };
  db.contacts.push(c);
  const plan = c.type === "Seller" ? "New seller lead" : "New buyer lead";
  if (autoSet().plan !== false && PLANS[plan]) startPlan(c, plan, "p-" + l.inbox);
  return { c, fresh: true };
}
const autoSet = () => (db.settings && db.settings.auto) || {};
const YES = /^\s*(y(es|eah|ep)?\b|i do\b|i am\b|i have\b|already)/i;
function adToContact(m, inbox) {
  // People can skip questions, so an answer may be missing or empty.
  const all = Object.entries(m.a || {}).filter(([, v]) => String(v || "").trim()), qa = all.filter(([k]) => !/^Consent box/.test(k));
  const text = JSON.stringify(qa), sell = /sell|worth|evaluation/i.test(text + " " + m.ad) && !/buy/i.test(text), g = m.via === "Google", crit = {}, tags = m.campaign ? [m.campaign] : [];
  for (const [k, v] of qa) {
    if (/pre-?approv/i.test(k)) crit.pre = /^y/i.test(v) ? "Yes" : /progress/i.test(v) ? "In progress" : "Not yet";
    else if (/realtor|\bagent\b|brokerage/i.test(k)) { if (YES.test(v)) tags.push("Has a realtor"); }
    else if (/bed ?room|\bbeds?\b/i.test(k)) crit.beds = v.replace(/\s*-?\s*bed ?rooms?\b|\s*-?\s*beds?\b/gi, "").trim() || v;
    else if (/timeline|when/i.test(k)) crit.when = v; else if (/\barea|where/i.test(k)) crit.areas = v;
  }
  const from = g ? "Google" : "Meta", ans = qa.map(([k, v]) => k + (/[?:.!]$/.test(k) ? " " : ": ") + v).join(", ");
  // A box they ticked themselves about hearing from you is a clear yes to emails. Anything else is an inquiry.
  const yes = (m.ticks || []).find(x => x.yes && !x.pre && /contact|touch|email|call|text|message|update|news|market|offer/i.test(x.text));
  const r = leadToContact({ inbox: inbox || m.id, first: m.first, last: m.last, phone: m.phone, email: m.email, t: m.t, type: sell ? "Seller" : "Buyer", source: from + " ad", crit, tags, ad: m.ad,
    note: (m.organic ? "Filled in your " + from + " form, not from an ad" : "Came in from a " + from + " ad" + (m.ad ? " (" + m.ad + ")" : "")) + "." + (ans ? " " + ans : ""),
    again: "Reply: they filled in your " + from + " ad",
    consent: yes ? { type: "express", how: "Ticked \"" + yes.text + "\" on your " + from + " form" + (m.form ? " " + m.form : "") } : { type: "inquiry", how: "Filled in your " + from + " ad form" } });
  m.moved = true; m.contact = r.c.id;
  return r;
}
// The ad forms someone sent, newest first, and the name of the ad they came from.
const adForms = c => db.meta.filter(m => m.contact === c.id).sort((a, b) => (b.t || "").localeCompare(a.t || ""));
const adOf = c => c.ad || (adForms(c).reverse().find(m => m.ad) || {}).ad || "";
const adFacts = m => [["Ad", m.ad || (m.organic ? "None. They opened the form on your page" : "")], ["Campaign", m.campaign], ["Ad set", m.adset], ["Form", m.form], ["Seen on", m.platform]].filter(([, v]) => v);
const answers = m => { const qa = Object.entries(m.a || {}).filter(([, v]) => String(v || "").trim()); return qa.length ? `<div class="answers">${qa.map(([k, v]) => `<span>${esc(k)}${/[?:.!]$/.test(k) ? "" : ":"} <b>${esc(v)}</b></span>`).join("")}</div>` : ""; };
// An ad lead is new until you've tried them (or marked it).
const adNew = m => { const c = m.contact && byId(m.contact); return !!m.isNew && !(c && wasTried(c)); };

let saveTimer = null, saving = false, again = false;
function queueSave(ms = 700) { dirty = true; setState("Saving…"); clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, ms); }
async function saveNow() {
  if (saving) { again = true; return; }
  saving = true; let combined = false;
  try {
    let r, sent, acked;
    for (let i = 0; i < 4; i++) {
      tidyPhones(); db.updated = nowISO(); sent = CRMMerge.copy(db); acked = pendingAck.slice();
      r = await api("data", { method: "PUT", body: JSON.stringify({ db: sent, etag, ack: acked }) });
      if (r.status !== 409) break;
      // Another device saved first: add its changes to ours, then save again.
      const latest = await api("data");
      if (latest.status !== 200) { r = latest; break; }
      if (latest.body.db) { const theirs = CRMMerge.copy(latest.body.db); CRMMerge.into(db, CRMMerge.merge(base, db, theirs)); base = theirs; combined = true; }
      etag = latest.body.etag; applySettings(); foldInbox(latest.body.inbox || []);
    }
    if (r.status === 401) { cover(); return; }
    if (r.status !== 200) throw new Error("save " + r.status);
    etag = r.body.etag; base = sent; pendingAck = pendingAck.filter(id => !acked.includes(id));
    dirty = !CRMMerge.same(sent, db);
    if (dirty) again = true; else setState("Saved");
    if (combined) { toast("Added changes from your other device"); if (!openId) render();
      // Refresh an open client card too, unless they're typing in it.
      else if (byId(openId) && !/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || "")) { const y = sheet.scrollTop; drawContact(); sheet.scrollTop = y; } }
  } catch (e) {
    setState("Not saved. Check your connection.", true);
    clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 5000);
  } finally {
    saving = false;
    if (again) { again = false; saveNow(); }
    else if (covered && !dirty) location.reload();
  }
}
window.addEventListener("beforeunload", e => { if (db && (saving || dirty)) { e.preventDefault(); e.returnValue = ""; } });
document.addEventListener("visibilitychange", async () => {
  if (idle()) { lock(); return; }
  if (document.visibilityState === "visible" && db && !saving && !dirty && !openId) { if (await fetchBook()) render(); }
});
const save = () => { queueSave(); };

/* ---------- sign in ---------- */
const IDLE_MIN = 60;
let covered = false, lastUse = Date.now();
function showSignin() { $id("app").hidden = true; $id("signin").hidden = false; closeSheet(true); setTimeout(() => $id("pin").focus(), 50); }
// Hides the book but keeps it in memory, for changes that aren't saved yet. They save by themselves, or after the PIN.
function cover() { covered = true; showSignin(); callBox.hidden = true; }
// Locking reloads the page, so nothing about a client stays in this tab.
function lock() {
  if (!db) return;
  if (document.activeElement) document.activeElement.blur(); // saves the box being typed in
  if (!dirty && !saving) { location.reload(); return; }
  if (!covered) { cover(); clearTimeout(saveTimer); saveNow(); }
}
const idle = () => db && !covered && Date.now() - lastUse > IDLE_MIN * 6e4;
["pointerdown", "pointermove", "keydown", "wheel", "touchstart", "scroll"].forEach(k => window.addEventListener(k, () => { if (!idle()) lastUse = Date.now(); }, { capture: true, passive: true }));
setInterval(() => { if (idle()) lock(); }, 10000);
// The browser's Back button can bring back a page just as it was left.
window.addEventListener("pagehide", e => { if (e.persisted) $id("app").hidden = true; });
window.addEventListener("pageshow", e => { if (e.persisted) lock(); });
// The PIN box isn't a "password" to the browser, so it never offers to save the PIN or fill it in for someone else.
if (!CSS.supports("-webkit-text-security", "disc")) $id("pin").type = "password";
$id("pinForm").addEventListener("submit", async e => {
  e.preventDefault();
  const btn = $id("pinBtn"), err = $id("pinErr");
  btn.disabled = true; btn.textContent = "Checking…"; err.textContent = "";
  try {
    const ci = $id("code"), code = ci && !ci.hidden ? ci.value.trim() : "";
    const r = await api("login", { method: "POST", body: JSON.stringify({ pin: $id("pin").value, code }) });
    if (r.status === 200) { pass = r.body.token; $id("pin").value = ""; if (ci) { ci.value = ""; ci.hidden = true; } await start(); }
    else if (r.status === 401 && r.body.error === "need_code") { ci.hidden = false; ci.required = true; ci.focus(); err.textContent = "Now enter the 6-digit code from your phone's authenticator app."; }
    else if (r.status === 401 && r.body.error === "wrong_code") { ci.value = ""; ci.focus(); err.textContent = "That code didn't match. Try the newest one, or a recovery code." + (r.body.left && r.body.left <= 3 ? " " + r.body.left + " tries left before a short lock." : ""); }
    else if (r.status === 429) err.textContent = "Too many tries. Try again in " + r.body.minutes + " minutes.";
    else if (r.status === 401) err.textContent = "That PIN isn't right." + (r.body.left && r.body.left <= 3 ? " " + r.body.left + " tries left before a short lock." : "");
    else err.textContent = "Couldn't reach the server. Check your connection and try again.";
  } catch (e2) { err.textContent = "Couldn't reach the server. Check your connection and try again."; }
  btn.disabled = false; btn.textContent = "Open";
});

async function start() {
  lastUse = Date.now();
  if (covered && dirty) { covered = false; saveNow(); render(); } // changes were waiting for the PIN
  else if (!(await fetchBook())) return;
  covered = false; $id("signin").hidden = true; $id("app").hidden = false;
  const t = load("crm-tab");
  show(VIEWS.includes(t) ? t : "today");
  if (!dirty) setState("Saved");
  resumeCall(); checkMeta();
}

/* ---------- helpers ---------- */
const byId = id => db.contacts.find(c => c.id === id);
const name = c => ((c.first || "") + " " + (c.last || "")).trim() || "No name";
const letter = w => [...String(w || "").trim()][0] || ""; // the first letter, or a whole emoji
const initials = c => ((letter(c.first) || (letter(c.last) ? "" : "?")) + letter(c.last)).toUpperCase();
const isDue = c => c.follow && c.follow <= iso(today());
const leadOf = c => c.stage === "Contacted" && LEADK[c.cold] ? c.cold : null;
const isCold = c => { const l = leadOf(c); return !!l && LEADK[l].parked; };
const noCall = c => ["Cold", "Bad info", "Do not contact"].includes(leadOf(c));
const leadCls = k => "lead-" + k.toLowerCase().replace(/[^a-z]+/g, "-");
const coldPill = c => { const l = leadOf(c); return l ? `<span class="pill ${leadCls(l)}" title="${esc(LEADK[l].d)}">${esc(l)}</span>` : ""; };
const stageLabel = c => leadOf(c) ? "Contacted · " + leadOf(c) : c.stage;
const stageValue = c => leadOf(c) ? "cold:" + leadOf(c) : c.stage;
const stageOptions = c => STAGES.map(st => `<option value="${st}"${stageValue(c) === st ? " selected" : ""}>${st}${st === "Contacted" ? " · not sorted" : ""}</option>` + (st === "Contacted" ? LEAD.map(l => `<option value="cold:${l.k}"${stageValue(c) === "cold:" + l.k ? " selected" : ""}>Contacted · ${l.k}</option>`).join("") : "")).join("");
// Hot first, then Warm, then everyone else; follow-up order inside each.
const leadRank = c => ({ Hot: 0, Warm: 1 })[leadOf(c)] ?? 2;
const leadOrder = (a, b) => leadRank(a) - leadRank(b) || pipeOrder(a, b);
// Set stage and lead status together, from a value like "Showing homes" or "cold:Hot".
function setStage(c, value) {
  const cold = value.startsWith("cold:") ? value.slice(5) : null, stage = cold ? "Contacted" : value;
  if (c.stage === stage && (leadOf(c) || null) === cold) return false;
  const was = stageLabel(c);
  c.stage = stage; c.cold = cold;
  addLog(c, "note", "Moved from " + was + " to " + stageLabel(c));
  const L = cold && LEADK[cold];
  if (L && L.follow === null) { c.follow = null; c.followNote = ""; }
  else if (L && (!c.follow || c.follow < iso(today()))) { c.follow = rel(L.follow); c.followNote = L.note; }
  if (cold === "Do not contact" && !(c.tags || []).includes("Do not contact")) (c.tags = c.tags || []).push("Do not contact");
  if (was === "Contacted · Do not contact" && cold !== "Do not contact") c.tags = (c.tags || []).filter(t => t !== "Do not contact");
  return true;
}
const daysTo = d => d ? Math.round((new Date(d + "T00:00") - today()) / DAY) : null;
const dueLabel = c => { if (!c.follow) return ""; const d = daysTo(c.follow);
  return d < 0 ? (d === -1 ? "Yesterday" : (-d) + " days late") : d === 0 ? "Today" : d === 1 ? "Tomorrow" : new Date(c.follow + "T00:00").toLocaleDateString("en-CA", { month: "short", day: "numeric" }); };
const whenIs = c => dueLabel(c).replace(/^To/, "to"); // for the middle of a sentence
const typePill = c => `<span class="pill ${c.type === "Seller" || c.type === "Landlord" ? "seller" : c.type === "Buyer" || c.type === "Tenant" ? "buyer" : ""}">${esc(c.type)}</span>`;
const webSrc = s => s === "Home search" || s === "Contact form" || s === "Meta ad" || s === "Google ad";
const partnerName = id => { const p = id && (db.partners || []).find(x => x.id === id); return p ? p.name : ""; };
const addMonths = (d, n) => { const x = new Date(d + "T00:00"); x.setMonth(x.getMonth() + n); return iso(x); };
// Email consent (CASL). Recorded consent wins; otherwise it is worked out from how they came in and their closed deals.
function consentOf(c) {
  const r = c.consent || {}, t = iso(today());
  if (r.type === "unsub") return { ok: false, type: "unsub", label: "Asked not to be emailed", date: r.date || "" };
  if (r.type === "express") return { ok: true, type: "express", label: "Said yes to emails", date: r.date || "", until: "" };
  const opts = [];
  if (r.type === "inquiry" && r.date) opts.push({ type: "inquiry", date: r.date, until: addMonths(r.date, 6) });
  if (r.type === "deal" && r.date) opts.push({ type: "deal", date: r.date, until: addMonths(r.date, 24) });
  db.deals.filter(d => d.client === c.id && d.status === "Closed" && d.close).forEach(d => opts.push({ type: "deal", date: d.close, until: addMonths(d.close, 24) }));
  if (!r.type && webSrc(c.source) && c.created) opts.push({ type: "inquiry", date: c.created.slice(0, 10), until: addMonths(c.created.slice(0, 10), 6), guess: true });
  if (!opts.length) return { ok: false, type: "", label: "No consent recorded", date: "" };
  const b = opts.sort((a, x) => x.until.localeCompare(a.until))[0];
  return { ok: b.until >= t, type: b.type, date: b.date, until: b.until, guess: b.guess,
    label: (b.type === "deal" ? "Did a deal with you" : "Asked about a property or your services") + (b.until >= t ? "" : " (ended)") };
}
const agrLive = a => !a.done && (!a.expires || a.expires >= iso(today()));
const needsAgreement = c => midStages().includes(c.stage) && !(c.agrs || []).some(agrLive);
// Agreements, pre-approvals and mortgage terms coming up (the same list as the daily summary email).
function watchList(days) {
  const out = [], add = (c, label, date) => { const n = daysTo(date); if (n !== null && n >= 0 && n <= days) out.push({ c, label, date, n }); };
  db.contacts.forEach(c => {
    (c.agrs || []).forEach(a => { if (a.expires && !a.done) add(c, (a.type || "Agreement") + " ends", a.expires); });
    if (c.crit && c.crit.pre === "Yes" && c.crit.preExp) add(c, "Pre-approval ends", c.crit.preExp);
    if (c.mortEnd) { const end = c.mortEnd.length === 7 ? c.mortEnd + "-01" : c.mortEnd; const x = new Date(end + "T00:00"); x.setDate(x.getDate() - 182); add(c, "Mortgage term ends " + c.mortEnd.slice(0, 7) + ". Ask about their plans", iso(x)); }
  });
  return out.sort((a, b) => a.n - b.n);
}
function shortFrom(f) { const m = String(f || "").match(/^\s*"?([^"<]+?)"?\s*</); return (m ? m[1] : String(f || "")).trim(); }
const digits = CRMPhone.digits;
// Searching by phone number works however it's typed: 416-555, 4165550123, (416) 555 - 0123.
const phoneHit = (q, phone) => { const d = q.replace(/\D/g, ""); return d.length > 2 && /^[\d\s().+-]+$/.test(q) && digits(phone).includes(d); };
function timeAgo(t) { const h = Math.round((Date.now() - new Date(t)) / 36e5); if (h < 1) return "just now"; if (h < 24) return h + "h ago"; const d = Math.round(h / 24); return d === 1 ? "yesterday" : d + " days ago"; }
function addLog(c, k, x, t) { (c.log = c.log || []).unshift({ id: uid(), t: t || nowISO(), k, x }); }
const isPast = c => c.stage === "Closed" || c.source === "Past client";
// What happened on a call. Only a conversation counts as reaching someone; no answer and wrong number don't count as contact.
const CALLS = { talked: "Talked", message: "Left a message", none: "No answer", wrong: "Wrong number" };
const MAX_TRIES = 6, RETRY = [1, 2, 3, 4, 7]; // days until the next try, after each one that isn't answered
const isTouch = l => ["call", "text", "email", "showing"].includes(l.k) && !["none", "wrong"].includes(l.o);
const wasTried = c => (c.log || []).some(l => ["call", "text", "email", "showing"].includes(l.k));
// Calls since you last spoke (the log is newest first).
function tries(c) { let n = 0; for (const l of c.log || []) { if (l.k === "showing" || (l.k === "call" && !["message", "none"].includes(l.o))) break; if (l.k === "call") n++; } return n; }
const lastTouch = c => (c.log || []).filter(isTouch).map(l => l.t).sort().pop() || null;
const wasReached = c => (c.log || []).some(l => isTouch(l) && l.o !== "message");
// "Call these first": how likely a lead is to buy soon. Same rules as the morning email (crm-lib.mjs, intentScore).
function intent(c) {
  const cr = c.crit || {}, why = []; let s = 0;
  if (cr.pre === "Yes") { s += 40; why.push("Pre-approved"); } else if (cr.pre === "In progress") { s += 15; why.push("Getting pre-approved"); }
  const w = String(cr.when || "").toLowerCase();
  if (/0\s*-\s*3|asap|right away|immediately|this month/.test(w)) { s += 40; why.push("Buying in 0-3 months"); }
  else if (/3\s*-\s*6/.test(w)) { s += 30; why.push("Buying in 3-6 months"); }
  else if (/6\s*-\s*12/.test(w)) { s += 12; why.push("6-12 months"); }
  else if (/right (one|property)/.test(w)) { s += 8; why.push("When the right one comes"); }
  if ((c.tags || []).includes("Has home to sell")) { s += 10; why.push("Has a home to sell"); }
  if (!wasReached(c)) { s += 10; const n = tries(c); why.push(n ? n + (n === 1 ? " try" : " tries") + ", not reached yet" : "Not reached yet"); }
  return { s, why };
}
const isCallFirst = c => ["New lead", "Contacted"].includes(c.stage) && !noCall(c) && intent(c).s >= 60;
// What the follow-up is for, without the plan's step count at the end.
const taskOf = c => String(c.followNote || "").replace(/ \([^()]* \d+\/\d+\)$/, "");
// People with nothing booked, so they'd drop out of sight. Past clients have their own check-in list; Bad info and Do not contact need no follow-up.
const noNext = c => !c.follow && !isPast(c) && !(leadOf(c) && LEADK[leadOf(c)].follow == null);
const noNextOrder = (a, b) => STAGES.indexOf(b.stage) - STAGES.indexOf(a.stage) || leadRank(a) - leadRank(b) || (lastTouch(b) || "").localeCompare(lastTouch(a) || "");
// Today's one list: everyone to contact today, once, most important first. A likely buyer with a follow-up already booked this week waits until then.
function todayList() {
  const t = iso(today()), week = rel(7), out = [];
  db.contacts.forEach(c => {
    const due = isDue(c), fresh = c.stage === "New lead" && !wasTried(c), first = isCallFirst(c);
    if (!due && !fresh && !(first && !(c.follow && c.follow <= week))) return;
    const recent = fresh && Date.now() - new Date(c.created || 0) < 3 * DAY;
    out.push({ c, due, fresh, first, rank: recent ? 0 : first || (due && leadOf(c) === "Hot") ? 1 : due && c.follow < t ? 2 : due ? 3 : 4 });
  });
  return out.sort((a, b) => a.rank - b.rank || (a.rank === 0 || a.rank === 4 ? (b.c.created || "").localeCompare(a.c.created || "") : a.rank === 1 ? intent(b.c).s - intent(a.c).s : 0) || (a.c.follow || "9").localeCompare(b.c.follow || "9"));
}
function nextOcc(d) { if (!d) return null; const t = iso(today()); let n = t.slice(0, 4) + d.slice(4); if (n < t) n = (+t.slice(0, 4) + 1) + d.slice(4); return n; }
// Birthdays, anniversaries and home-purchase anniversaries (from closed deals) in the next `days` days
function upcomingDates(days) {
  const out = [];
  db.contacts.forEach(c => {
    if (c.bday) out.push({ c, label: "Birthday", date: nextOcc(c.bday), kind: "bday" });
    if (c.anniv) out.push({ c, label: c.annivLabel || "Anniversary", date: nextOcc(c.anniv), kind: "anniv" });
  });
  db.deals.forEach(d => { const c = byId(d.client); if (!c || d.status !== "Closed" || !d.close) return;
    const date = nextOcc(d.close), yrs = +date.slice(0, 4) - +d.close.slice(0, 4);
    if (yrs >= 1) out.push({ c, label: yrs + (yrs === 1 ? " year" : " years") + " in " + (d.addr || "their home"), date, kind: "home" }); });
  return out.map(x => ({ ...x, n: daysTo(x.date) })).filter(x => x.n >= 0 && x.n <= days).sort((a, b) => a.n - b.n);
}
const checkIns = () => db.contacts.filter(c => isPast(c) && !c.follow && (!lastTouch(c) || (Date.now() - new Date(lastTouch(c))) / DAY >= CHECKIN_DAYS))
  .sort((a, b) => (lastTouch(a) || "").localeCompare(lastTouch(b) || ""));
function wishText(x) { const f = x.c.first || "there";
  return x.kind === "bday" ? "Happy birthday " + f + "! Hope you have a great day. Gentian" : x.kind === "home" ? "Happy home anniversary " + f + "! Hard to believe it's been " + x.label.split(" in ")[0] + ". Hope you're loving it. Gentian" : "Happy anniversary " + f + "! Wishing you both a great day. Gentian"; }
function startPlan(c, planName, logId) { const steps = PLANS[planName]; if (!steps || !steps.length) return false; c.plan = { name: planName, i: 0, start: iso(today()) };
  c.follow = rel(steps[0][0]); c.followNote = steps[0][1] + " (" + planName + " 1/" + steps.length + ")"; (c.log = c.log || []).unshift({ id: logId || uid(), t: nowISO(), k: "note", x: "Started follow-up plan: " + planName }); return true; }
function advancePlan(c) { const p = c.plan; if (!p || !PLANS[p.name]) return false; const steps = PLANS[p.name]; p.i += 1;
  if (p.i >= steps.length) { addLog(c, "note", "Finished follow-up plan: " + p.name); c.plan = null; return false; }
  const due = iso(new Date(p.start + "T00:00").getTime() + steps[p.i][0] * DAY);
  c.follow = due < iso(today()) ? rel(1) : due; c.followNote = steps[p.i][1] + " (" + p.name + " " + (p.i + 1) + "/" + steps.length + ")"; return true; }
// Commission on a deal: a percentage of the sale (or offer/list) price, or a fixed amount
const dealValue = d => d.price || d.list || 0;
const commission = d => d.commAmt ? d.commAmt : d.commPct ? Math.round(dealValue(d) * d.commPct / 100) : 0;
// What you keep: commission less the brokerage's share, the brokerage's fee per deal, any referral fee you pay and other costs.
const commSet = () => (db.settings && db.settings.comm) || {};
function takeHome(d) { const g = commission(d); if (!g) return 0; const cs = commSet();
  const share = d.splitPct !== undefined && d.splitPct !== "" ? +d.splitPct : +(cs.split || 0);
  return Math.max(0, Math.round(g - g * share / 100 - (d.feeOverride !== undefined && d.feeOverride !== "" ? +d.feeOverride : +(cs.fee || 0)) - (+d.refFee || 0) - (+d.costs || 0))); }
function toast(m) { const t = $id("toast"); t.textContent = m; t.classList.add("on"); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove("on"), 2200); }
const opt = (list, cur) => list.map(s => `<option${s === cur ? " selected" : ""}>${esc(s)}</option>`).join("");

/* ---------- address suggestions ----------
   As you type an address, suggestions come from OpenStreetMap through Photon (free, no key), leaning to the GTA.
   Picking one fills the field (and the neighbourhood on deals). A Google Maps link sits under each address. */
const PROV = { Ontario: "ON", Quebec: "QC", "British Columbia": "BC", Alberta: "AB", Manitoba: "MB", Saskatchewan: "SK", "Nova Scotia": "NS", "New Brunswick": "NB", "Newfoundland and Labrador": "NL", "Prince Edward Island": "PE" };
const mapsLink = a => "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(a);
function fmtAddress(p) {
  const street = [p.housenumber, p.street].filter(Boolean).join(" ") || p.name || "";
  const place = p.city || p.town || p.village || p.locality || p.county || "";
  const tail = [PROV[p.state] || p.state, p.postcode].filter(Boolean).join(" ");
  return [street, place, tail].filter(Boolean).join(", ");
}
// Google Places (New) through the Maps JavaScript API, used when a key is saved in ⋯ > Connections.
let gLoad = null, gFailed = false;
const gKey = () => (db && db.settings && db.settings.gkey) || "";
function loadGoogle(key) {
  if (gLoad) return gLoad;
  gLoad = new Promise((res, rej) => {
    window.__gmapsReady = () => res();
    const sc = document.createElement("script");
    sc.src = "https://maps.googleapis.com/maps/api/js?key=" + encodeURIComponent(key) + "&v=weekly&loading=async&libraries=places&callback=__gmapsReady";
    sc.async = true; sc.onerror = () => { gLoad = null; rej(new Error("load")); };
    document.head.appendChild(sc);
  });
  return gLoad;
}
window.gm_authFailure = () => { gFailed = true; toast("Google turned down the address key. Check it in ⋯ > Connections."); };
async function googleSuggest(q, ctx) {
  await loadGoogle(gKey());
  const lib = await google.maps.importLibrary("places");
  if (!ctx.token) ctx.token = new lib.AutocompleteSessionToken();
  const { suggestions } = await lib.AutocompleteSuggestion.fetchAutocompleteSuggestions({ input: q, sessionToken: ctx.token, includedRegionCodes: ["ca"], locationBias: { lat: 43.70, lng: -79.42 }, language: "en" });
  return (suggestions || []).filter(x => x.placePrediction).slice(0, 5).map(x => { const pp = x.placePrediction;
    return { main: pp.mainText ? pp.mainText.toString() : pp.text.toString(), sub: pp.secondaryText ? pp.secondaryText.toString().replace(/, Canada$/, "") : "", full: pp.text.toString().replace(/, Canada$/, ""), pred: pp }; });
}
async function googleDetails(it) {
  const place = it.pred.toPlace();
  await place.fetchFields({ fields: ["formattedAddress", "addressComponents"] });
  const comps = place.addressComponents || [];
  const get = t => { const c = comps.find(x => (x.types || []).includes(t)); return c ? (c.longText || c.long_name || "") : ""; };
  return { full: (place.formattedAddress || it.full).replace(/, Canada$/, ""), p: { district: get("neighborhood") || get("sublocality_level_1") || get("sublocality") || get("locality") } };
}
async function photonSuggest(q, signal) {
  const url = "https://photon.komoot.io/api/?limit=6&lang=en&lat=43.70&lon=-79.42&bbox=-95.2,41.6,-74.3,56.9&q=" + encodeURIComponent(q);
  const j = await (await fetch(url, { signal })).json();
  const seen = new Set();
  return (j.features || []).map(f => f.properties || {}).filter(p => p.countrycode === "CA" && (p.street || p.name)).map(p => {
    const full = fmtAddress(p); const main = [p.housenumber, p.street].filter(Boolean).join(" ") || p.name;
    return { p, full, main, sub: full.slice(main.length).replace(/^,\s*/, "") };
  }).filter(it => !seen.has(it.full) && seen.add(it.full)).slice(0, 5);
}
function attachAddress(input, onPick) {
  if (!input) return;
  const wrap = input.parentElement; wrap.classList.add("addr-wrap");
  const box = document.createElement("div"); box.className = "addr-list"; box.hidden = true; box.setAttribute("role", "listbox");
  wrap.appendChild(box);
  const link = document.createElement("a"); link.className = "maps-link"; link.target = "_blank"; link.rel = "noopener"; link.textContent = "Open in Google Maps";
  wrap.appendChild(link);
  const setLink = () => { link.hidden = !input.value.trim(); link.href = mapsLink(input.value.trim()); };
  setLink();
  let timer = null, items = [], active = -1, ctrl = null, picking = false;
  input.setAttribute("autocomplete", "off");
  const close = () => { box.hidden = true; active = -1; };
  const draw = () => {
    box.innerHTML = items.map((it, i) => `<button type="button" role="option" class="${i === active ? "on" : ""}" data-i="${i}"><b>${esc(it.main)}</b><small>${esc(it.sub)}</small></button>`).join("");
    box.style.top = (input.offsetTop + input.offsetHeight + 4) + "px";
    box.hidden = !items.length;
  };
  const gctx = {};
  const pick = async i => { let it = items[i]; if (!it) return; close();
    if (it.pred) { try { const d = await googleDetails(it); it = { ...it, full: d.full, p: d.p }; } catch (e) {} gctx.token = null; }
    picking = true; if (onPick && it.p) onPick(it.p); input.value = it.full; setLink(); input.dispatchEvent(new Event("change", { bubbles: true })); picking = false; };
  box.addEventListener("mousedown", e => { const b = e.target.closest("button"); if (b) { e.preventDefault(); pick(+b.dataset.i); } });
  input.addEventListener("input", () => {
    setLink(); clearTimeout(timer);
    const q = input.value.trim(); if (q.length < 4) { items = []; close(); return; }
    timer = setTimeout(async () => {
      try {
        if (ctrl) ctrl.abort(); ctrl = new AbortController();
        let got = null;
        if (gKey() && !gFailed) { try { got = await googleSuggest(q, gctx); } catch (e) { got = null; } }
        if (!got) got = await photonSuggest(q, ctrl.signal);
        if (input.value.trim() !== q) return;
        items = got;
        active = -1; draw();
      } catch (e) { if (e.name !== "AbortError") { items = []; close(); } }
    }, 250);
  });
  input.addEventListener("keydown", e => {
    if (box.hidden) return;
    if (e.key === "ArrowDown") { e.preventDefault(); active = (active + 1) % items.length; draw(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); active = (active - 1 + items.length) % items.length; draw(); }
    else if (e.key === "Enter" && active >= 0) { e.preventDefault(); pick(active); }
    else if (e.key === "Escape") { e.stopPropagation(); close(); }
  });
  input.addEventListener("blur", () => setTimeout(close, 150));
  input.addEventListener("change", e => { if (!picking) setLink(); });
}
const areaOf = p => p.district || p.locality || p.suburb || p.city || "";

/* ---------- views ---------- */
function show(v) {
  view = v;
  document.querySelectorAll(".tab").forEach(t => t.setAttribute("aria-selected", t.dataset.v === (v === "import" ? "contacts" : v)));
  VIEWS.forEach(k => $id("v-" + k).hidden = k !== v);
  render(); store("crm-tab", v === "import" ? "contacts" : v); window.scrollTo(0, 0);
}
document.querySelectorAll(".tab").forEach(t => t.onclick = () => { if (t.dataset.v === "pipeline" && view === "pipeline") pipeStage = null; show(t.dataset.v); });

function render() {
  if (!db) return;
  const due = db.contacts.filter(isDue).length;
  const n = $id("dueCount"); n.textContent = due || ""; n.hidden = !due;
  const mn = db.meta.filter(adNew).length, m = $id("metaCount"); m.textContent = mn || ""; m.hidden = !mn;
  ({ today: renderToday, pipeline: renderPipeline, deals: renderDeals, meta: renderMeta, contacts: renderContacts, partners: renderPartners, import: renderImport })[view]();
}

function row(c, extra) {
  return `<div class="row" data-open="${c.id}" tabindex="0"><div class="av">${esc(initials(c))}</div>
  <div class="who"><b>${esc(name(c))}</b><small>${esc(extra)}</small></div><div class="side">${typePill(c)}</div></div>`;
}

const TODAY_MAX = 12, NONEXT_MAX = 5;
let todayAll = false, folds = {};
try { folds = JSON.parse(load("crm-folds") || "{}") || {}; } catch (e) {}
// The quieter parts of Today. Open on a computer, closed on a phone, and each device remembers what you open or close.
function fold(k, title, meta, n, soon, body) {
  const open = k in folds ? folds[k] : window.matchMedia("(min-width:901px)").matches;
  return `<details class="fold t-${k}" data-fold="${k}"${open ? " open" : ""}><summary><h2>${title}</h2>${soon ? `<span class="pill due">${soon}</span>` : `<span class="meta">${meta}</span>`}<span class="pill">${n}</span></summary>${body}</details>`;
}
function renderToday() {
  const el = $id("v-today");
  const list = todayList(), ids = new Set(list.map(x => x.c.id)), near = dealDates(), urgent = near.filter(x => x.n <= 1), deals = near.filter(x => x.n > 1); // today's and tomorrow's deadlines lead the list
  const due = db.contacts.filter(isDue).length, fresh = db.contacts.filter(c => c.stage === "New lead").length;
  const active = db.contacts.filter(c => !["New lead", "Closed"].includes(c.stage) && !isCold(c)).length;
  const week = db.contacts.filter(c => c.follow && c.follow > iso(today()) && c.follow <= rel(7) && !ids.has(c.id)).sort((a, b) => a.follow.localeCompare(b.follow));
  const firm = db.deals.filter(d => d.status === "Firm").length;
  const empty = !db.contacts.length && !db.deals.length;
  const shown = todayAll ? list : list.slice(0, TODAY_MAX);
  const left = db.contacts.filter(noNext).sort(noNextOrder), leftHere = left.filter(c => !ids.has(c.id)).slice(0, NONEXT_MAX);
  const dates = upcomingDates(30), watch = watchList(30), papers = db.deals.filter(paperDue).filter(d => paperMissing(d).length).length;
  const soon = (n, w) => n ? n + " " + w : "";
  el.innerHTML = `
  <div class="sec-h"><h2>${new Date().toLocaleDateString("en-CA", { weekday: "long", month: "long", day: "numeric" })}</h2></div>
  ${empty ? `<div class="card welcome"><h3>Welcome to your client book</h3>
    <p class="muted">Sign-ups from your home search and your contact form will show up here on their own. To get started, add a client, bring in your contacts from a spreadsheet, or add a deal you're working on.</p>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary" data-act="new-contact">+ New contact</button><button class="btn" data-act="import">Import contacts</button><button class="btn" data-act="new-deal">+ New deal</button></div></div>` : ""}
  ${metaNote()}
  <div class="stats">
    <div class="card stat hot"><b>${due}</b><span>Follow-ups due</span></div>
    <div class="card stat"><b>${fresh}</b><span>New leads</span></div>
    <div class="card stat"><b>${active}</b><span>Active clients</span></div>
    <div class="card stat"><b>${firm}</b><span>Firm deals</span></div>
  </div>
  <div class="today-grid">
    <div class="t-col">
      <section class="t-sec t-main"><div class="sec-h"><h2>Do today</h2><span class="meta">Most important first. Tick when done.</span></div>
      <div class="card list">${urgent.map(dealRow).join("")}${shown.map(todayRow).join("")}${list.length || urgent.length ? "" : `<p class="empty">You're all caught up.</p>`}
        ${list.length > shown.length ? `<button class="list-more" data-todayall>Show all ${list.length}</button>` : ""}</div></section>
      ${leftHere.length ? `<section class="t-sec t-next"><div class="sec-h"><h2>No next step</h2><span class="meta">Nothing booked for them</span></div>
      <div class="card list">${leftHere.map(c => `<div class="row" data-open="${c.id}" tabindex="0"><div class="av">${esc(initials(c))}</div>
        <div class="who"><b>${esc(name(c))}</b><small>${esc(stageLabel(c))} · ${lastTouch(c) ? "last contact " + timeAgo(lastTouch(c)) : "no contact logged"}</small></div>
        <div class="side"><button class="btn small" data-setnext="${c.id}">Book next</button></div></div>`).join("")}
        ${left.length > leftHere.length ? `<button class="list-more" data-seefilt="No next step">See all ${left.length}</button>` : ""}</div></section>` : ""}
      ${fold("week", "Coming up", "Next 7 days", week.length, "", `<div class="card list">${week.length ? week.map(c => row(c, dueLabel(c) + " · " + (taskOf(c) || "Follow up"))).join("") : `<p class="empty">Nothing booked in the next 7 days.</p>`}</div>`)}
      ${fold("dates", "Birthdays and anniversaries", "Next 30 days", dates.length, soon(dates.filter(x => x.n === 0).length, "today"), `<div class="card list">${datesCard()}</div>`)}
      ${fold("checkin", "Check in with past clients", `No contact in ${CHECKIN_DAYS}+ days`, checkIns().length, "", `<div class="card list">${checkInCard()}</div>`)}
    </div>
    <div class="t-col">
      ${deals.length || !urgent.length ? `<section class="t-sec t-deals"><div class="sec-h"><h2>Deals to watch</h2></div>
      <div class="card list">${deals.length ? deals.map(dealRow).join("") : `<p class="empty">No deadlines in the next two weeks.</p>`}</div></section>` : ""}
      ${fold("watch", "Agreements and pre-approvals", "Next 30 days", watch.length + noAgreement().length, soon(watch.filter(x => x.n <= 7).length, "this week"), `<div class="card list">${watchCard()}</div>`)}
      ${papers ? fold("paper", "Paperwork to finish", "For your brokerage", papers, "", paperCard()) : ""}
      ${fold("inbox", "From your inbox", "", ((db.mail || {}).recent || []).slice(0, 5).length, "", inboxCard())}
    </div>
  </div>`;
  el.querySelectorAll("[data-fold] > summary").forEach(s => s.onclick = () => { const d = s.parentElement; folds[d.dataset.fold] = !d.open; store("crm-folds", JSON.stringify(folds)); });
  const all = el.querySelector("[data-todayall]"); if (all) all.onclick = () => { todayAll = true; renderToday(); };
}
// One person on today's list: tick, who, what to do, why now, and the ways to reach them.
function todayRow({ c, due, fresh, first }) {
  const ph = digits(c.phone);
  const what = due || (c.follow && fresh) ? taskOf(c) || "Follow up" : fresh ? "Call: say hello and ask what they need" : "Nothing booked yet";
  const tag = fresh ? "New lead, " + timeAgo(c.created) : due ? dueLabel(c) : "Call first";
  const why = first ? intent(c).why.filter(w => !(fresh && /reached/i.test(w))).join(" · ") : fresh ? ((c.tags || []).includes("Has a realtor") ? "Has a realtor · " : "") + (adOf(c) ? "Ad: " + adOf(c) : "From " + c.source) : leadOf(c) || c.stage;
  return `<div class="row t-row" data-open="${c.id}" tabindex="0">
    <button class="check" data-done="${c.id}" aria-label="Mark ${esc(name(c))} done"></button>
    <div class="who"><b>${esc(name(c))}</b><small class="what">${esc(what)}</small><small class="why"><em class="${fresh ? "new" : ""}">${esc(tag)}</em> · ${esc(why)}</small></div>
    <div class="side">${ph ? `<a class="btn small" href="tel:+${ph}" data-call="${c.id}" aria-label="Call ${esc(name(c))}">Call</a><a class="btn small" href="sms:+${ph}" data-sent="text" data-c="${c.id}" aria-label="Text ${esc(name(c))}">Text</a>`
      : c.email ? `<a class="btn small" href="mailto:${esc(c.email)}" data-sent="email" data-c="${c.id}" aria-label="Email ${esc(name(c))}">Email</a>` : ""}</div></div>`;
}
// Open deals with a date in the next two weeks, soonest first.
const dealDates = () => db.deals.filter(d => d.status !== "Closed").map(d => { const k = keyDate(d); return { d, label: k[0], date: k[1], n: k[1] ? daysTo(k[1]) : null }; })
  .filter(x => x.n !== null && x.n >= 0 && x.n <= 14).sort((a, b) => a.n - b.n);
const dealRow = ({ d, label, n }) => `<div class="row" data-deal="${d.id}" tabindex="0"><div class="av${n <= 1 ? " hot" : ""}">${d.side === "Seller" ? "S" : "B"}</div>
    <div class="who"><b>${esc(d.addr || "Untitled property")}</b><small>${esc(label)} ${inDays(n).toLowerCase()}</small></div><div class="side"><span class="pill ${stCls(d.status)}">${d.status}</span></div></div>`;
const noAgreement = () => db.contacts.filter(needsAgreement).slice(0, 4);

function watchCard() {
  const xs = watchList(30), na = noAgreement();
  return (xs.length ? xs.map(x => `<div class="row" data-open="${x.c.id}" tabindex="0"><div class="av">${esc(initials(x.c))}</div>
    <div class="who"><b>${esc(name(x.c))}</b><small>${esc(x.label)} · ${dLabel(x.date)}</small></div><div class="side"><span class="pill ${x.n <= 7 ? "due" : "web"}">${inDays(x.n)}</span></div></div>`).join("") : `<p class="empty">No agreements, pre-approvals or mortgage terms ending in the next 30 days.</p>`)
    + na.map(c => `<div class="row" data-open="${c.id}" tabindex="0"><div class="av">!</div><div class="who"><b>${esc(name(c))}</b><small>${esc(c.stage)}, no signed agreement on file</small></div></div>`).join("");
}
function datesCard() {
  const ds = upcomingDates(30);
  return ds.length ? ds.map(x => { const ph = digits(x.c.phone);
    return `<div class="row wrap" data-open="${x.c.id}" tabindex="0"><div class="av ${x.kind === "home" ? "home" : "gift"}">${x.kind === "bday" ? "🎂" : x.kind === "home" ? "🏠" : "♥"}</div>
    <div class="who"><b>${esc(name(x.c))}</b><small>${esc(x.label)} · ${dLabel(x.date)}<span class="m-only"> · ${inDays(x.n).toLowerCase()}</span></small></div>
    <div class="side"><span class="pill dpill ${x.n <= 1 ? "due" : "web"}">${inDays(x.n)}</span>${ph ? `<a class="btn small" href="sms:+${ph}?&body=${encodeURIComponent(wishText(x))}" data-wish="${x.c.id}" data-wlabel="${esc(x.label)}">Send wishes</a>` : ""}</div></div>`; }).join("")
    : `<p class="empty">Nothing in the next 30 days. Add birthdays and anniversaries on a client's card, and home anniversaries come from your closed deals.</p>`;
}
function checkInCard() {
  const cs = checkIns().slice(0, 6);
  return cs.length ? cs.map(c => { const lt = lastTouch(c); return `<div class="row wrap" data-open="${c.id}" tabindex="0"><div class="av">${esc(initials(c))}</div>
    <div class="who"><b>${esc(name(c))}</b><small>${lt ? "Last contact " + timeAgo(lt) : "No contact logged yet"}</small></div>
    <div class="side"><button class="btn small" data-checkin="${c.id}">Plan a check-in</button></div></div>`; }).join("")
    : `<p class="empty">Every past client has been in touch in the last ${CHECKIN_DAYS} days.</p>`;
}
function paperCard() {
  const ds = db.deals.filter(paperDue).map(d => ({ d, miss: paperMissing(d) })).filter(x => x.miss.length);
  return `<div class="card list">${ds.map(({ d, miss }) => { const asked = miss.filter(x => x.chased).length;
    return `<div class="row wrap" data-deal="${d.id}" tabindex="0"><div class="av">${miss.length}</div>
    <div class="who"><b>${esc(d.addr || "Untitled property")}</b><small>${esc(miss.slice(0, 3).map(x => x.d).join(", "))}${miss.length > 3 ? " and " + (miss.length - 3) + " more" : ""}${asked ? " · " + asked + " asked for" : ""}</small></div>
    <div class="side"><span class="pill ${stCls(d.status)}">${d.status}</span></div></div>`; }).join("")}</div>`;
}
function inboxCard() {
  const m = db.mail;
  if (!m || !m.last) return `<div class="card inbox"><div class="inbox-h"><span class="dot" style="background:var(--muted);box-shadow:0 0 0 4px var(--surface-2)"></span><h3>Email check not connected yet</h3></div>
  <p class="muted" style="font-size:14px">Once your Gmail is connected, your inbox is read at 8 AM and 2 PM and anything about one of your deals (offers, deposits, lawyers, lenders) is added to that deal and listed here.</p>
  <div><button class="btn" data-act="connections">Connect Gmail</button></div></div>`;
  const last = new Date(m.last);
  const when = last.toLocaleString("en-CA", { weekday: "short", hour: "numeric", minute: "2-digit" });
  const recent = (m.recent || []).slice(0, 5);
  return `<div class="card inbox"><div class="inbox-h"><span class="dot"></span><h3>Email check, ${esc(when)}</h3><span class="meta">Runs at 8 AM and 2 PM</span></div>
  ${recent.length ? recent.map(r => { const d = db.deals.find(x => x.id === r.deal); return `<div class="inbox-item" ${d ? `data-deal="${d.id}"` : ""}><span class="ic">@</span><div>${esc(r.subject || "(no subject)")}<small>${esc(r.from)}${d ? " · added to " + esc(d.addr) : ""}</small></div></div>`; }).join("")
    : `<p class="muted" style="font-size:14px">No emails about your open deals yet.</p>`}</div>`;
}

/* ---------- referral partners ---------- */
let pfilt = "All";
function partnerStats(p) { const by = db.contacts.filter(c => c.refBy === p.id), to = db.contacts.filter(c => (c.sentTo || []).includes(p.id));
  const closed = by.filter(c => db.deals.some(d => d.client === c.id && d.status === "Closed")).length;
  // The totals are the linked clients plus any referrals added by hand (moreBy, moreTo), so linking a client later still counts up.
  return { by, to, closed, nBy: by.length + (p.moreBy || 0), nTo: to.length + (p.moreTo || 0) }; }
function renderPartners() {
  db.partners = db.partners.filter(p => p.name || p.phone || p.email);
  const el = $id("v-partners"), ps = (db.partners || []).filter(p => pfilt === "All" || p.kind === pfilt).sort((a, b) => partnerStats(b).nBy - partnerStats(a).nBy || a.name.localeCompare(b.name));
  el.innerHTML = `<div class="sec-h"><h2>Referral partners</h2><span class="meta">Who sends you clients, and who you send them to</span></div>
  <div class="filters">${["All", ...PARTNER_KINDS].map(k => `<button class="chip" data-pf="${esc(k)}" aria-pressed="${k === pfilt}">${esc(k)}</button>`).join("")}</div>
  <div><button class="btn primary" data-newpartner>+ New partner</button></div>
  <div class="card list">${ps.length ? ps.map(p => { const st = partnerStats(p);
    return `<div class="row partner" data-partner="${p.id}" tabindex="0"><div class="av">${esc((p.name || "?").trim().split(/\s+/).map(letter).slice(0, 2).join("").toUpperCase())}</div>
    <div class="who"><b>${esc(p.name)}</b><small>${esc([p.kind, p.company].filter(Boolean).join(" · "))}</small></div>
    <div class="side"><button class="pill web count" data-count="moreBy" title="Change this number">Sent you ${st.nBy}</button><button class="pill count" data-count="moreTo" title="Change this number">You sent ${st.nTo}</button></div></div>`; }).join("")
    : `<p class="empty">${(db.partners || []).length ? "No partners of this kind yet." : "Add the mortgage agents, lawyers, inspectors and agents you trade referrals with. Then pick them on a client's card under Referred by."}</p>`}</div>`;
  el.querySelectorAll("[data-pf]").forEach(b => b.onclick = () => { pfilt = b.dataset.pf; renderPartners(); });
  el.querySelector("[data-newpartner]").onclick = () => { const p = { id: uid(), name: "", kind: PARTNER_KINDS[0], company: "", phone: "", email: "", addr: "", notes: "", created: nowISO() }; db.partners.push(p); openPartner(p.id, true); };
  el.querySelectorAll("[data-partner]").forEach(r => r.onclick = e => { const n = e.target.closest("[data-count]"); openPartner(r.dataset.partner, false, n && n.dataset.count); });
}
function openPartner(id, fresh, count) { openId = "__partner"; drawPartner(id, fresh); openPanel();
  if (count) setTimeout(() => { const n = sheet.querySelector("#p-" + count); if (n) { n.scrollIntoView({ block: "center" }); n.focus({ preventScroll: true }); n.select(); } }, 80); }
function drawPartner(id, fresh) {
  const p = db.partners.find(x => x.id === id); if (!p) return closeSheet(); const st = partnerStats(p), ph = digits(p.phone);
  const del = confirmRow("Remove this partner", () => { db.partners = db.partners.filter(x => x.id !== p.id);
    db.contacts.forEach(c => { if (c.refBy === p.id) c.refBy = null; if (c.sentTo) c.sentTo = c.sentTo.filter(x => x !== p.id); }); save(); closeSheet(); toast("Partner removed"); });
  const list = (xs, k) => xs.map(c => `<div class="row" data-open="${c.id}" tabindex="0" style="padding:8px 0"><div class="av">${esc(initials(c))}</div><div class="who"><b>${esc(name(c))}</b><small>${esc(c.stage)}</small></div><button class="x-sm" data-unlink="${k}" data-c="${c.id}" aria-label="Take ${esc(name(c))} off this list" title="Take off this list">×</button></div>`).join("");
  const counter = (k, label, linked, total) => `<div class="counter"><label for="p-${k}">${label}</label>
    <div class="stepper"><button class="btn" data-step="-1" data-k="${k}" aria-label="One less" ${total <= linked ? "disabled" : ""}>−</button><input id="p-${k}" type="number" inputmode="numeric" min="${linked}" value="${total}"><button class="btn" data-step="1" data-k="${k}" aria-label="One more">+</button></div></div>`;
  sheet.innerHTML = `<div class="sheet-h"><h2>${esc(p.name || "New partner")}</h2><button class="x" aria-label="Close">×</button></div>
  <div class="quick"><a href="${ph ? "tel:+" + ph : "#"}">${I.call}Call</a><a href="${ph ? "sms:+" + ph : "#"}">${I.text}Text</a><a href="${p.email ? "mailto:" + esc(p.email) : "#"}">${I.mail}Email</a></div>
  <div class="card box"><h3>Details</h3>
    <div class="grid2"><div class="field"><label for="p-name">Name</label><input id="p-name" value="${esc(p.name)}" required></div>
    <div class="field"><label for="p-kind">What they do</label><select id="p-kind">${opt(PARTNER_KINDS.includes(p.kind) ? PARTNER_KINDS : PARTNER_KINDS.concat(p.kind), p.kind)}</select></div>
    <div class="field"><label for="p-co">Company</label><input id="p-co" value="${esc(p.company)}"></div>
    <div class="field"><label for="p-phone">Phone</label><input id="p-phone" type="tel" value="${esc(p.phone)}"></div></div>
    <div class="field"><label for="p-email">Email</label><input id="p-email" type="email" value="${esc(p.email)}"></div>
    <div class="field"><label for="p-addr">Address</label><input id="p-addr" value="${esc(p.addr)}" placeholder="Start typing an address"></div>
    <div class="field"><label for="p-notes">Notes</label><textarea id="p-notes" rows="3" style="width:100%;padding:9px 12px;border:1px solid var(--line);border-radius:10px;background:var(--surface)">${esc(p.notes)}</textarea></div></div>
  <div class="card box"><h3>Referrals</h3>
    ${counter("moreBy", "Clients they sent you", st.by.length, st.nBy)}${st.closed ? `<p class="muted" style="font-size:13px;margin:0">${st.closed} closed</p>` : ""}${list(st.by, "refBy")}
    ${counter("moreTo", "Clients you sent them", st.to.length, st.nTo)}${list(st.to, "sentTo")}
    <p class="muted" style="font-size:12px;margin:0">Type the number, or use − and +. Clients you link to them on a client's card are listed here and add to the number on their own.</p></div>
  ${del.html}`;
  const $ = s2 => sheet.querySelector(s2);
  $(".x").onclick = () => { if (!p.name.trim()) db.partners = db.partners.filter(x => x.id !== p.id); save(); closeSheet(); };
  // Changing a box updates the title and buttons where they are, so the box you go to next keeps its cursor.
  [["#p-name", "name"], ["#p-kind", "kind"], ["#p-co", "company"], ["#p-phone", "phone"], ["#p-email", "email"], ["#p-addr", "addr"], ["#p-notes", "notes"]].forEach(([sel, k]) => $(sel).onchange = e => { p[k] = e.target.value.trim(); save();
    const n = digits(p.phone), [call, text, mail] = sheet.querySelectorAll(".quick a");
    $(".sheet-h h2").textContent = p.name || "New partner"; call.href = n ? "tel:+" + n : "#"; text.href = n ? "sms:+" + n : "#"; mail.href = p.email ? "mailto:" + p.email : "#"; });
  attachAddress($("#p-addr"));
  const setCount = (k, total) => { const now = partnerStats(p), linked = (k === "moreBy" ? now.by : now.to).length;
    if (total < linked) toast(linked === 1 ? "1 client is linked below. Take them off the list to go lower." : linked + " clients are linked below. Take them off the list to go lower.");
    total = Math.max(linked, Math.min(9999, total)); p[k] = total - linked; save();
    $("#p-" + k).value = total; sheet.querySelector(`[data-k="${k}"][data-step="-1"]`).disabled = total <= linked; };
  const typed = k => Math.round(+$("#p-" + k).value) || 0;
  ["moreBy", "moreTo"].forEach(k => { $("#p-" + k).onchange = () => setCount(k, typed(k)); });
  sheet.querySelectorAll("[data-step]").forEach(b => b.onclick = () => setCount(b.dataset.k, typed(b.dataset.k) + +b.dataset.step));
  sheet.querySelectorAll("[data-unlink]").forEach(b => b.onclick = e => { e.stopPropagation(); const c = byId(b.dataset.c); if (!c) return;
    if (b.dataset.unlink === "refBy") c.refBy = null; else c.sentTo = c.sentTo.filter(x => x !== p.id);
    save(); const y = sheet.scrollTop; drawPartner(id); sheet.scrollTop = y; toast(name(c) + " taken off this list"); });
  del.wire();
  if (fresh) setTimeout(() => { const n = $("#p-name"); if (n) n.focus(); }, 80);
}

/* ---------- new leads: automatic reply, plan and phone alerts ---------- */
const REPLY_KINDS = [["search", "Home search sign-ups"], ["contact", "Contact form"], ["ad", "Ad forms"]];
let replyKind = "search";
async function openAuto() {
  openId = "__auto";
  sheet.innerHTML = `<div class="sheet-h"><h2>New leads</h2><button class="x" aria-label="Close">×</button></div><p class="muted">Loading…</p>`;
  openPanel(); sheet.querySelector(".x").onclick = () => closeSheet();
  const r = await api("setup"); if (openId !== "__auto") return;
  if (r.status !== 200) { sheet.querySelector("p").textContent = "Couldn't load your settings. Try again in a moment."; return; }
  drawAuto(r.body, await phoneState());
}
function drawAuto(su, ph) {
  const a = autoSet(), old = su.script < 3, def = su.replyText[replyKind], mine = (a.text || {})[replyKind] || {};
  const sw = (id, on, label) => `<label class="switch"><input type="checkbox" role="switch" id="${id}"${on ? " checked" : ""}><span>${label}</span></label>`;
  sheet.innerHTML = `<div class="sheet-h"><h2>New leads</h2><button class="x" aria-label="Close">×</button></div>
  <div class="card box"><h3>Automatic reply</h3>
    ${sw("au-reply", a.reply, "Email new leads back within about 5 minutes")}
    <p class="muted" style="font-size:13px">It comes from your own Gmail, once per person in any 7 days. People marked Do not contact or unsubscribed never get it. If someone replies "stop", mark them that way.</p>
    ${a.reply && old ? `<p class="note">One step left: your Gmail script is an older copy that can't send replies. <button class="linkbtn" data-act="connections">Copy the new one</button></p>` : ""}
    <div class="call-o">${REPLY_KINDS.map(([k, l]) => `<button class="chip" data-rk="${k}" aria-pressed="${k === replyKind}">${l}</button>`).join("")}</div>
    <div class="field"><label for="au-sub">Subject</label><input id="au-sub" value="${esc(mine.subject || def.subject)}"></div>
    <div class="field"><label for="au-body">Message</label><textarea id="au-body" rows="9">${esc(mine.body || def.body)}</textarea></div>
    <p class="muted" style="font-size:12px">{first} becomes their first name. Keep it to answering their request: marketing needs their consent.</p>
    <div class="signoff">${esc(su.replySign).replace(/\n/g, "<br>")}</div>
    ${mine.subject || mine.body ? `<div><button class="btn ghost" data-rreset style="padding-left:0">Go back to the original wording</button></div>` : ""}</div>
  <div class="card box"><h3>Follow-up plan</h3>
    ${sw("au-plan", a.plan !== false, "Start the buyer or seller plan for each new lead")}
    <p class="muted" style="font-size:13px">The first step, a call, shows on Today right away. Change the steps in Customize.</p></div>
  <div class="card box"><h3>Alerts on this phone</h3>
    ${ph === "on" ? `<p style="font-size:14px"><b>On.</b> New leads show up as a notification.</p><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" data-ptest>Send a test</button><button class="btn ghost" data-poff>Turn off</button></div>`
    : ph === "off" ? `<p style="font-size:14px">Get a notification the moment a lead comes in.</p><div><button class="btn primary" data-pon>Turn on alerts</button></div>`
    : ph === "blocked" ? `<p style="font-size:14px">Notifications are blocked for the client book. Turn them on in your phone's Settings, under Notifications, then come back.</p>`
    : `<p style="font-size:14px">On an iPhone, add the client book to your Home Screen first:</p><ol class="steps"><li>Open gentianhysenaj.com/crm in Safari.</li><li>Tap Share, then <b>Add to Home Screen</b>.</li><li>Open it from the new icon, sign in, and come back to this page.</li></ol>`}</div>`;
  const $ = q => sheet.querySelector(q), set = (k, v) => { db.settings = db.settings || {}; db.settings.auto = { ...autoSet(), [k]: v }; save(); };
  const redraw = async () => drawAuto(su, await phoneState());
  $(".x").onclick = () => closeSheet();
  $("#au-reply").onchange = e => { set("reply", e.target.checked); toast(e.target.checked ? "Automatic reply is on" : "Automatic reply is off"); redraw(); };
  $("#au-plan").onchange = e => { set("plan", e.target.checked); toast(e.target.checked ? "New leads start a plan" : "New leads won't start a plan"); };
  sheet.querySelectorAll("[data-rk]").forEach(b => b.onclick = () => { replyKind = b.dataset.rk; drawAuto(su, ph); });
  const text = (f, v) => { const t = { ...(autoSet().text || {}) }, cur = { ...(t[replyKind] || {}) }; if (v.trim() && v.trim() !== def[f]) cur[f] = v.trim(); else delete cur[f]; t[replyKind] = cur; set("text", t); toast("Saved"); };
  $("#au-sub").onchange = e => text("subject", e.target.value); $("#au-body").onchange = e => text("body", e.target.value);
  const rr = $("[data-rreset]"); if (rr) rr.onclick = () => { const t = { ...autoSet().text }; delete t[replyKind]; set("text", t); drawAuto(su, ph); };
  const on = $("[data-pon]"); if (on) on.onclick = async () => { toast((await phoneOn()) || "Alerts are on"); redraw(); };
  const off = $("[data-poff]"); if (off) off.onclick = async () => { await phoneOff(); toast("Alerts are off on this phone"); redraw(); };
  const pt = $("[data-ptest]"); if (pt) pt.onclick = async () => { const r = await api("push/test", { method: "POST", body: "{}" }); toast(r.body.sent ? "Sent. It should show up in a few seconds" : "Couldn't send. Turn alerts off and on again"); };
}
const canPush = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
async function phoneState() {
  if (!canPush()) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  try { const reg = await navigator.serviceWorker.getRegistration("/crm/"); return reg && await reg.pushManager.getSubscription() ? "on" : "off"; } catch (e) { return "unsupported"; }
}
// Returns a message if it didn't work.
async function phoneOn() {
  try {
    if (await Notification.requestPermission() !== "granted") return "Notifications weren't allowed";
    await navigator.serviceWorker.register("/crm/sw.js", { scope: "/crm/" });
    const reg = await navigator.serviceWorker.ready, k = await api("push"); if (k.status !== 200) return "Couldn't reach the server";
    const raw = atob(k.body.key.replace(/-/g, "+").replace(/_/g, "/")), sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(raw, ch => ch.charCodeAt(0)) });
    const r = await api("push/on", { method: "POST", body: JSON.stringify({ subscription: sub.toJSON() }) });
    if (r.status !== 200) { await sub.unsubscribe(); return "Couldn't turn alerts on. Try again."; }
  } catch (e) { return "Couldn't turn alerts on. Try again."; }
}
async function phoneOff() {
  const reg = await navigator.serviceWorker.getRegistration("/crm/"), sub = reg && await reg.pushManager.getSubscription(); if (!sub) return;
  await api("push/off", { method: "POST", body: JSON.stringify({ endpoint: sub.endpoint }) }); await sub.unsubscribe();
}

/* ---------- customize: lists you can change ---------- */
const LIST_META = {
  mid: { t: "Pipeline stages", h: "The stages between Contacted and Closed. Renaming a stage moves its clients with it. Removing one moves its clients to the stage before it.", fixed: ["New lead", "Contacted", "Closed"] },
  sources: { t: "How you met (lead sources)", h: "Renaming a source updates every client that has it. Removing one keeps it on the clients that already have it." },
  kinds: { t: "Partner types", h: "Used in the Partners tab." },
  buy: { t: "Steps for a new purchase", h: "Used when you add a new buyer deal. Deals you already have keep their steps." },
  sell: { t: "Steps for a new listing", h: "Used when you add a new seller deal." },
  lease: { t: "Steps for a new lease", h: "Used when you add a new lease deal." },
};
const DEF_OF = k => k === "mid" ? DEF.mid : DEF[k];
function askInline(after, text, yes, onYes) { const old = sheet.querySelector(".ask"); if (old) old.remove();
  const d = document.createElement("div"); d.className = "ask"; d.innerHTML = `<p style="font-size:13px;margin:6px 0">${esc(text)} <button class="btn" data-ok>${esc(yes)}</button> <button class="btn ghost" data-no>Cancel</button></p>`;
  after.insertAdjacentElement("afterend", d); d.querySelector("[data-ok]").onclick = onYes; d.querySelector("[data-no]").onclick = () => d.remove(); }
function setList(k, arr) { lists()[k] = arr; applySettings(); save(); }
function openCustomize(focus) { openId = "__custom"; drawCustomize(focus); openPanel(); }
function drawCustomize(focus) {
  const L = lists(), cur = { mid: midStages(), sources: SOURCES, kinds: PARTNER_KINDS, buy: BUY_STEPS, sell: SELL_STEPS, lease: LEASE_STEPS };
  const listBox = k => `<div class="card box" id="cu-${k}"><div class="inbox-h"><h3>${LIST_META[k].t}</h3>${L[k] ? `<button class="btn ghost small" data-reset="${k}">Reset to default</button>` : ""}</div>
    <p class="muted" style="font-size:12px;margin:0">${LIST_META[k].h}</p>
    ${k === "mid" ? `<p class="muted" style="font-size:12px;margin:0">Always there: New lead, Contacted (with lead statuses) and Closed.</p>` : ""}
    <div class="ed-list">${cur[k].map((v, i) => `<div class="ed-row"><input value="${esc(v)}" data-li="${k}" data-i="${i}" aria-label="${LIST_META[k].t} ${i + 1}">
      <button class="iconbtn" data-mv="${k}:${i}:-1" aria-label="Move up"${i ? "" : " disabled"}>↑</button><button class="iconbtn" data-mv="${k}:${i}:1" aria-label="Move down"${i < cur[k].length - 1 ? "" : " disabled"}>↓</button>
      <button class="iconbtn" data-rm="${k}:${i}" aria-label="Remove">×</button></div>`).join("")}</div>
    <div class="ed-row"><input placeholder="Add one, then Enter" data-add="${k}" aria-label="Add to ${LIST_META[k].t}"></div>
    <div data-conf="${k}" hidden></div></div>`;
  const plans = Object.entries(PLANS);
  sheet.innerHTML = `<div class="sheet-h"><h2>Customize</h2><button class="x" aria-label="Close">×</button></div>
  <p class="muted" style="font-size:13px">Change the lists the client book uses. Changes save as you go.</p>
  <div class="filters">${[["mid", "Stages"], ["lead", "Lead statuses"], ["plans", "Follow-up plans"], ["sources", "Sources"], ["kinds", "Partner types"], ["buy", "Deal steps"], ["comm", "Commission"]].map(([k, l]) => `<button class="chip" data-jump="${k}">${l}</button>`).join("")}</div>
  ${listBox("mid")}
  <div class="card box" id="cu-lead"><div class="inbox-h"><h3>Lead statuses</h3>${L.lead ? `<button class="btn ghost small" data-reset="lead">Reset to default</button>` : ""}</div>
    <p class="muted" style="font-size:12px;margin:0">When you mark a contacted lead with a status, the next follow-up is booked this many days out. Leave days empty for no follow-up.</p>
    ${LEAD.map(l => `<div class="grid2 ed-lead"><div class="field"><label for="ld-${esc(l.k)}">${esc(l.k)}: days to next follow-up</label><input id="ld-${esc(l.k)}" type="number" min="0" max="999" data-ld="${esc(l.k)}" data-f="follow" value="${l.follow ?? ""}"></div>
      <div class="field"><label for="ln-${esc(l.k)}">Follow-up note</label><input id="ln-${esc(l.k)}" data-ld="${esc(l.k)}" data-f="note" value="${esc(l.note)}"></div></div>`).join("")}</div>
  <div class="card box" id="cu-plans"><div class="inbox-h"><h3>Follow-up plans</h3>${L.plans ? `<button class="btn ghost small" data-reset="plans">Reset to default</button>` : ""}</div>
    <p class="muted" style="font-size:12px;margin:0">Each step is a day after the plan starts and what to do. Clients already on a plan follow the new steps from where they are.</p>
    ${plans.map(([n, steps], pi) => `<div class="plan-ed"><div class="ed-row"><input value="${esc(n)}" data-pname="${pi}" aria-label="Plan name" style="font-weight:600"><button class="btn ghost small" data-pdel="${pi}" style="color:var(--due)">Delete plan</button></div>
      ${steps.map(([d, t], si) => `<div class="ed-row"><label class="sr" for="pd-${pi}-${si}">Day</label><input id="pd-${pi}-${si}" type="number" min="0" style="max-width:76px" data-pd="${pi}:${si}" value="${d}" aria-label="Day"><input data-pt="${pi}:${si}" value="${esc(t)}" aria-label="What to do"><button class="iconbtn" data-prm="${pi}:${si}" aria-label="Remove step">×</button></div>`).join("")}
      <div><button class="btn small" data-padd="${pi}">+ Add step</button></div></div>`).join("")}
    <div class="ed-row"><input placeholder="New plan name, then Enter" data-newplan aria-label="New plan name"></div></div>
  ${listBox("sources")}${listBox("kinds")}${listBox("buy")}${listBox("sell")}${listBox("lease")}
  <div class="card box" id="cu-comm"><h3>Commission</h3><p class="muted" style="font-size:12px;margin:0">Used to work out what you keep on every deal. You can change it on a single deal too.</p>
    <div class="grid2"><div class="field"><label for="cu-split">Brokerage keeps (%)</label><input id="cu-split" inputmode="decimal" value="${commSet().split || ""}" placeholder="0"></div>
    <div class="field"><label for="cu-fee">Brokerage fee per deal</label><input id="cu-fee" inputmode="numeric" value="${commSet().fee ? money(commSet().fee) : ""}" placeholder="$0"></div></div></div>`;
  const $ = q => sheet.querySelector(q), all = q => sheet.querySelectorAll(q), redraw = k => { drawCustomize(k); };
  $(".x").onclick = () => closeSheet();
  all("[data-jump]").forEach(b => b.onclick = () => { const t = $("#cu-" + b.dataset.jump); if (t) t.scrollIntoView({ behavior: "smooth", block: "start" }); });
  if (focus) { const t = $("#cu-" + focus); if (t) setTimeout(() => t.scrollIntoView({ block: "start" }), 30); }
  const bad = (k, v, i) => { if (!v) return "Give it a name."; if (cur[k].some((x, j) => j !== i && x.toLowerCase() === v.toLowerCase())) return "That's already on the list.";
    if (k === "mid" && (LIST_META.mid.fixed.map(x => x.toLowerCase()).includes(v.toLowerCase()) || v.startsWith("cold:"))) return "That name is used by the client book already."; return ""; };
  all("[data-li]").forEach(inp => inp.onchange = () => { const k = inp.dataset.li, i = +inp.dataset.i, v = inp.value.trim(), old = cur[k][i], err = bad(k, v, i);
    if (err) { toast(err); inp.value = old; return; }
    const arr = cur[k].slice(); arr[i] = v; setList(k, arr);
    if (k === "mid") db.contacts.forEach(c => { if (c.stage === old) c.stage = v; });
    if (k === "sources") db.contacts.forEach(c => { if (c.source === old) c.source = v; });
    if (k === "kinds") db.partners.forEach(p => { if (p.kind === old) p.kind = v; });
    save(); toast("Renamed"); redraw(k); });
  all("[data-add]").forEach(inp => inp.onkeydown = e => { if (e.key !== "Enter") return; e.preventDefault(); const k = inp.dataset.add, v = inp.value.trim(), err = bad(k, v, -1);
    if (err) { toast(err); return; } setList(k, cur[k].concat(v)); toast("Added"); redraw(k); setTimeout(() => { const n = sheet.querySelector(`[data-add="${k}"]`); if (n) n.focus(); }, 40); });
  all("[data-mv]").forEach(b => b.onclick = () => { const [k, i, d] = b.dataset.mv.split(":"), a = cur[k].slice(), x = +i, y = x + +d; [a[x], a[y]] = [a[y], a[x]]; setList(k, a); redraw(k); });
  all("[data-rm]").forEach(b => b.onclick = () => { const [k, i] = b.dataset.rm.split(":"), x = +i, v = cur[k][x];
    if (cur[k].length <= 1 && k !== "mid") { toast("Keep at least one."); return; }
    const box = $(`[data-conf="${k}"]`), n = k === "mid" ? db.contacts.filter(c => c.stage === v).length : 0, to = STAGES[STAGES.indexOf(v) - 1];
    const go = () => { if (k === "mid") db.contacts.forEach(c => { if (c.stage === v) { c.stage = to; addLog(c, "note", "Stage " + v + " was removed, moved to " + to); } }); setList(k, cur[k].filter((_, j) => j !== x)); toast("Removed " + v); redraw(k); };
    if (!n) { go(); return; }
    box.hidden = false; box.innerHTML = `<p style="font-size:13px">${n} client${n > 1 ? "s are" : " is"} in ${esc(v)}. They'll move to ${esc(to)}. <button class="btn" data-ok>Remove stage</button> <button class="btn ghost" data-no>Keep it</button></p>`;
    box.querySelector("[data-ok]").onclick = go; box.querySelector("[data-no]").onclick = () => { box.hidden = true; }; });
  all("[data-reset]").forEach(b => b.onclick = () => { const k = b.dataset.reset, gone = k === "mid" ? midStages().filter(x => !DEF.mid.includes(x)) : [];
    const go = () => { if (k === "mid") db.contacts.forEach(c => { if (gone.includes(c.stage)) c.stage = "Contacted"; });
      if (k === "plans") db.contacts.forEach(c => { if (c.plan && !DEF.plans[c.plan.name]) c.plan = null; });
      delete L[k]; applySettings(); save(); toast("Back to the default"); redraw(k); };
    const n = db.contacts.filter(c => gone.includes(c.stage)).length;
    if (n) askInline(b.closest(".inbox-h"), n + " client" + (n > 1 ? "s are" : " is") + " in stages that aren't in the default list. They'll move to Contacted.", "Reset anyway", go); else go(); });
  all("[data-ld]").forEach(inp => inp.onchange = () => { const lead = L.lead = L.lead || JSON.parse(JSON.stringify(DEF.lead)), k = inp.dataset.ld;
    lead[k] = lead[k] || { ...DEF.lead[k] }; if (inp.dataset.f === "follow") lead[k].follow = inp.value === "" ? null : Math.max(0, Math.round(+inp.value)); else lead[k].note = inp.value.trim();
    applySettings(); save(); toast("Saved"); });
  const P = () => (L.plans = L.plans || JSON.parse(JSON.stringify(PLANS))), names = () => Object.keys(P());
  const savePlans = (k) => { applySettings(); save(); redraw(k || "plans"); };
  all("[data-pname]").forEach(inp => inp.onchange = () => { const old = names()[+inp.dataset.pname], v = inp.value.trim();
    if (!v || (v !== old && P()[v])) { toast(v ? "There's already a plan with that name." : "Give the plan a name."); inp.value = old; return; }
    const np = {}; names().forEach(n => { np[n === old ? v : n] = P()[n]; }); L.plans = np; db.contacts.forEach(c => { if (c.plan && c.plan.name === old) c.plan.name = v; }); savePlans(); toast("Renamed"); });
  all("[data-pdel]").forEach(b => b.onclick = () => { const n = names()[+b.dataset.pdel], on = db.contacts.filter(c => c.plan && c.plan.name === n).length;
    askInline(b.closest(".ed-row"), "Delete the " + n + " plan?" + (on ? " " + on + " client" + (on > 1 ? "s" : "") + " on it will come off it and keep their next follow-up." : ""), "Delete plan",
      () => { delete P()[n]; db.contacts.forEach(c => { if (c.plan && c.plan.name === n) c.plan = null; }); savePlans(); toast("Plan deleted"); }); });
  const step = ref => { const [pi, si] = ref.split(":").map(Number); return { steps: P()[names()[pi]], si }; };
  all("[data-pd]").forEach(inp => inp.onchange = () => { const { steps, si } = step(inp.dataset.pd); steps[si][0] = Math.max(0, Math.round(+inp.value || 0)); steps.sort((a, b) => a[0] - b[0]); savePlans(); });
  all("[data-pt]").forEach(inp => inp.onchange = () => { const { steps, si } = step(inp.dataset.pt); steps[si][1] = inp.value.trim(); applySettings(); save(); });
  all("[data-prm]").forEach(b => b.onclick = () => { const { steps, si } = step(b.dataset.prm); if (steps.length <= 1) { toast("A plan needs at least one step. Delete the plan instead."); return; }
    steps.splice(si, 1); db.contacts.forEach(c => { if (c.plan && P()[c.plan.name] === steps && c.plan.i >= steps.length) c.plan.i = steps.length - 1; }); savePlans(); });
  all("[data-padd]").forEach(b => b.onclick = () => { const steps = P()[names()[+b.dataset.padd]]; steps.push([(steps.length ? steps[steps.length - 1][0] : 0) + 7, "Call: check in"]); savePlans(); });
  $("[data-newplan]").onkeydown = e => { if (e.key !== "Enter") return; e.preventDefault(); const v = e.target.value.trim(); if (!v || P()[v]) { toast(v ? "There's already a plan with that name." : "Give the plan a name."); return; }
    P()[v] = [[0, "Call: check in"]]; savePlans(); toast("Plan added. Now add its steps."); };
  const setComm = (k, v) => { db.settings.comm = { ...commSet(), [k]: v }; save(); toast("Saved"); };
  $("#cu-split").onchange = e => setComm("split", parseFloat(String(e.target.value).replace(/[^\d.]/g, "")) || 0);
  $("#cu-fee").onchange = e => { setComm("fee", num(e.target.value)); e.target.value = commSet().fee ? money(commSet().fee) : ""; };
}

/* ---------- security and backups ---------- */
async function openSecurity() {
  openId = "__secure";
  sheet.innerHTML = `<div class="sheet-h"><h2>Security and backups</h2><button class="x" aria-label="Close">×</button></div><p class="muted">Loading…</p>`;
  openPanel(); sheet.querySelector(".x").onclick = () => closeSheet();
  const [f, b] = await Promise.all([api("2fa"), api("backups")]);
  if (openId !== "__secure") return;
  if (f.status !== 200 || b.status !== 200) { sheet.querySelector("p").textContent = "Couldn't load your settings. Try again in a moment."; return; }
  drawSecurity(f.body, b.body);
}
function drawSecurity(fa, bk, extra) {
  const days = (bk.days || []).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)), before = (bk.days || []).filter(d => d.includes("before-restore"));
  const codeIn = id => `<input id="${id}" inputmode="numeric" autocomplete="one-time-code" placeholder="6-digit code or a recovery code" style="max-width:260px">`;
  sheet.innerHTML = `<div class="sheet-h"><h2>Security and backups</h2><button class="x" aria-label="Close">×</button></div>
  <div class="card box"><h3>Code from your phone at sign-in</h3>
    ${fa.on ? `<p style="font-size:14px;margin:0"><b>On</b> since ${dLabel((fa.since || "").slice(0, 10))}. Signing in needs your PIN and the 6-digit code from your authenticator app.</p>
      <p class="muted" style="font-size:12px">${fa.recoveryLeft} recovery code${fa.recoveryLeft === 1 ? "" : "s"} left. Each works once if you don't have your phone.</p>
      ${extra && extra.codes ? recoveryBox(extra.codes) : ""}
      <div class="field"><label for="f-code">Enter a code to make changes</label>${codeIn("f-code")}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" data-newrec>Get new recovery codes</button><button class="btn ghost" data-off style="color:var(--due)">Turn off</button></div>`
    : extra && extra.secret ? `<ol style="font-size:14px;padding-left:18px;margin:0">
        <li>Open an authenticator app on your phone (Google Authenticator, Microsoft Authenticator or 1Password).</li>
        <li>Add an account, choose to enter a setup key, and type this key: <code class="key">${esc(extra.secret.replace(/(.{4})/g, "$1 ").trim())}</code><br><a href="${esc(extra.uri)}" class="muted" style="font-size:12px">On this phone? Tap here to add it</a></li>
        <li>Type the 6-digit code it shows.</li></ol>
      <div class="field"><label for="f-confirm">Code from the app</label><input id="f-confirm" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="123456" style="max-width:160px"></div>
      <div><button class="btn primary" data-confirm>Turn on</button> <button class="btn ghost" data-cancel>Cancel</button></div>`
    : `<p style="font-size:14px;margin:0">Off. Anyone with your PIN can open the client book.</p>
      <p class="muted" style="font-size:12px">With it on, signing in also needs a code from your phone, so a PIN someone sees or guesses isn't enough.</p>
      <div><button class="btn primary" data-start>Set it up</button></div>`}
  </div>
  <div class="card box"><h3>Daily backups</h3>
    <p class="muted" style="font-size:13px;margin:0">A copy of the whole book is kept each day you make a change, for ${60} days.${bk.last ? " Last copy: " + new Date(bk.last).toLocaleString("en-CA", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).replace(/\.$/, "") + "." : ""}</p>
    <div class="list">${days.length ? days.slice(0, 20).map(d => `<div class="row" style="padding:8px 0;grid-template-columns:minmax(0,1fr) auto"><div class="who"><b>${dLabel(d)}</b></div>
      <div class="side"><button class="btn small" data-dl="${d}">Download</button><button class="btn small ghost" data-restore="${d}">Restore</button></div></div>`).join("")
      : `<p class="muted">No copies yet. The first is made the next time the book saves.</p>`}</div>
    ${before.length ? `<p class="muted" style="font-size:12px">Copies kept before a restore: ${before.slice(0, 3).map(d => `<button class="btn ghost small" data-dl="${esc(d)}">${esc(d.slice(0, 10))}</button>`).join(" ")}</p>` : ""}
    <div data-restconf hidden></div>
    <div><button class="btn" data-dlnow>Download the book as it is now</button></div>
  </div>`;
  const $ = q => sheet.querySelector(q), reload = async ex => { const [f, b] = await Promise.all([api("2fa"), api("backups")]); if (openId === "__secure") drawSecurity(f.body, b.body, ex); };
  $(".x").onclick = () => closeSheet();
  const st = $("[data-start]"); if (st) st.onclick = async () => { const r = await api("2fa/start", { method: "POST" }); if (r.status !== 200) { toast("Couldn't start. Try again."); return; } drawSecurity(fa, bk, r.body); setTimeout(() => $("#f-confirm") && $("#f-confirm").focus(), 50); };
  const cn = $("[data-cancel]"); if (cn) cn.onclick = () => drawSecurity(fa, bk);
  const cf = $("[data-confirm]"); if (cf) cf.onclick = async () => { const code = $("#f-confirm").value.replace(/\D/g, "");
    const r = await api("2fa/confirm", { method: "POST", body: JSON.stringify({ code }) });
    if (r.status === 200) { toast("Phone code is on"); reload({ codes: r.body.recovery }); }
    else if (r.status === 410) { toast("That took too long. Start again."); drawSecurity(fa, bk); }
    else toast("That code didn't match. Check the time on your phone and try the newest code."); };
  const codeVal = () => ($("#f-code") || {}).value || "";
  const nr = $("[data-newrec]"); if (nr) nr.onclick = async () => { const r = await api("2fa/recovery", { method: "POST", body: JSON.stringify({ code: codeVal() }) });
    if (r.status === 200) reload({ codes: r.body.recovery }); else toast("Enter a current code from your phone first."); };
  const of = $("[data-off]"); if (of) of.onclick = () => askInline(of.parentElement, "Turn off the phone code? Your PIN alone will open the client book.", "Turn it off", async () => {
    const r = await api("2fa/off", { method: "POST", body: JSON.stringify({ code: codeVal() }) }); if (r.status === 200) { toast("Phone code is off"); reload(); } else toast("Enter a current code from your phone first."); });
  const file = (obj, nm) => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 1)], { type: "application/json" })); a.download = nm; document.body.appendChild(a); a.click(); a.remove(); };
  sheet.querySelectorAll("[data-dl]").forEach(x => x.onclick = async () => { const r = await api("backups/" + x.dataset.dl); if (r.status === 200) file(r.body.db, "client-book-" + x.dataset.dl + ".json"); else toast("Couldn't get that copy."); });
  $("[data-dlnow]").onclick = () => file(db, "client-book-" + iso(new Date()) + ".json");
  sheet.querySelectorAll("[data-restore]").forEach(x => x.onclick = () => { const box = $("[data-restconf]"), d = x.dataset.restore; box.hidden = false;
    box.innerHTML = `<p style="font-size:13px">Go back to the book as it was on ${dLabel(d)}? Anything added since then is replaced. A copy of the book as it is now is kept first, so you can undo this. <button class="btn" data-ok>Restore ${dLabel(d)}</button> <button class="btn ghost" data-no>Cancel</button></p>`;
    box.querySelector("[data-no]").onclick = () => { box.hidden = true; };
    box.querySelector("[data-ok]").onclick = async () => { clearTimeout(saveTimer); if (saving || dirty) { queueSave(0); toast("Saving first, try again in a moment."); return; }
      const r = await api("backups/" + d + "/restore", { method: "POST" }); if (r.status !== 200) { toast("Couldn't restore. Nothing changed."); return; }
      await fetchBook(); setState("Saved"); toast("Restored the book from " + dLabel(d)); reload(); }; });
}
function recoveryBox(codes) {
  return `<div class="recov"><p style="font-size:13px;margin:0"><b>Save these recovery codes now.</b> They show only once. Each one opens the book once if you lose your phone.</p>
  <pre>${codes.map(esc).join("\n")}</pre></div>`;
}

/* ---------- connections ---------- */
async function openConnections() {
  openId = "__conn";
  sheet.innerHTML = `<div class="sheet-h"><h2>Connections</h2><button class="x" aria-label="Close">×</button></div><p class="muted">Loading…</p>`;
  openPanel(); sheet.querySelector(".x").onclick = () => closeSheet();
  const [r, ml] = await Promise.all([api("setup"), api("meta")]);
  if (r.status !== 200) { sheet.querySelector("p").textContent = "Couldn't load your connection details. Try again in a moment."; return; }
  const { key, base, script: scriptV, alertsLast, summaryLast, chaseLast } = r.body;
  const ago2 = t => t ? new Date(t).toLocaleString("en-CA", { weekday: "short", hour: "numeric", minute: "2-digit" }) : "";
  const dot = on => on ? "" : 'style="background:var(--muted);box-shadow:0 0 0 4px var(--surface-2)"';
  const googleMeta = db.meta.filter(x => x.via === "Google").length;
  const script = gmailScript(base, key);
  const m = db.mail;
  sheet.innerHTML = `<div class="sheet-h"><h2>Connections</h2><button class="x" aria-label="Close">×</button></div>
  <div class="card box"><div class="inbox-h"><span class="dot" ${dot(gKey())}></span><h3>Google address search</h3><span class="meta">${gKey() ? "On" : "Using OpenStreetMap"}</span></div>
    <p class="muted" style="font-size:14px">Address suggestions come from Google instead of OpenStreetMap. You need a key from Google Cloud. It's free for your use, but Google asks for a card when you set it up.</p>
    <ol class="steps">
      <li>Open <a href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noopener">Google Cloud</a>, sign in, name the project <b>Client book</b> and click <b>Create</b>.</li>
      <li>Open <a href="https://console.cloud.google.com/billing" target="_blank" rel="noopener">Billing</a> and link a billing account (card) to the project.</li>
      <li>Turn on <a href="https://console.cloud.google.com/apis/library/maps-backend.googleapis.com" target="_blank" rel="noopener">Maps JavaScript API</a> and <a href="https://console.cloud.google.com/apis/library/places.googleapis.com" target="_blank" rel="noopener">Places API (New)</a>: open each and click <b>Enable</b>.</li>
      <li>Open <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noopener">Credentials</a>, click <b>Create credentials</b>, then <b>API key</b>.</li>
      <li>Click the new key to edit it. Under <b>Application restrictions</b> pick <b>Websites</b> and add <b>https://gentianhysenaj.com/*</b>. Under <b>API restrictions</b> pick <b>Restrict key</b> and tick the two APIs above. Click <b>Save</b>.</li>
      <li>Copy the key (it starts with AIza), paste it below and click <b>Save</b>.</li>
    </ol>
    <div class="field"><label for="gkeyIn">Google key</label><div class="inline-add"><input id="gkeyIn" value="${esc(gKey())}" placeholder="AIza…" autocomplete="off"><button class="btn primary" id="gkeySave">Save</button></div></div>
  </div>
  <div class="card box"><div class="inbox-h"><span class="dot" ${m && m.last ? "" : 'style="background:var(--muted);box-shadow:0 0 0 4px var(--surface-2)"'}></span><h3>Gmail check, lead alerts, morning summary</h3>
    <span class="meta">${m && m.last ? "Last ran " + esc(new Date(m.last).toLocaleString("en-CA", { weekday: "short", hour: "numeric", minute: "2-digit" })) : "Not connected"}</span></div>
    <p class="muted" style="font-size:14px">One small script runs inside your own Google account and does these jobs. Nobody else gets access to your Gmail.</p>
    <ul class="jobs">
      <li><b>Email check</b>, 8 AM and 2 PM: finds emails about your open deals (street address, MLS number or your client's email) and adds the sender, subject and first lines to the deal. Documents attached to those emails are filed on the deal and ticked off your brokerage list.</li>
      <li><b>Paperwork chase-ups</b>, each morning for conditional and firm deals (or when you ask on a deal): writes emails to the other agent or your client for missing paperwork and leaves them in your Gmail Drafts. Nothing is sent without you. <span class="dot-l"><span class="dot" ${dot(chaseLast)}></span>${chaseLast ? "Last ran " + esc(ago2(chaseLast)) : "Not running yet"}</span></li>
      <li><b>New-lead alert</b>, every 5 minutes: when a lead comes in from your website, Meta or Google, you get an email with their name, phone and answers. Turn on Gmail notifications on your phone to hear it right away. <span class="dot-l"><span class="dot" ${dot(alertsLast)}></span>${alertsLast ? "Last checked " + esc(ago2(alertsLast)) : "Not running yet"}</span></li>
      <li><b>Morning summary</b>, 7 AM: today's follow-ups, who to call first, birthdays and anniversaries, and deal deadlines this week. <span class="dot-l"><span class="dot" ${dot(summaryLast)}></span>${summaryLast ? "Last sent " + esc(ago2(summaryLast)) : "Not sent yet"}</span></li>
    </ul>
    ${m && m.last && scriptV < 3 ? `<p class="note">Your script is an older copy, from before automatic replies. Copy the new script below, paste it over the old one in the same Apps Script project, save, and run <b>setup</b> once more.</p>` : ""}
    <ol class="steps">
      <li>On a computer, signed in to the Gmail you use for work, open <a href="https://script.google.com/home/projects/create" target="_blank" rel="noopener">script.google.com</a>. A new project opens.</li>
      <li>Delete what's in the editor, then tap <b>Copy script</b> below and paste it in.</li>
      <li>Click the save icon. Name it <b>Client book email check</b>.</li>
      <li>In the menu next to <b>Run</b>, pick <b>setup</b>, then click <b>Run</b>.</li>
      <li>Google asks for permission. Click <b>Review permissions</b>, pick your account, then <b>Advanced</b> and <b>Go to Client book email check</b>, then <b>Allow</b>. (Google shows this warning for any script you write yourself.)</li>
      <li>That's it. Come back here: the dots turn green after the first runs. You'll also get a first morning summary right away so you can see what it looks like.</li>
    </ol>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary" id="cpScript">Copy script</button><button class="btn ghost" id="showScript">Show script</button></div>
    <textarea class="paste" id="scriptBox" readonly hidden style="min-height:220px">${esc(script)}</textarea>
  </div>
  <div class="card box" id="metaBox"></div>
  <div class="card box"><div class="inbox-h"><span class="dot" ${dot(googleMeta)}></span><h3>Google Ads lead forms</h3><span class="meta">${googleMeta ? googleMeta + " leads received" : "Not connected"}</span></div>
    <p class="muted" style="font-size:14px">Google Ads can send each lead form straight here, no extra service needed.</p>
    <ol class="steps">
      <li>In Google Ads, open the campaign with your lead form, then <b>Assets</b> and your <b>Lead form</b>, and click to edit it.</li>
      <li>Scroll to <b>Lead delivery</b> (or <b>Other data integration options</b>) and choose <b>Webhook integration</b>.</li>
      <li>Webhook URL: paste the address below. Key: paste your key below.</li>
      <li>Click <b>Send test data</b>. A test lead shows up in your Ad leads tab within a minute. Then save the form.</li>
    </ol>
    <div class="field"><label>Webhook URL</label><div class="inline-add"><input readonly value="${esc(base)}/google-lead" id="cpGUrl"><button class="btn" data-copy="cpGUrl">Copy</button></div></div>
    <div class="field"><label>Key</label><div class="inline-add"><input readonly value="${esc(key)}" id="cpGKey"><button class="btn" data-copy="cpGKey">Copy</button></div></div>
  </div>`;
  metaBox(ml.status === 200 ? ml.body : { on: false }, base);
  sheet.querySelector("#gkeySave").onclick = () => { const v = sheet.querySelector("#gkeyIn").value.trim();
    if (v && !/^AIza[\w-]{30,}$/.test(v)) { toast("That doesn't look like a Google key. It starts with AIza."); return; }
    db.settings = db.settings || {}; db.settings.gkey = v; gFailed = false; save(); toast(v ? "Google address search is on" : "Back to OpenStreetMap"); openConnections(); };
  sheet.querySelector(".x").onclick = () => closeSheet();
  const copy = async (text, label) => { try { await navigator.clipboard.writeText(text); toast(label === "Copied" ? "Copied" : label + " copied"); } catch (e) { toast("Select it and copy by hand"); } };
  sheet.querySelector("#cpScript").onclick = () => copy(script, "Script");
  sheet.querySelector("#showScript").onclick = () => { const b = sheet.querySelector("#scriptBox"); b.hidden = !b.hidden; };
  sheet.querySelectorAll("[data-copy]").forEach(b => b.onclick = () => copy(sheet.querySelector("#" + b.dataset.copy).value, "Copied"));
}
// The Facebook and Instagram part of the Connections page: how it's doing, or how to set it up.
function metaBox(m, base) {
  const box = sheet.querySelector("#metaBox"); if (!box) return;
  const at = t => t ? new Date(t).toLocaleString("en-CA", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "", a = (u, l) => `<a href="${u}" target="_blank" rel="noopener">${l}</a>`;
  metaNow = { on: !!m.on, warn: m.warn || "", stale: false };
  const twins = {}; (m.forms || []).forEach(f => { twins[f.name] = (twins[f.name] || 0) + 1; });
  const site = base.replace(/\/api\/crm$/, "");
  const APP = "Gentian Hysenaj CRM", appPage = "https://developers.facebook.com/apps/1061011126336623/settings/basic/";
  const instant = `<ol class="steps">
      <li>Open ${a(appPage, "your Meta app's settings")}. It should already have your logo, a category and <b>${esc(site)}/privacy/</b> as both the <b>Privacy policy URL</b> and the <b>User data deletion</b> URL.</li>
      <li>Look at <b>Publish</b> in the menu on the left. If it says <b>Unpublished</b>, click it, then click the <b>Publish</b> button. You're only using your own leads, so Meta doesn't need to review the app.</li>
      <li>The app secret has to be saved here too${m.on ? (m.hasSecret ? " (it already is)" : ". Add it under <b>Change the key or app secret</b>") : ", in the <b>App secret</b> box above"}.</li></ol>`;
  const steps = `<ol class="steps">
      <li>On a computer, open ${a("https://developers.facebook.com/tools/explorer/", "Meta's Graph API Explorer")}, signed in to the Facebook account you run your ads with. Under <b>Meta App</b>, pick <b>${APP}</b>. That's your private connection. Nobody else uses it.</li>
      <li>Under <b>Add a Permission</b>, tick these seven: <b>leads_retrieval</b>, <b>ads_read</b>, <b>ads_management</b>, <b>pages_show_list</b>, <b>pages_read_engagement</b>, <b>pages_manage_ads</b> and <b>pages_manage_metadata</b>.</li>
      <li>Click <b>Generate Access Token</b>. In the Facebook window that opens, continue as yourself, choose the page your ads are on, and leave every permission on.</li>
      <li>Click the small copy icon beside the <b>Access Token</b> box and paste the key into the <b>${m.on ? "New key" : "Key"}</b> box here. Do it right away, because this key stops working after an hour or two if it isn't saved here.</li>
      <li>${m.on && m.hasSecret ? "Leave <b>App secret</b> empty. It's already saved here." : `Open ${a(appPage, "your Meta app's settings")}, click <b>Show</b> beside <b>App secret</b>, enter your Facebook password, and copy the code into the <b>App secret</b> box here.`}</li>
      <li>Click <b>${m.on ? "Save" : "Connect"}</b>. Only paste the key and the secret here, never in a chat or an email.</li>
    </ol>`;
  const keyForm = `<form id="mlForm" class="ml-form">
      <div class="field"><label for="mlKey">${m.on ? "New key" : "Key"}</label><input id="mlKey" class="masked" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${m.on ? "Leave empty to keep the one saved" : "EAA…"}"></div>
      <div class="field"><label for="mlSecret">App secret (${m.on && m.hasSecret ? "leave empty to keep the one saved" : "from your Meta app's settings"})</label><input id="mlSecret" class="masked" autocomplete="off" autocapitalize="off" spellcheck="false"></div>
      <div class="field" id="mlPages" hidden><label for="mlPage">Which page are your ads on?</label><select id="mlPage"></select></div>
      <p class="err" id="mlErr" role="alert"></p>
      <div><button class="btn primary" type="submit">${m.on ? "Save" : "Connect"}</button></div></form>`;
  box.innerHTML = `<div class="inbox-h"><span class="dot" ${m.on && !m.warn ? "" : 'style="background:var(--muted);box-shadow:0 0 0 4px var(--surface-2)"'}></span><h3>Facebook and Instagram lead forms</h3><span class="meta">${m.on ? (m.warn ? "Needs a look" : "Connected") : "Not connected"}</span></div>
  ${m.on ? `${m.warn ? `<p class="note bad"><b>${esc(m.warn)}</b>${m.detail ? "<br>Meta's words: " + esc(m.detail) : ""}</p>` : ""}
    <p class="muted" style="font-size:14px">New leads from every lead form on <b>${esc(m.page)}</b> come straight here, with the ad they came from. ${m.instant && m.called ? "They arrive within seconds." : "They arrive within 5 minutes."}</p>
    <dl class="facts"><dt>Last checked</dt><dd>${esc(at(m.ok) || "Not yet")}</dd><dt>Last lead</dt><dd>${esc(at(m.lastLead) || "None yet")}</dd>${m.ends ? `<dt>Key ends</dt><dd>${esc(at(m.ends))}</dd>` : ""}</dl>
    ${m.adNames ? "" : `<p class="note">Leads come in, but Meta isn't sharing the ad names. Make a new key with <b>ads_read</b> ticked (step 2).</p>`}
    ${(m.forms || []).length ? `<details class="plan"><summary>${m.forms.length === 1 ? "1 lead form" : m.forms.length + " lead forms"} on this page</summary><ul class="jobs">${m.forms.map(f => `<li><b>${esc(f.name || "Form")}</b>${twins[f.name] > 1 ? " (number ending " + esc(f.id.slice(-4)) + ")" : ""}: ${f.n === null || f.n === undefined ? "" : f.n + (f.n === 1 ? " lead" : " leads")}${f.status && f.status !== "ACTIVE" ? ", " + esc(f.status.toLowerCase()) : ""}</li>`).join("")}</ul></details>` : `<p class="muted" style="font-size:13px">No lead forms on this page yet.</p>`}
    ${m.instant && m.called ? "" : `<details class="plan"><summary>Get leads within seconds (optional)</summary>${instant}${m.instantWhy ? `<p class="note">Meta said: ${esc(m.instantWhy)}</p>` : ""}</details>`}
    <details class="plan"${m.warn ? " open" : ""}><summary>Change the key or app secret</summary>${keyForm}<details class="plan"><summary>See the setup steps again</summary>${steps}</details></details>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" id="mlCheck">Check for leads now</button><button class="btn ghost" id="mlOff">Disconnect</button></div>`
  : `<p class="muted" style="font-size:14px">New leads come straight from Meta into your Ad leads tab and your contacts, with the name of the ad they came from. Set it up on a computer in about 5 minutes. It's free, and Meta asks you to make a new key about every 3 months. You'll get a reminder here first.</p>
    ${steps}${keyForm}
    <details class="plan"><summary>Get leads within seconds (optional)</summary><p class="muted" style="font-size:13px">Without this, new leads arrive within 5 minutes.</p>${instant}</details>`}`;
  const f = box.querySelector("#mlForm"), q = s => box.querySelector(s), busy = (b, on, l) => { b.disabled = on; b.textContent = l; };
  f.onsubmit = async e => {
    e.preventDefault(); const b = f.querySelector("[type=submit]"), was = b.textContent, err = q("#mlErr"); err.textContent = "";
    if (!q("#mlKey").value.trim() && !(m.on && q("#mlSecret").value.trim())) { err.textContent = "Paste the key first."; return; }
    busy(b, true, "Asking Meta…");
    let r; try { r = await api("meta/connect", { method: "POST", body: JSON.stringify({ token: q("#mlKey").value, secret: q("#mlSecret").value, page: q("#mlPages").hidden ? "" : q("#mlPage").value }) }); } catch (e2) { r = { status: 0, body: {} }; }
    busy(b, false, was);
    if (r.body.pages) { q("#mlPages").hidden = false; q("#mlPage").innerHTML = r.body.pages.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join(""); err.textContent = "Pick the page your ads are on, then press the button again."; return; }
    if (r.status !== 200) { err.textContent = (r.body.error || "Couldn't reach the server. Check your connection and try again.") + (r.body.detail ? " Meta's words: " + r.body.detail : ""); return; }
    metaBox(r.body.status, base); toast(r.body.added ? "Connected. " + r.body.added + (r.body.added === 1 ? " lead" : " leads") + " brought over" : "Connected. New leads will come here on their own");
    bringIn(r.body.added);
  };
  if (!m.on) return;
  q("#mlCheck").onclick = async e => { const b = e.target; busy(b, true, "Checking…"); const r = await api("meta/check", { method: "POST", body: JSON.stringify({ all: true }) }).catch(() => ({}));
    if (r.status !== 200) { busy(b, false, "Check for leads now"); toast("Couldn't check. Try again in a moment."); return; }
    metaBox(r.body.status, base); if (!r.body.status.warn) toast(r.body.added ? r.body.added + (r.body.added === 1 ? " new lead" : " new leads") : "No new leads"); bringIn(r.body.added); };
  q("#mlOff").onclick = async e => { const b = e.target; if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "Tap again to disconnect"; return; }
    const r = await api("meta/off", { method: "POST", body: "{}" }); if (r.status === 200) { metaBox({ on: false }, base); toast("Disconnected. Your leads stay in your client book"); } };
}
// Adds leads the server just picked up to the open book, without closing what's on screen.
async function bringIn(n) { if (!n) return; if (dirty || saving) await saveNow(); if (dirty || saving) return; if (await fetchBook()) render(); }
function gmailScript(base, key) {
  return `// Client book helper for gentianhysenaj.com/crm
// 1. Email check at about 8 AM and 2 PM (Toronto time): looks for emails about your open deals and sends the
//    sender, subject and first lines to your client book. Nothing else leaves Gmail.
// 2. New-lead alerts every 5 minutes, sent to you from your own Gmail. If you turn on automatic replies in your
//    client book, each new lead also gets one short reply from you.
// 3. A morning summary at about 7 AM.
// 4. Paperwork: documents attached to emails about a deal are filed on that deal, and chase-up emails for missing
//    paperwork are left in your Gmail Drafts. Apart from those automatic replies, this
//    script only ever sends emails to yourself.
const CRM = "${base}/hook";
const KEY = "${key}";

function checkInbox() {
  const res = UrlFetchApp.fetch(CRM + "/deals", { headers: { "x-crm-key": KEY } });
  const deals = JSON.parse(res.getContentText()).deals || [];
  const props = PropertiesService.getScriptProperties();
  const since = Number(props.getProperty("since")) || (Date.now() - 3 * 86400000);
  const started = Date.now();
  const seen = {};
  const items = [];
  deals.forEach(function (d) {
    const terms = [];
    const street = String(d.addr).split(",")[0].trim();
    if (street) terms.push('"' + street.replace(/"/g, "") + '"');
    if (d.mls) terms.push('"' + d.mls + '"');
    if (d.email) terms.push("from:" + d.email, "to:" + d.email);
    if (!terms.length) return;
    const q = "(" + terms.join(" OR ") + ") after:" + Math.floor(since / 1000) + " -in:chats";
    GmailApp.search(q, 0, 25).forEach(function (thread) {
      thread.getMessages().forEach(function (m) {
        if (m.getDate().getTime() < since) return;
        const id = m.getId();
        if (seen[d.id + id]) return;
        seen[d.id + id] = true;
        items.push({ deal: d.id, id: id, from: m.getFrom(), subject: m.getSubject(),
          snippet: m.getPlainBody().replace(/\\s+/g, " ").slice(0, 300), date: m.getDate().toISOString() });
        fileAttachments(d.id, m);
      });
    });
  });
  UrlFetchApp.fetch(CRM + "/email", { method: "post", contentType: "application/json", headers: { "x-crm-key": KEY },
    payload: JSON.stringify({ items: items.slice(0, 150), checkedAt: new Date(started).toISOString() }) });
  props.setProperty("since", String(started));
}

// Documents (PDF, Word, photos up to 5 MB) attached to an email about a deal go onto that deal.
function fileAttachments(dealId, m) {
  const atts = m.getAttachments({ includeInlineImages: false }).filter(function (a) {
    const t = a.getContentType(), n = a.getSize();
    return n <= 5242880 && (/pdf|word|officedocument|msword/.test(t) || (/^image\\//.test(t) && n > 40000));
  });
  atts.forEach(function (a) {
    UrlFetchApp.fetch(CRM + "/file", { method: "post", contentType: a.getContentType(), payload: a.copyBlob().getBytes(), muteHttpExceptions: true,
      headers: { "x-crm-key": KEY, "x-deal": dealId, "x-file-name": encodeURIComponent(a.getName()), "x-msg": m.getId(), "x-from": encodeURIComponent(m.getFrom()),
        "x-subject": encodeURIComponent(m.getSubject()), "x-date": m.getDate().toISOString(), "x-count": String(atts.length) } });
  });
}

// Chase-up emails for missing paperwork, left in Drafts for you to check and send.
function chaseDrafts(daily) {
  const res = UrlFetchApp.fetch(CRM + "/chase" + (daily ? "?daily=1" : ""), { headers: { "x-crm-key": KEY } });
  const list = JSON.parse(res.getContentText()).drafts || [];
  list.forEach(function (x) { GmailApp.createDraft(x.to, x.subject, x.body); });
  return list.length;
}

// Every 5 minutes: email you about each new lead from your website, Meta or Google ads.
function alertNewLeads() {
  const res = UrlFetchApp.fetch(CRM + "/alerts", { headers: { "x-crm-key": KEY, "x-script": "3" } });
  const data = JSON.parse(res.getContentText());
  const me = Session.getEffectiveUser().getEmail();
  const from = { search: "your home search", contact: "your contact form", meta: "a Meta ad", google: "a Google ad" };
  (data.items || []).forEach(function (l) {
    const nm = ((l.first || "") + " " + (l.last || "")).trim() || "Someone";
    const lines = [];
    if (l.phone) lines.push("Phone: " + l.phone);
    if (l.email) lines.push("Email: " + l.email);
    if (l.reason) lines.push("About: " + l.reason);
    if (l.ad) lines.push("Ad: " + l.ad);
    Object.keys(l.answers || {}).forEach(function (k) { lines.push(k + ": " + l.answers[k]); });
    if (l.message) lines.push("Message: " + l.message);
    const tel = String(l.phone || "").replace(/[^0-9+]/g, "");
    let replied = false;
    if (l.reply) {
      try {
        GmailApp.sendEmail(l.reply.to, l.reply.subject, l.reply.body, { name: "Gentian Hysenaj" });
        replied = true;
        UrlFetchApp.fetch(CRM + "/replied", { method: "post", contentType: "application/json", headers: { "x-crm-key": KEY }, muteHttpExceptions: true,
          payload: JSON.stringify({ lead: l.id, email: l.reply.to, subject: l.reply.subject }) });
      } catch (e) { console.error(e); }
      lines.push(replied ? "Your automatic reply was sent." : "Your automatic reply could not be sent.");
    }
    const html = "<p><b>" + nm + "</b> just came in from " + (from[l.kind] || "your website") + ".</p><p>" +
      lines.map(function (x) { return x.replace(/&/g, "&amp;").replace(/</g, "&lt;"); }).join("<br>") + "</p>" +
      (tel ? '<p><a href="tel:' + tel + '">Call ' + nm + " now</a></p>" : "") + '<p><a href="' + data.crm + '">Open your client book</a></p>';
    MailApp.sendEmail({ to: me, subject: "New lead: " + nm + " (" + (from[l.kind] || "website") + ")", body: nm + "\\n" + lines.join("\\n") + "\\n" + data.crm, htmlBody: html });
  });
  chaseDrafts(false);
}

// 7 AM: your day in one email.
function morningSummary() {
  const drafted = chaseDrafts(true);
  const res = UrlFetchApp.fetch(CRM + "/summary?drafted=" + drafted, { headers: { "x-crm-key": KEY } });
  const s = JSON.parse(res.getContentText());
  MailApp.sendEmail({ to: Session.getEffectiveUser().getEmail(), subject: s.subject, body: s.text, htmlBody: s.html });
}

// Run this once (and again after pasting a newer copy). It sets up the email checks, the lead alerts and the
// morning summary, then runs each one so you can see it working.
function setup() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger("checkInbox").timeBased().atHour(8).everyDays(1).inTimezone("America/Toronto").create();
  ScriptApp.newTrigger("checkInbox").timeBased().atHour(14).everyDays(1).inTimezone("America/Toronto").create();
  ScriptApp.newTrigger("alertNewLeads").timeBased().everyMinutes(5).create();
  ScriptApp.newTrigger("morningSummary").timeBased().atHour(7).everyDays(1).inTimezone("America/Toronto").create();
  checkInbox();
  alertNewLeads();
  morningSummary();
}
`;
}

/* ---------- pipeline ---------- */
const PIPE_MAX = 15;
let pipeStage = null, pipeQ = "", pipeSort = "due", pipeSub = "warm";
// Follow-ups that are due come first (oldest first), then upcoming ones, then the rest, newest first.
function pipeOrder(a, b) {
  const fa = a.follow || "9999", fb = b.follow || "9999";
  if (fa !== fb) return fa.localeCompare(fb);
  return (b.created || "").localeCompare(a.created || "");
}
function pipeCard(c) {
  const sub = c.crit && c.crit.max ? money(c.crit.min) + " to " + money(c.crit.max) + (c.crit.areas ? " · " + c.crit.areas : "") : (c.phone || c.source || "");
  return `<div class="deal pcard" draggable="true" data-id="${c.id}" data-open="${c.id}" tabindex="0">
    <div class="pc-top"><b>${esc(name(c))}</b>${c.follow ? `<span class="pill ${isDue(c) ? "due" : ""}">${dueLabel(c)}</span>` : ""}</div>
    ${leadOf(c) ? `<div class="pc-sub"><small>${esc(c.type)}${sub ? " · " + esc(sub) : ""}</small>${coldPill(c)}</div>` : `<small>${esc(c.type)}${sub ? " · " + esc(sub) : ""}</small>`}</div>`;
}
function renderPipeline() {
  const el = $id("v-pipeline");
  if (pipeStage) return renderPipeStage(el);
  el.innerHTML = `<div class="sec-h"><h2>Pipeline</h2><span class="board-hint">Each stage shows ${PIPE_MAX} clients, due follow-ups first. Click a stage name to see everyone in it. Drag a client to move them.</span></div>
  <div class="board">${STAGES.map(s => { const cs = db.contacts.filter(c => c.stage === s && !isCold(c)).sort(s === "Contacted" ? leadOrder : pipeOrder); const more = cs.length - PIPE_MAX;
    const cold = s === "Contacted" ? db.contacts.filter(isCold) : [];
    return `<div class="col" data-stage="${s}">
    <button class="col-h" data-pipe="${s}" data-sub="warm" aria-label="See all ${cs.length} in ${s}"><b>${s}</b><span>${cs.length} ›</span></button>
    ${s === "Contacted" ? `<div class="cold-box"><button class="cold-h" data-pipe="Contacted" data-sub="cold"><b>Lead status</b><span>${cold.length} parked ›</span></button>
      ${LEAD.map(l => { const n = db.contacts.filter(c => leadOf(c) === l.k).length; return `<button class="cold-zone ${leadCls(l.k)}" data-coldzone="${esc(l.k)}" data-pipe="Contacted" data-sub="${esc(l.k)}" title="${esc(l.d)}"><i aria-hidden="true"></i><span>${esc(l.k)}</span><b>${n}</b></button>`; }).join("")}
      <small class="cold-hint">Drag someone onto a status</small></div>` : ""}
    ${cs.length ? cs.slice(0, PIPE_MAX).map(pipeCard).join("") : `<p class="col-empty">No one here</p>`}
    ${more > 0 ? `<button class="col-more" data-pipe="${s}" data-sub="warm">See all ${cs.length} →</button>` : ""}
    </div>`; }).join("")}</div>`;
  el.querySelectorAll("[data-pipe]").forEach(b => b.onclick = () => { pipeStage = b.dataset.pipe; pipeSub = b.dataset.sub || "warm"; pipeQ = ""; renderPipeline(); window.scrollTo(0, 0); });
  el.querySelectorAll("[data-coldzone]").forEach(z => {
    z.addEventListener("dragover", e => { e.preventDefault(); e.stopPropagation(); z.classList.add("over"); });
    z.addEventListener("dragleave", () => z.classList.remove("over"));
    z.addEventListener("drop", e => { e.preventDefault(); e.stopPropagation(); z.classList.remove("over"); const c = byId(e.dataTransfer.getData("text/plain"));
      if (c && setStage(c, "cold:" + z.dataset.coldzone)) { save(); render(); toast(c.first + " marked " + z.dataset.coldzone); } });
  });
  el.querySelectorAll(".deal").forEach(d => {
    d.addEventListener("dragstart", e => { d.classList.add("dragging"); e.dataTransfer.setData("text/plain", d.dataset.id); });
    d.addEventListener("dragend", () => d.classList.remove("dragging"));
  });
  el.querySelectorAll(".col").forEach(col => {
    col.addEventListener("dragover", e => { e.preventDefault(); col.classList.add("over"); });
    col.addEventListener("dragleave", () => col.classList.remove("over"));
    col.addEventListener("drop", e => { e.preventDefault(); col.classList.remove("over"); moveStage(byId(e.dataTransfer.getData("text/plain")), col.dataset.stage); });
  });
}
function moveStage(c, value) {
  if (!c || !setStage(c, value)) return;
  save(); render(); toast(c.first + " moved to " + stageLabel(c));
}
function renderPipeStage(el) {
  const inStage = db.contacts.filter(c => c.stage === pipeStage);
  const contacted = pipeStage === "Contacted";
  if (!contacted) pipeSub = "warm";
  const all = !contacted ? inStage : pipeSub === "warm" ? inStage.filter(c => !isCold(c)) : pipeSub === "cold" ? inStage.filter(isCold) : pipeSub === "none" ? inStage.filter(c => !leadOf(c)) : inStage.filter(c => leadOf(c) === pipeSub);
  if (!el.querySelector("#pipeList")) {
    el.innerHTML = `<div><button class="btn ghost" id="pipeBack" style="padding-left:0">← All stages</button></div>
    <div class="sec-h"><h2 id="pipeTitle"></h2><span class="meta" id="pipeCount"></span></div>
    <div class="stage-chips">${STAGES.map(s => `<button class="chip" data-stagechip="${s}">${s} <span class="muted">${db.contacts.filter(c => c.stage === s).length}</span></button>`).join("")}</div>
    <div class="sub-chips" id="pipeSubs"></div>
    <div class="filters"><input class="search" id="pipeQ" type="search" placeholder="Search this stage" aria-label="Search this stage">
      <select id="pipeSort" aria-label="Sort" class="sortsel"><option value="due">Follow-up date</option><option value="new">Newest first</option><option value="name">Name A to Z</option></select></div>
    <div class="card list" id="pipeList"></div>`;
    el.querySelector("#pipeBack").onclick = () => { pipeStage = null; renderPipeline(); };
    el.querySelector("#pipeQ").oninput = e => { pipeQ = e.target.value.toLowerCase(); renderPipeStage(el); };
    el.querySelector("#pipeSort").onchange = e => { pipeSort = e.target.value; renderPipeStage(el); };
    el.querySelectorAll("[data-stagechip]").forEach(b => b.onclick = () => { pipeStage = b.dataset.stagechip; pipeSub = "warm"; pipeQ = ""; el.querySelector("#pipeQ").value = ""; renderPipeStage(el); });
  }
  const subs = el.querySelector("#pipeSubs");
  subs.hidden = !contacted;
  if (contacted) {
    const cold = inStage.filter(isCold);
    subs.innerHTML = [["warm", "Active", inStage.length - cold.length, ""], ["cold", "All parked", cold.length, ""], ["none", "Not sorted yet", inStage.filter(c => !leadOf(c)).length, ""]]
      .concat(LEAD.map(l => [l.k, l.k, inStage.filter(c => leadOf(c) === l.k).length, " " + leadCls(l.k)]))
      .map(([k, l, n, cls], i) => `${i === 3 ? '<span class="sub-sep" aria-hidden="true"></span>' : ""}<button class="chip${cls}" data-sub="${esc(k)}" aria-pressed="${pipeSub === k}"${LEADK[k] ? ` title="${esc(LEADK[k].d)}"` : ""}>${cls ? '<i aria-hidden="true"></i>' : ""}${esc(l)} <span class="muted">${n}</span></button>`).join("");
    subs.querySelectorAll("[data-sub]").forEach(b => b.onclick = () => { pipeSub = b.dataset.sub; renderPipeStage(el); });
  }
  el.querySelector("#pipeSort").value = pipeSort;
  el.querySelectorAll("[data-stagechip]").forEach(b => b.setAttribute("aria-pressed", b.dataset.stagechip === pipeStage));
  const cs = all.filter(c => !pipeQ || phoneHit(pipeQ, c.phone) || [name(c), c.phone, c.email, c.source, adOf(c), (c.tags || []).join(" "), c.crit && c.crit.areas].join(" ").toLowerCase().includes(pipeQ))
    .sort(pipeSort === "name" ? (a, b) => name(a).localeCompare(name(b)) : pipeSort === "new" ? (a, b) => (b.created || "").localeCompare(a.created || "") : contacted ? leadOrder : pipeOrder);
  el.querySelector("#pipeTitle").textContent = !contacted || pipeSub === "warm" ? pipeStage : pipeSub === "cold" ? "Contacted · parked" : pipeSub === "none" ? "Contacted · not sorted yet" : "Contacted · " + pipeSub;
  el.querySelector("#pipeCount").textContent = (pipeQ ? cs.length + " of " : "") + all.length + (all.length === 1 ? " client" : " clients");
  const list = el.querySelector("#pipeList");
  list.innerHTML = cs.length ? cs.map(c => `<div class="row prow" data-open="${c.id}" tabindex="0"><div class="av">${esc(initials(c))}</div>
    <div class="who"><b>${esc(name(c))}</b><small>${esc([c.type, c.phone, leadOf(c) ? LEADK[leadOf(c)].d : "", c.followNote && c.follow ? c.followNote : ""].filter(Boolean).join(" · "))}</small></div>
    <div class="side">${coldPill(c)}${c.follow ? `<span class="pill ${isDue(c) ? "due" : ""}">${dueLabel(c)}</span>` : ""}
      <select class="movesel" data-move="${c.id}" aria-label="Move ${esc(name(c))} to another stage">${stageOptions(c)}</select></div></div>`).join("")
    : `<p class="empty">${all.length ? "No one matches. Try another search." : contacted && pipeSub !== "warm" ? "No one with this status." : "No one in this stage yet."}</p>`;
  list.querySelectorAll("[data-move]").forEach(sel => {
    sel.onclick = e => e.stopPropagation();
    sel.onchange = e => { const c = byId(sel.dataset.move); moveStage(c, e.target.value); };
  });
}

/* ---------- contacts ---------- */
let q = "", filt = "All";
function renderContacts() {
  const el = $id("v-contacts");
  if (!el.firstChild) {
    el.innerHTML = `<div class="sec-h"><h2>Contacts</h2><span style="display:flex;gap:10px;align-items:center"><span class="meta" id="cCount"></span><button class="btn" data-act="import">Import</button></span></div>
    <div class="filters"><input class="search" id="q" type="search" placeholder="Search name, phone, email, area or tag" aria-label="Search contacts">
    ${["All", "Call first", "Buyer", "Seller", "Renters", "Website leads", "Active", "Hot", "Warm", "Parked leads", "Past clients", "No next step", "On a plan", "Can email", "No agreement"].map(f => `<button class="chip" data-f="${f}">${f}</button>`).join("")}</div>
    <div class="card list" id="cList"></div>`;
    el.querySelector("#q").oninput = e => { q = e.target.value.toLowerCase(); renderContacts(); };
    el.querySelectorAll(".chip").forEach(b => b.onclick = () => { filt = b.dataset.f; renderContacts(); });
  }
  el.querySelectorAll(".chip").forEach(b => b.setAttribute("aria-pressed", b.dataset.f === filt));
  const cs = db.contacts.filter(c => {
    if (filt === "Buyer" && !["Buyer", "Both"].includes(c.type)) return false;
    if (filt === "Seller" && !["Seller", "Both"].includes(c.type)) return false;
    if (filt === "Renters" && !["Tenant", "Landlord"].includes(c.type)) return false;
    if (filt === "Can email" && !consentOf(c).ok) return false;
    if (filt === "No agreement" && !needsAgreement(c)) return false;
    if (filt === "Website leads" && !webSrc(c.source)) return false;
    if (filt === "Active" && (["New lead", "Closed"].includes(c.stage) || isCold(c))) return false;
    if (filt === "Parked leads" && !isCold(c)) return false;
    if ((filt === "Hot" || filt === "Warm") && leadOf(c) !== filt) return false;
    if (filt === "Past clients" && !(c.stage === "Closed" || c.source === "Past client")) return false;
    if (filt === "Call first" && !isCallFirst(c)) return false;
    if (filt === "No next step" && !noNext(c)) return false;
    if (filt === "On a plan" && !c.plan) return false;
    if (!q || phoneHit(q, c.phone)) return true;
    return [name(c), c.phone, c.email, c.source, adOf(c), (c.tags || []).join(" "), c.crit && c.crit.areas, partnerName(c.refBy)].join(" ").toLowerCase().includes(q);
  }).sort(filt === "Call first" ? (a, b) => intent(b).s - intent(a).s : filt === "No next step" ? noNextOrder : (a, b) => name(a).localeCompare(name(b)));
  el.querySelector("#cCount").textContent = cs.length + " of " + db.contacts.length;
  el.querySelector("#cList").innerHTML = cs.length ? cs.map(c => row(c, c.stage + (c.phone ? " · " + c.phone : ""))).join("")
    : `<p class="empty">${db.contacts.length ? "No one matches. Try another search." : "No contacts yet. Add one with + New contact, or import a spreadsheet."}</p>`;
}

/* ---------- import ---------- */
let staged = [];
function renderImport() {
  const el = $id("v-import");
  el.innerHTML = `<div><button class="btn ghost" data-go="contacts" style="padding-left:0">← Contacts</button></div><div class="sec-h"><h2>Import contacts</h2><span class="meta">From Excel, Google Sheets or your phone's contacts export</span></div>
  <div class="import">
    <div class="card box">
      <div class="drop" id="drop"><b>Drop a CSV file here</b><span class="muted">Columns like Name, First name, Last name, Email and Phone are picked up on their own.</span>
        <label class="btn" for="file">Choose file</label><input id="file" type="file" accept=".csv,text/csv,.txt" hidden></div>
      <div class="field"><label for="paste">Or paste rows from a spreadsheet</label>
      <textarea class="paste" id="paste" placeholder="First name, Last name, Email, Phone&#10;Lina, Haddad, lina@example.com, 416-555-0101"></textarea></div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:end"><button class="btn" id="readPaste">Read pasted rows</button>
        <div class="field"><label for="impStage">Add at stage</label><select id="impStage">${opt(STAGES, "Contacted")}</select></div>
        <div class="field"><label for="impSrc">How you know them</label><select id="impSrc">${opt(SOURCES, "Sphere")}</select></div></div>
    </div>
    ${stagedAL ? alPreview() : `<div class="card box"><h3>${staged.length ? staged.length + " contacts read" : "Nothing read yet"}</h3>
      ${staged.length ? `<div class="tbl-wrap"><table><tr><th>Name</th><th>Email</th><th>Phone</th><th></th></tr>
      ${staged.map(s => `<tr><td>${esc(s.first + " " + s.last)}</td><td>${esc(s.email)}</td><td>${esc(s.phone)}</td><td>${s.dup ? `<span class="pill due">Already in book</span>` : ""}</td></tr>`).join("")}</table></div>
      <div><button class="btn primary" id="doImport">Add ${staged.filter(s => !s.dup).length} to client book</button> <button class="btn ghost" id="clearImp">Clear</button></div>`
      : `<p class="muted">Pick a file or paste rows and you'll see them here before anything is added. People already in your book are skipped. An AgentLocator export also brings in each lead's call history, notes, pre-approval and timeframe.</p>`}
    </div>`}</div>`;
  const drop = el.querySelector("#drop");
  drop.ondragover = e => { e.preventDefault(); drop.classList.add("over"); };
  drop.ondragleave = () => drop.classList.remove("over");
  drop.ondrop = e => { e.preventDefault(); drop.classList.remove("over"); const f = e.dataTransfer.files[0]; if (f) readFile(f); };
  el.querySelector("#file").onchange = e => { const f = e.target.files[0]; if (f) readFile(f); };
  el.querySelector("#readPaste").onclick = () => parse(el.querySelector("#paste").value);
  const d = el.querySelector("#doImport");
  if (d) d.onclick = () => { const st = el.querySelector("#impStage").value, src = el.querySelector("#impSrc").value; let n = 0;
    staged.filter(s => !s.dup).forEach(s => { db.contacts.push({ id: uid(), first: s.first, last: s.last, email: s.email, phone: s.phone, type: "Buyer", source: src, stage: st, tags: [], follow: null, followNote: "", crit: {}, log: [{ id: uid(), t: nowISO(), k: "note", x: "Imported." }], created: nowISO() }); n++; });
    staged = []; save(); toast(n + " contacts added"); show("contacts"); };
  const c = el.querySelector("#clearImp"); if (c) c.onclick = () => { staged = []; stagedAL = null; render(); };
  const al = el.querySelector("#doAL"); if (al) al.onclick = () => { const r = applyAL(el.querySelector("#impStage").value, el.querySelector("#impSrc").value);
    toast(r.upd + " updated, " + r.add + " added, " + r.entries + " history entries"); show("contacts"); };
}
function alPreview() {
  const ps = stagedAL.people, upd = ps.filter(p => p.match).length, entries = ps.reduce((t, p) => t + p.log.length, 0);
  return `<div class="card box"><h3>AgentLocator export: ${ps.length} people</h3>
    <p class="muted" style="font-size:14px">${upd} are already in your book and get their history added. ${ps.length - upd} are new and get added at the stage on the left. ${stagedAL.rows - ps.length ? (stagedAL.rows - ps.length) + " duplicate rows in the file are merged. " : ""}Nothing you've already typed is overwritten, and importing the same file again doesn't double anything.</p>
    <div class="tbl-wrap"><table><tr><th>Name</th><th>Pre-approved</th><th>Timeframe</th><th>History</th><th></th></tr>
    ${ps.slice().sort((a, b) => (b.pre === "Yes") - (a.pre === "Yes")).map(p => `<tr><td>${esc((p.first + " " + p.last).trim())}</td><td>${esc(p.pre || "—")}</td><td>${esc(p.when || "—")}</td><td>${p.log.length}</td><td>${p.match ? `<span class="pill">Update</span>` : `<span class="pill web">New</span>`}</td></tr>`).join("")}</table></div>
    <div><button class="btn primary" id="doAL">Bring in ${entries} history entries</button> <button class="btn ghost" id="clearImp">Clear</button></div></div>`;
}
function readFile(f) { const r = new FileReader(); r.onload = () => parse(r.result); r.readAsText(f); }

/* ---------- AgentLocator export: bring in call history, notes, pre-approval and timeframe ---------- */
let stagedAL = null;
function csvRows(text) { // full CSV parser: quoted fields with commas, quotes and line breaks
  const rows = []; let row = [], cur = "", q = false;
  for (let i = 0; i < text.length; i++) { const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true; else if (ch === ",") { row.push(cur); cur = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(cur); rows.push(row); row = []; cur = ""; }
    else cur += ch; }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim()));
}
// AgentLocator times are Toronto local time ("2026-07-16 0:31:14")
function torontoISO(s) { const m = String(s || "").match(/(\d{4})-(\d{2})-(\d{2}) (\d{1,2}):(\d{2}):(\d{2})/); if (!m) return null;
  const guess = Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/Toronto", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new Date(guess)).map(x => [x.type, x.value]));
  const off = Date.UTC(+p.year, p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - guess;
  return new Date(guess - off).toISOString(); }
const AL_TAGS = { "L: Pre-Approved": "Pre-approved", "L: Needs Pre-Approval": "Needs pre-approval", "S: First Time Buyer": "First-time buyer", "S: Home Owner": "Home owner", "FO: Just Looking 1+": "Just looking", "S: Renting - Month to Month": "Renting" };
function parseAL(text) {
  const rows = csvRows(text.replace(/^\uFEFF/, "")); const head = rows.shift().map(h => h.trim());
  const col = n => head.indexOf(n);
  const DT = "(\\d{4}-\\d{2}-\\d{2} \\d{1,2}:\\d{2}:\\d{2})";
  const each = (str, re) => { const out = []; let m; re.lastIndex = 0; while ((m = re.exec(str || ""))) out.push(m); return out; };
  const people = [];
  for (const r of rows) {
    const g = n => (col(n) >= 0 ? r[col(n)] || "" : "").trim();
    const sys = g("System Notes");
    const ans = q2 => { const m = sys.match(new RegExp(q2.replace(/\?/g, "\\?") + ":\\s*([^,|]*)")); const v = m ? m[1].trim() : ""; return v && v !== "-" ? v : ""; };
    const rawTags = g("Tags").split(";").map(t => t.trim()).filter(Boolean);
    const preQ = ans("Are you pre-approved for a Mortgage?"), sell = ans("Do you have a home to Sell?"), when = ans("Do you have a timeframe for your purchase?");
    const pre = rawTags.includes("L: Pre-Approved") || /^yes/i.test(preQ) ? "Yes" : rawTags.includes("L: Needs Pre-Approval") || /^no/i.test(preQ) ? "Not yet" : "";
    const log = [];
    for (const m of each(g("Calls"), new RegExp("(.*?)\\|([^|]*)\\|[^|]*\\|" + DT + "\\|([^;]*);?", "gs")))
      log.push({ k: "call", x: (m[2].trim() ? m[2].trim() + (m[1].trim() ? ": " : "") : "") + m[1].trim(), t: torontoISO(m[3]) });
    for (const m of each(g("Notes"), new RegExp("(.*?)\\|([^|]*)\\|" + DT + ";?", "gs"))) { const x = m[1].trim(); if (!x || /^(Stopped|Started) campaign/i.test(x)) continue; log.push({ k: "note", x, t: torontoISO(m[3]) }); }
    for (const m of each(sys, new RegExp("(.*?)\\|System\\|" + DT + ";?", "gs"))) { const x = m[1].trim(); if (/Registration Questionnaire/i.test(x)) log.push({ k: "note", x: "AgentLocator questionnaire: " + x.replace(/^.*?Questionnaire:\s*/i, ""), t: torontoISO(m[2]) }); }
    for (const m of each(g("Tasks"), new RegExp("(.*?)\\|([^|]*)\\|[^|]*\\|" + DT + "\\|([^|]*)\\|([^;]*);?", "gs")))
      log.push({ k: "note", x: "AgentLocator task (" + m[5].trim().toLowerCase() + "): " + m[1].trim() + (m[2].trim() ? " - " + m[2].trim() : ""), t: torontoISO(m[3]) });
    if (g("Lead Description")) log.push({ k: "note", x: "Looking for: " + g("Lead Description"), t: torontoISO(g("Date Lead Registered")) });
    const src = g("Source"), ad = src.match(/^AL-(.+)-PPC$/i);
    log.push({ k: "note", x: "Registered on AgentLocator" + (ad ? " from the " + ad[1].replace(/-/g, " ") + " ad" : src ? " (" + src + ")" : "") + (g("Pipeline") ? ". AgentLocator stage: " + g("Pipeline") : ""), t: torontoISO(g("Date Lead Registered")) });
    const tags = rawTags.map(t => AL_TAGS[t]).filter(Boolean); if (/^yes/i.test(sell)) tags.push("Has home to sell");
    people.push({ first: g("First Name"), last: g("Last Name"), email: g("Email"), phone: CRMPhone.format(g("Phone Number")), pre, when, tags, log: log.filter(l => l.t), registered: torontoISO(g("Date Lead Registered")) });
  }
  // the same person twice in the file (same email, or same phone and first name)
  const merged = [];
  for (const p of people) { const em = p.email.toLowerCase(), ph = digits(p.phone);
    const m = merged.find(x => (em && x.email.toLowerCase() === em) || (ph && digits(x.phone) === ph && x.first.toLowerCase().slice(0, 3) === p.first.toLowerCase().slice(0, 3)));
    if (m) { m.log.push(...p.log); m.tags = [...new Set(m.tags.concat(p.tags))]; m.pre = m.pre || p.pre; m.when = m.when || p.when; if (p.last.length > m.last.length) m.last = p.last; } else merged.push(p); }
  const find = p => { const em = p.email.toLowerCase(), ph = digits(p.phone); return db.contacts.find(c => (em && (c.email || "").toLowerCase() === em) || (ph && digits(c.phone) === ph)); };
  merged.forEach(p => { p.match = find(p); });
  return { people: merged, rows: people.length };
}
function applyAL(stage, src) {
  let upd = 0, add = 0, entries = 0;
  for (const p of stagedAL.people) {
    let c = p.match && byId(p.match.id);
    if (!c) { c = { id: uid(), first: p.first, last: p.last, email: p.email, phone: p.phone, type: "Buyer", source: "AgentLocator", stage, tags: [], follow: null, followNote: "", crit: {}, log: [], created: p.registered || nowISO() }; db.contacts.push(c); add++; }
    else upd++;
    c.crit = c.crit || {};
    if (p.pre && (!c.crit.pre || c.crit.pre === "Not yet")) c.crit.pre = p.pre;
    if (p.when && !c.crit.when) c.crit.when = p.when;
    c.tags = [...new Set((c.tags || []).concat(p.tags))];
    if (["Import", "Sphere", "Other"].includes(c.source)) c.source = "AgentLocator";
    if (!c.last && p.last) c.last = p.last;
    c.log = c.log || [];
    const have = new Set(c.log.filter(l => l.al).map(l => l.al));
    for (const l of p.log) { const key = l.k + "|" + l.t + "|" + l.x.slice(0, 40); if (have.has(key)) continue; have.add(key); c.log.push({ id: uid(), t: l.t, k: l.k, x: l.x, al: key }); entries++; }
    c.log.sort((a, b) => (b.t || "").localeCompare(a.t || ""));
  }
  stagedAL = null; save();
  return { upd, add, entries };
}
function splitLine(l, sep) { const out = []; let cur = "", inq = false; for (const ch of l) { if (ch === '"') inq = !inq; else if (ch === sep && !inq) { out.push(cur); cur = ""; } else cur += ch; } out.push(cur); return out.map(s => s.trim()); }
function parse(text) {
  const first = String(text).slice(0, 2000).toLowerCase();
  if (first.includes("system notes") && first.includes("pipeline")) { stagedAL = parseAL(String(text)); staged = []; render(); return; }
  const lines = String(text).split(/\r?\n/).filter(l => l.trim()); if (!lines.length) { toast("Nothing to read"); return; }
  const sep = lines[0].includes("\t") ? "\t" : ",";
  let head = splitLine(lines[0], sep).map(h => h.toLowerCase());
  const has = head.some(h => /name|mail|phone|mobile/.test(h));
  const rows = (has ? lines.slice(1) : lines).map(l => splitLine(l, sep));
  if (!has) head = ["first name", "last name", "email", "phone"];
  const find = re => head.findIndex(h => re.test(h));
  const iF = find(/first|given/), iL = find(/last|family|surname/), iN = find(/^name$|full name|display name/), iE = find(/mail/), iP = find(/phone|mobile|cell/);
  const known = new Set(db.contacts.flatMap(c => [(c.email || "").toLowerCase(), digits(c.phone)]).filter(Boolean));
  staged = rows.map(r => { let first = iF >= 0 ? r[iF] || "" : "", last = iL >= 0 ? r[iL] || "" : "";
    if (!first && iN >= 0) { const p = (r[iN] || "").split(/\s+/); first = p.shift() || ""; last = p.join(" "); }
    const email = iE >= 0 ? r[iE] || "" : "", phone = iP >= 0 ? CRMPhone.format(r[iP]) : "";
    const dup = (email && known.has(email.toLowerCase())) || (phone && known.has(digits(phone)));
    return { first, last, email, phone, dup }; }).filter(s => s.first || s.email || s.phone);
  render();
}
function exportCSV() {
  const cols = ["First name", "Last name", "Phone", "Email", "Type", "Source", "Stage", "Tags", "Next follow-up", "Follow-up note", "Added", "Email consent", "Consent date", "Email OK until", "Referred by"];
  const q2 = v => '"' + String(v ?? "").replace(/"/g, '""') + '"';
  const lines = [cols.map(q2).join(",")].concat(db.contacts.map(c => [c.first, c.last, c.phone, c.email, c.type, c.source, c.stage, (c.tags || []).join("; "), c.follow || "", c.followNote || "", (c.created || "").slice(0, 10), consentOf(c).label, consentOf(c).date || "", consentOf(c).until || "", partnerName(c.refBy)].map(q2).join(",")));
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" }));
  a.download = "client-book-" + iso(new Date()) + ".csv"; document.body.appendChild(a); a.click(); a.remove();
}

/* ---------- sheet (side panel) ---------- */
const sheet = $id("sheet"), scrim = $id("scrim");
const LOG_MAX = 5;
let openId = null, logKind = "call", logAll = null;
function openPanel() { sheet.classList.add("on"); scrim.classList.add("on"); sheet.setAttribute("aria-hidden", "false"); sheet.scrollTop = 0; setTimeout(() => { const x = sheet.querySelector(".x"); if (x) x.focus(); }, 60); }
function closeSheet(quiet) { sheet.classList.remove("on"); scrim.classList.remove("on"); sheet.setAttribute("aria-hidden", "true"); openId = null; if (!quiet) render(); }
scrim.onclick = () => closeSheet();
document.addEventListener("keydown", e => { if (e.key === "Escape" && openId) closeSheet(); });
const I = {
  call: '<svg viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg>',
  text: '<svg viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.4A8 8 0 1 1 21 12z"/></svg>',
  wa: '<svg viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21l1.6-4.6A9 9 0 1 1 8 19.6z"/><path d="M9 9c0 3 3 6 6 6l1-1.5-2-1-1 .8a4 4 0 0 1-2.3-2.3l.8-1-1-2z"/></svg>',
  mail: '<svg viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>' };
function calLink(title, date, details) { if (!date) return ""; const d = date.replace(/-/g, ""); const n = new Date(date + "T00:00"); n.setDate(n.getDate() + 1);
  return "https://calendar.google.com/calendar/render?action=TEMPLATE&text=" + encodeURIComponent(title) + "&dates=" + d + "/" + iso(n).replace(/-/g, "") + "&details=" + encodeURIComponent(details || ""); }
function confirmRow(label, onYes) {
  return { html: `<div><button class="btn ghost" data-del style="color:var(--due);padding-left:0">${label}</button><span data-delconf hidden> Sure? <button class="btn" data-delyes>Yes, remove</button> <button class="btn ghost" data-delno>Keep</button></span></div>`,
    wire: () => { const c = sheet.querySelector("[data-delconf]"); sheet.querySelector("[data-del]").onclick = () => c.hidden = false; sheet.querySelector("[data-delno]").onclick = () => c.hidden = true; sheet.querySelector("[data-delyes]").onclick = onYes; } };
}

function openContact(id) { openId = id; logAll = null; drawContact(); openPanel(); }
function drawContact() {
  const c = byId(openId); if (!c) return closeSheet(); const cr = c.crit || (c.crit = {});
  const showCrit = !["Seller", "Landlord"].includes(c.type), rent = c.type === "Tenant", ph = digits(c.phone);
  const cons = consentOf(c), agrs = c.agrs || (c.agrs = []), sentTo = c.sentTo || [];
  const pOpts = (cur, blank) => `<option value="">${blank}</option>` + (db.partners || []).map(p => `<option value="${p.id}"${p.id === cur ? " selected" : ""}>${esc(p.name)}${p.kind ? " (" + esc(p.kind) + ")" : ""}</option>`).join("");
  const deals = db.deals.filter(d => d.client === c.id);
  const homeAnnivs = deals.filter(d => d.status === "Closed" && d.close);
  const ins = intent(c), ad = adOf(c), forms = adForms(c);
  const del = confirmRow("Remove this contact", () => { db.contacts = db.contacts.filter(x => x.id !== c.id); db.deals.forEach(d => { if (d.client === c.id) d.client = null; }); save(); closeSheet(); toast("Removed"); });
  sheet.innerHTML = `
  <div class="sheet-h"><div class="av">${esc(initials(c))}</div>
    <div style="min-width:0"><h2>${esc(name(c))}</h2><div class="tags" style="margin-top:4px">${typePill(c)}<span class="pill ${webSrc(c.source) ? "web" : ""}">${esc(c.source)}</span>${ins.s >= 60 && ["New lead", "Contacted"].includes(c.stage) && !noCall(c) ? `<span class="pill hot">Call first</span>` : ""}${coldPill(c)}</div>${ad ? `<p class="from-ad">From the ad <b>${esc(ad)}</b></p>` : ""}</div>
    <button class="x" aria-label="Close">×</button></div>
  <div class="quick">
    <a href="${ph ? "tel:+" + ph : "#"}" data-act-log="call">${I.call}Call</a>
    <a href="${ph ? "sms:+" + ph : "#"}" data-act-log="text">${I.text}Text</a>
    <a href="${ph ? "https://wa.me/" + ph : "#"}" target="_blank" rel="noopener" data-act-log="text">${I.wa}WhatsApp</a>
    <a href="${c.email ? "mailto:" + esc(c.email) : "#"}" data-act-log="email">${I.mail}Email</a></div>

  <div class="card box"><div class="box-h"><h3>Next follow-up</h3>${c.follow ? `<span class="pill ${isDue(c) ? "due" : ""}">${dueLabel(c)}</span>` : noNext(c) ? `<span class="pill due">Nothing booked</span>` : ""}${isDue(c) ? `<button class="btn small primary" data-done="${c.id}">Mark done</button>` : ""}</div>
    <div class="field"><label for="s-fnote">What for</label><input id="s-fnote" value="${esc(c.followNote)}" placeholder="Call about showings"></div>
    <div class="snooze">${[["Today", 0], ["Tomorrow", 1], ["In 3 days", 3], ["Next week", 7], ["In a month", 30]].map(([l, n]) => `<button class="btn" data-snooze="${n}">${l}</button>`).join("")}
    <input type="date" id="s-follow" value="${c.follow || ""}" aria-label="Follow-up date">
    ${c.follow ? `<button class="btn ghost" data-clearfollow>Clear</button><a class="btn ghost" href="${calLink("Follow up: " + name(c), c.follow, (c.followNote || "") + "\n" + (c.phone || "") + "\n" + (c.email || ""))}" target="_blank" rel="noopener">Add to Google Calendar</a>` : ""}</div>
    <details class="plan"><summary>${c.plan && PLANS[c.plan.name] ? `<b>${esc(c.plan.name)} plan</b> · step ${c.plan.i + 1} of ${PLANS[c.plan.name].length}` : "Use a follow-up plan"}</summary>
      ${c.plan && PLANS[c.plan.name] ? `<div class="plan-on">
        <ol>${PLANS[c.plan.name].map((st, i) => `<li class="${i < c.plan.i ? "done" : i === c.plan.i ? "now" : ""}">Day ${st[0]}: ${esc(st[1])}</li>`).join("")}</ol>
        <button class="btn ghost" data-stopplan style="padding-left:0">Stop plan</button></div>`
      : `<div class="grid2" style="align-items:end"><div class="field"><label for="s-plan">Follow-up plan</label><select id="s-plan"><option value="">Pick a plan…</option>${Object.keys(PLANS).map(k => `<option>${esc(k)}</option>`).join("")}</select></div>
        <div><button class="btn" data-startplan>Start plan</button></div></div><p class="muted" style="font-size:12px">A plan books each next follow-up for you when you tick the last one done.</p>`}</details>
  </div>

  <div class="card box"><h3>Notes and activity</h3>
    <div class="composer"><div class="kinds">${Object.entries(KINDS).map(([k, l]) => `<button class="chip" data-kind="${k}" aria-pressed="${k === logKind}">${l}</button>`).join("")}</div>
    <textarea id="s-log" rows="2" placeholder="What happened?" style="width:100%;padding:9px 12px;border:1px solid var(--line);border-radius:10px;background:var(--surface)"></textarea>
    <div><button class="btn primary" id="s-addlog">Save to log</button></div></div>
    <div class="log">${(c.log || []).length ? c.log.slice(0, logAll === c.id ? undefined : LOG_MAX).map((l, i) => `<div class="log-item"><i>${KI[l.k] || "N"}</i><div><button class="x-sm" data-rmlog="${i}" aria-label="Delete entry">×</button><small>${KINDS[l.k] || "Note"}${CALLS[l.o] ? " · " + CALLS[l.o] : ""} · ${new Date(l.t).toLocaleString("en-CA", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</small>${esc(l.x)}</div></div>`).join("") : `<p class="muted">No activity yet.</p>`}</div>
    ${(c.log || []).length > LOG_MAX && logAll !== c.id ? `<div><button class="btn" data-logall>Show all ${c.log.length}</button></div>` : ""}
  </div>

  ${forms.length ? `<div class="card box"><h3>The ad form they sent</h3>${forms.map(m => `<div class="ad-form"><dl class="facts">${adFacts(m).concat([["Sent", new Date(m.t).toLocaleString("en-CA", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })]]).map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join("")}</dl>${answers(m)}</div>`).join("")}</div>` : ""}

  <div class="card box"><h3>Where they are</h3>
    <div class="field"><label for="s-stage">Stage</label><select id="s-stage">${opt(STAGES, c.stage)}</select></div>
    ${tries(c) ? `<p class="muted" style="font-size:13px">${tries(c)} ${tries(c) === 1 ? "try" : "tries"} by phone since you last spoke.</p>` : ""}
    ${c.stage === "Contacted" ? `<div class="field"><label for="s-cold">Lead status</label><select id="s-cold"><option value="">Not sorted yet</option>${LEAD.map(l => `<option value="${esc(l.k)}"${leadOf(c) === l.k ? " selected" : ""}>${esc(l.k)}: ${esc(l.d)}</option>`).join("")}</select></div>` : ""}
    <div class="field"><label>Tags</label><div class="tags">${(c.tags || []).map((t, i) => `<span class="pill">${esc(t)}<button data-rmtag="${i}" aria-label="Remove ${esc(t)}">×</button></span>`).join("")}<input id="s-newtag" placeholder="+ add tag, then Enter" aria-label="Add tag"></div></div>
  </div>

  ${showCrit ? `<div class="card box"><h3>What they're looking for</h3>
    <div class="grid2"><div class="field"><label for="k-min">${rent ? "Min rent a month" : "Min price"}</label><input id="k-min" inputmode="numeric" value="${cr.min ? money(cr.min) : ""}" placeholder="${rent ? "$2,400" : "$700,000"}"></div>
    <div class="field"><label for="k-max">${rent ? "Max rent a month" : "Max price"}</label><input id="k-max" inputmode="numeric" value="${cr.max ? money(cr.max) : ""}" placeholder="${rent ? "$3,000" : "$850,000"}"></div>
    <div class="field"><label for="k-beds">Beds</label><input id="k-beds" value="${esc(cr.beds)}"></div>
    <div class="field"><label for="k-baths">Baths</label><input id="k-baths" value="${esc(cr.baths)}"></div></div>
    <div class="field"><label for="k-areas">Areas</label><input id="k-areas" value="${esc(cr.areas)}" placeholder="Leslieville, Riverdale"></div>
    <div class="field"><label for="k-notes">Must-haves</label><input id="k-notes" value="${esc(cr.notes)}" placeholder="Parking, close to the GO"></div>
    <div class="grid2">${rent ? "" : `<div class="field"><label for="k-pre">Pre-approved</label><select id="k-pre">${opt(["Not yet", "Yes", "In progress"], cr.pre || "Not yet")}</select></div>`}
    <div class="field"><label for="k-when">${rent ? "Move-in date" : "Timeline"}</label><input id="k-when" value="${esc(cr.when)}" placeholder="${rent ? "March 1" : "By spring"}"></div></div>
    ${!rent && cr.pre && cr.pre !== "Not yet" ? `<div class="grid2"><div class="field"><label for="k-preAmt">Pre-approved up to</label><input id="k-preAmt" inputmode="numeric" value="${cr.preAmt ? money(cr.preAmt) : ""}" placeholder="$800,000"></div>
    <div class="field"><label for="k-preExp">Pre-approval ends</label><input id="k-preExp" type="date" value="${esc(cr.preExp)}"></div></div>
    <div class="field"><label for="k-preBy">Who pre-approved them</label><input id="k-preBy" list="dl-partners" value="${esc(cr.preBy)}" placeholder="Their mortgage agent or bank"></div>
    <datalist id="dl-partners">${(db.partners || []).map(p => `<option value="${esc(p.name)}">`).join("")}</datalist>
    ${cr.preAmt && cr.max && cr.max > cr.preAmt ? `<p class="muted" style="font-size:12px;color:var(--due)">Their max price is above what they're pre-approved for.</p>` : ""}` : ""}</div>` : ""}

  <div class="card box"><h3>Details</h3>
    <div class="grid2"><div class="field"><label for="e-first">First name</label><input id="e-first" value="${esc(c.first)}"></div>
    <div class="field"><label for="e-last">Last name</label><input id="e-last" value="${esc(c.last)}"></div></div>
    <div class="grid2"><div class="field"><label for="e-phone">Phone</label><input id="e-phone" type="tel" value="${esc(c.phone)}"></div>
    <div class="field"><label for="e-email">Email</label><input id="e-email" type="email" value="${esc(c.email)}"></div></div>
    <div class="grid2"><div class="field"><label for="e-src">How you met</label><select id="e-src">${opt(SOURCES.includes(c.source) ? SOURCES : SOURCES.concat(c.source), c.source)}</select></div>
    <div class="field"><label for="e-type">Client type</label><select id="e-type">${opt(TYPES.includes(c.type) ? TYPES : TYPES.concat(c.type), c.type)}</select></div></div>
    <div class="field"><label for="e-addr">Home address</label><input id="e-addr" value="${esc(c.addr)}" placeholder="Where they live now"></div>
    <div class="grid2"><div class="field"><label for="e-bday">Birthday</label><input id="e-bday" type="date" value="${esc(c.bday)}"></div>
    <div class="field"><label for="e-anniv">Anniversary</label><input id="e-anniv" type="date" value="${esc(c.anniv)}"></div></div>
    <div class="grid2"><div class="field"><label for="e-annivl">What the anniversary is</label><input id="e-annivl" value="${esc(c.annivLabel)}" placeholder="Wedding anniversary"></div>
    <div class="field"><label>Added</label><input value="${c.created ? new Date(c.created).toLocaleDateString("en-CA", { month: "short", day: "numeric", year: "numeric" }) : ""}" disabled></div></div>
    <div class="grid2"><div class="field"><label for="e-mort">Mortgage term ends</label><input id="e-mort" type="month" value="${esc((c.mortEnd || "").slice(0, 7))}"></div>
    <div class="field"><label for="e-refby">Referred by</label><select id="e-refby">${pOpts(c.refBy, (db.partners || []).length ? "No one" : "Add partners in the Partners tab")}</select></div></div>
    ${c.mortEnd ? `<p class="muted" style="font-size:12px">You'll see a reminder 6 months before their term ends, a good time to ask if they're thinking of moving.</p>` : ""}
    ${homeAnnivs.length ? `<p class="muted" style="font-size:13px">Home anniversary: ${homeAnnivs.map(d => esc(d.addr || "home") + ", " + dLabel(d.close)).join("; ")} (from their closed deal${homeAnnivs.length > 1 ? "s" : ""})</p>` : ""}
  </div>

  <div class="card box"><h3>Agreements</h3>
    ${agrs.length ? agrs.map((a, i) => `<div class="agr${agrLive(a) ? "" : " off"}"><div class="grid2">
      <div class="field"><label for="a-type-${i}">Agreement</label><select id="a-type-${i}" data-agr="${i}" data-f="type">${opt(AGR_TYPES.includes(a.type) ? AGR_TYPES : AGR_TYPES.concat(a.type), a.type)}</select></div>
      <div class="field"><label for="a-signed-${i}">Signed</label><input id="a-signed-${i}" type="date" data-agr="${i}" data-f="signed" value="${esc(a.signed)}"></div>
      <div class="field"><label for="a-exp-${i}">Ends</label><input id="a-exp-${i}" type="date" data-agr="${i}" data-f="expires" value="${esc(a.expires)}"></div>
      <div class="field"><label class="chk"><input type="checkbox" data-agr="${i}" data-f="done"${a.done ? " checked" : ""}> Ended or cancelled</label><button class="btn ghost" data-rmagr="${i}" style="padding-left:0;color:var(--due)">Remove</button></div></div></div>`).join("")
      : `<p class="muted">No agreements on file yet.</p>`}
    ${needsAgreement(c) ? `<p class="muted" style="font-size:12px;color:var(--due)">${esc(c.first || "This client")} is in ${esc(c.stage)} with no signed agreement on file.</p>` : ""}
    <div><button class="btn" data-addagr>+ Add agreement</button></div>
    <div class="field"><label for="a-reco">RECO Information Guide given</label><input id="a-reco" type="date" value="${esc(c.recoGuide)}"></div>
    ${!c.recoGuide && c.stage !== "New lead" ? `<p class="muted" style="font-size:12px">RECO expects you to give the guide and get their acknowledgement before you provide services.</p>` : ""}
  </div>

  <div class="card box"><h3>Email consent</h3>
    <p style="font-size:14px;margin:0"><b>${cons.ok ? "You can send them marketing emails" + (cons.until ? " until " + dLabel(cons.until) : "") : cons.type === "unsub" ? "Don't send them marketing emails" : "Ask before sending marketing emails"}</b></p>
    <p class="muted" style="font-size:12px;margin:4px 0 0">${esc(cons.label)}${cons.date ? " · " + dLabel(cons.date) : ""}${cons.guess ? " (from how they came in)" : ""}. Replying to their own questions is always fine.</p>
    <div class="grid2"><div class="field"><label for="c-type">What you have</label><select id="c-type">${CONSENT.map(([k, l]) => `<option value="${k}"${(c.consent || {}).type === k ? " selected" : ""}>${esc(l)}</option>`).join("")}</select></div>
    <div class="field"><label for="c-date">When</label><input id="c-date" type="date" value="${esc((c.consent || {}).date)}"></div></div>
    <div class="field"><label for="c-how">How (for your records)</label><input id="c-how" value="${esc((c.consent || {}).how)}" placeholder="Ticked the box on the open house sign-in"></div>
  </div>

  <div class="card box"><h3>Referred them to</h3>
    <div class="tags">${sentTo.map((pid, i) => `<span class="pill">${esc(partnerName(pid) || "Removed partner")}<button data-rmsent="${i}" aria-label="Remove">×</button></span>`).join("") || `<span class="muted" style="font-size:13px">No one yet.</span>`}</div>
    ${(db.partners || []).length ? `<div class="field"><label for="e-sent">Add</label><select id="e-sent">${pOpts("", "Pick a partner…")}</select></div>` : `<p class="muted" style="font-size:12px">Add your mortgage agents, lawyers and inspectors in the Partners tab.</p>`}
  </div>

  <div class="card box"><h3>Deals</h3>
    ${deals.length ? deals.map(d => `<div class="row" data-deal="${d.id}" tabindex="0" style="padding:10px 0"><div class="av">${d.side === "Seller" ? "S" : "B"}</div><div class="who"><b>${esc(d.addr)}</b><small>${d.status}${d.price ? " · " + money(d.price) : ""}</small></div><div class="side"><span class="pill ${stCls(d.status)}">${d.status}</span></div></div>`).join("") : `<p class="muted">No deals yet.</p>`}
    <div><button class="btn long" data-newdeal>+ New deal for ${esc(c.first || "this client")}</button></div></div>
  ${del.html}`;

  const $ = s => sheet.querySelector(s);
  $(".x").onclick = () => closeSheet();
  const bind = (sel, key, fn) => { const el = $(sel); if (el) el.onchange = e => { c[key] = fn ? fn(e.target.value) : e.target.value.trim(); save(); if (["first", "last", "type", "source"].includes(key)) drawContact(); }; };
  // A new number or email works in the Call, Text, WhatsApp and Email buttons right away.
  const setLinks = () => { const n = digits(c.phone), [call, text, wa, mail] = sheet.querySelectorAll(".quick a");
    call.href = n ? "tel:+" + n : "#"; text.href = n ? "sms:+" + n : "#"; wa.href = n ? "https://wa.me/" + n : "#"; mail.href = c.email ? "mailto:" + c.email : "#"; };
  const link = v => { setTimeout(setLinks); return v.trim(); };
  bind("#e-first", "first"); bind("#e-last", "last"); bind("#e-phone", "phone", link); bind("#e-email", "email", link); bind("#e-src", "source"); bind("#e-type", "type"); bind("#e-addr", "addr"); attachAddress($("#e-addr")); bind("#e-bday", "bday"); bind("#e-anniv", "anniv"); bind("#e-annivl", "annivLabel");
  const sp = $("[data-startplan]"); if (sp) sp.onclick = () => { const v = $("#s-plan").value; if (!v) { toast("Pick a plan first"); return; } startPlan(c, v); save(); drawContact(); toast(v + " plan started"); };
  const xp = $("[data-stopplan]"); if (xp) xp.onclick = () => { addLog(c, "note", "Stopped follow-up plan: " + c.plan.name); c.plan = null; save(); drawContact(); };
  $("#s-stage").onchange = e => { setStage(c, e.target.value); save(); drawContact(); toast("Moved to " + c.stage); };
  if ($("#s-cold")) $("#s-cold").onchange = e => { setStage(c, e.target.value ? "cold:" + e.target.value : "Contacted"); save(); drawContact(); toast(leadOf(c) ? "Marked " + leadOf(c) + (c.follow ? ", follow-up " + dueLabel(c).toLowerCase() : "") : "Status cleared"); };
  $("#s-newtag").onkeydown = e => { if (e.key === "Enter" && e.target.value.trim()) { e.preventDefault(); (c.tags = c.tags || []).push(e.target.value.trim()); save(); drawContact(); $("#s-newtag").focus(); } };
  sheet.querySelectorAll("[data-rmtag]").forEach(b => b.onclick = () => { c.tags.splice(+b.dataset.rmtag, 1); save(); drawContact(); });
  $("#s-follow").onchange = e => { c.follow = e.target.value || null; save(); drawContact(); };
  $("#s-fnote").onchange = e => { c.followNote = e.target.value; save(); };
  sheet.querySelectorAll("[data-snooze]").forEach(b => b.onclick = () => { c.follow = rel(+b.dataset.snooze); save(); drawContact(); toast("Follow-up set for " + whenIs(c)); });
  const cf = $("[data-clearfollow]"); if (cf) cf.onclick = () => { c.follow = null; c.followNote = ""; save(); drawContact(); };
  if (showCrit) ["min", "max", "beds", "baths", "areas", "notes", "pre", "when", "preAmt", "preExp", "preBy"].forEach(k => { const el = $("#k-" + k); if (el) el.onchange = e => { const m = ["min", "max", "preAmt"].includes(k); cr[k] = m ? num(e.target.value) : e.target.value; if (m) e.target.value = cr[k] ? money(cr[k]) : ""; save(); if (["pre", "preAmt", "max"].includes(k)) drawContact(); }; });
  $("#e-mort").onchange = e => { c.mortEnd = e.target.value || ""; save(); drawContact(); };
  $("#e-refby").onchange = e => { c.refBy = e.target.value || null; save(); };
  const es = $("#e-sent"); if (es) es.onchange = e => { if (!e.target.value) return; (c.sentTo = c.sentTo || []).push(e.target.value); addLog(c, "note", "Referred them to " + partnerName(e.target.value)); save(); drawContact(); };
  sheet.querySelectorAll("[data-rmsent]").forEach(b => b.onclick = () => { c.sentTo.splice(+b.dataset.rmsent, 1); save(); drawContact(); });
  $("[data-addagr]").onclick = () => { const t = ["Seller", "Both"].includes(c.type) ? "Listing agreement" : c.type === "Tenant" ? "Tenant representation" : c.type === "Landlord" ? "Landlord listing" : "Buyer representation";
    agrs.push({ type: t, signed: iso(today()), expires: "" }); save(); drawContact(); };
  sheet.querySelectorAll("[data-agr]").forEach(el => el.onchange = e => { const a = agrs[+el.dataset.agr], f = el.dataset.f; a[f] = f === "done" ? e.target.checked : e.target.value; save(); drawContact(); });
  sheet.querySelectorAll("[data-rmagr]").forEach(b => b.onclick = () => { agrs.splice(+b.dataset.rmagr, 1); save(); drawContact(); });
  $("#a-reco").onchange = e => { c.recoGuide = e.target.value; if (e.target.value) addLog(c, "note", "Gave the RECO Information Guide"); save(); drawContact(); };
  const setCons = (k, v) => { c.consent = { ...(c.consent || {}), [k]: v }; if (k === "type" && v && !c.consent.date) c.consent.date = iso(today()); save(); drawContact(); };
  $("#c-type").onchange = e => setCons("type", e.target.value); $("#c-date").onchange = e => setCons("date", e.target.value); $("#c-how").onchange = e => { c.consent = { ...(c.consent || {}), how: e.target.value }; save(); };
  sheet.querySelectorAll("[data-kind]").forEach(b => b.onclick = () => { logKind = b.dataset.kind; sheet.querySelectorAll("[data-kind]").forEach(x => x.setAttribute("aria-pressed", x.dataset.kind === logKind)); });
  $("#s-addlog").onclick = () => { const v = $("#s-log").value.trim(); if (!v) return; addLog(c, logKind, v); if (c.stage === "New lead" && logKind !== "note") c.stage = "Contacted"; save(); drawContact(); toast("Saved"); };
  const la = $("[data-logall]"); if (la) la.onclick = () => { logAll = c.id; drawContact(); };
  sheet.querySelectorAll("[data-rmlog]").forEach(b => b.onclick = () => { c.log.splice(+b.dataset.rmlog, 1); save(); drawContact(); });
  sheet.querySelectorAll("[data-act-log]").forEach(a => a.addEventListener("click", e => { if (a.getAttribute("href") === "#") { e.preventDefault(); toast("Add a " + (a.dataset.actLog === "email" ? "email address" : "phone number") + " first"); return; }
    if (a.dataset.actLog === "call") { askCall(c.id); return; }
    addLog(c, a.dataset.actLog, a.textContent.trim() + " from the client book"); if (c.stage === "New lead") c.stage = "Contacted"; save(); setTimeout(drawContact, 300); }));
  $("[data-newdeal]").onclick = () => newDeal(c.id);
  del.wire();
}

function newContact() {
  openId = "__new";
  sheet.innerHTML = `<div class="sheet-h"><h2>New contact</h2><button class="x" aria-label="Close">×</button></div>
  <form class="card box" id="newF">
    <div class="grid2"><div class="field"><label for="n-first">First name</label><input id="n-first" required></div>
    <div class="field"><label for="n-last">Last name</label><input id="n-last"></div></div>
    <div class="field"><label for="n-phone">Phone</label><input id="n-phone" type="tel"></div>
    <div class="field"><label for="n-email">Email</label><input id="n-email" type="email"></div>
    <div class="grid2"><div class="field"><label for="n-type">Client type</label><select id="n-type">${opt(TYPES, "Buyer")}</select></div>
    <div class="field"><label for="n-src">How you met</label><select id="n-src">${opt(SOURCES, "Referral")}</select></div></div>
    <div class="field"><label for="n-stage">Stage</label><select id="n-stage">${opt(STAGES, "New lead")}</select></div>
    <p class="note" id="n-dup" hidden></p>
    <div><button class="btn primary" type="submit">Add to client book</button></div></form>`;
  openPanel();
  sheet.querySelector(".x").onclick = () => closeSheet();
  setTimeout(() => { const n = sheet.querySelector("#n-first"); if (n) n.focus(); }, 80);
  let dupOk = null;
  sheet.querySelector("#newF").onsubmit = e => { e.preventDefault(); const v = id => sheet.querySelector(id).value.trim();
    const dup = findContact(v("#n-email"), v("#n-phone")), box = sheet.querySelector("#n-dup");
    if (dup && dupOk !== dup.id) { dupOk = dup.id; box.hidden = false;
      box.innerHTML = `${esc(name(dup))} already has this phone or email. <button type="button" class="linkbtn" data-open="${dup.id}">Open their card</button>, or tap Add again to keep both.`; return; }
    const c = { id: uid(), first: v("#n-first"), last: v("#n-last"), phone: v("#n-phone"), email: v("#n-email"), type: v("#n-type"), source: v("#n-src"), stage: v("#n-stage"), tags: [], follow: rel(1), followNote: "First follow-up", crit: {}, log: [], created: nowISO() };
    db.contacts.push(c); save(); toast(c.first + " added"); openContact(c.id); };
}

/* ---------- deal desk ---------- */
let dfilt = "Active";
const dLabel = d => d ? new Date(d + "T00:00").toLocaleDateString("en-CA", { month: "short", day: "numeric", year: new Date(d + "T00:00").getFullYear() !== new Date().getFullYear() ? "numeric" : undefined }) : "—";
const inDays = n => n === null ? "" : n === 0 ? "Today" : n === 1 ? "Tomorrow" : n > 0 ? "In " + n + " days" : n === -1 ? "Yesterday" : (-n) + " days ago";
const stCls = s => "st-" + String(s).split(" ")[0];
const keyDate = d => d.status === "Offer in" ? ["Irrevocable", d.offer] : d.status === "Conditional" ? ["Conditions due", d.cond] : d.status === "Closed" ? ["Closed", d.close] : d.status === "Listing" ? ["Goes live", d.live] : ["Closing", d.close];
const nextStep = d => { const nd = (d.docs || []).find(x => !x.done); return nd ? nd.d : "All paperwork done"; };
function renderDeals() {
  const el = $id("v-deals");
  const groups = { Active: d => d.status !== "Closed", "Offers in": d => d.status === "Offer in" || d.status === "Conditional", Listings: d => d.side === "Seller" && d.status !== "Closed", Buyers: d => d.side === "Buyer" && d.status !== "Closed", "Past deals": d => d.status === "Closed" };
  const ds = db.deals.filter(groups[dfilt]).sort((a, b) => (keyDate(a)[1] || "9").localeCompare(keyDate(b)[1] || "9"));
  const yr = String(new Date().getFullYear());
  const vol = db.deals.filter(d => d.status === "Closed" && (d.close || "").startsWith(yr)).reduce((s, d) => s + (d.price || 0), 0);
  el.innerHTML = `<div class="sec-h"><h2>Deal desk</h2><span class="meta">Every property you're working on, its paperwork and what's next</span></div>
  <div class="stats wide">
    <div class="card stat hot"><b>${db.deals.filter(d => d.status === "Offer in").length}</b><span>Offers in</span></div>
    <div class="card stat"><b>${db.deals.filter(d => d.status === "Conditional").length}</b><span>Conditional</span></div>
    <div class="card stat"><b>${db.deals.filter(d => d.status === "Firm").length}</b><span>Firm, waiting to close</span></div>
    <div class="card stat"><b>${vol ? "$" + (vol / 1e6).toFixed(2) + "M" : "$0"}</b><span>Closed in ${yr}</span></div>
  </div>
  ${commissionCard(yr)}
  <div class="filters">${Object.keys(groups).map(f => `<button class="chip" data-df="${f}" aria-pressed="${f === dfilt}">${f}</button>`).join("")}
    <button class="btn primary" data-act="new-deal" style="margin-left:auto">+ New deal</button></div>
  <div class="deals">${ds.length ? ds.map(d => { const c = byId(d.client); const docs = d.docs || []; const done = docs.filter(x => x.done).length; const k = keyDate(d); const n = daysTo(k[1]);
    return `<button class="dcard" data-deal="${d.id}">
      <div class="top-l"><span class="pill ${stCls(d.status)}">${d.status}</span><span class="pill ${d.side === "Seller" ? "seller" : "buyer"}">${d.side === "Seller" ? "Selling" : "Buying"}</span></div>
      <div><div class="addr">${esc(d.addr || "Untitled property")}</div><div class="sub">${esc([d.area, c ? name(c) : ""].filter(Boolean).join(" · "))}</div></div>
      <div class="price">${d.price ? money(d.price) : d.list ? "List " + money(d.list) : "No price yet"}${commission(d) ? `<span class="comm">${d.status === "Closed" ? "Earned" : "Commission"} ${money(commission(d))}</span>` : ""}</div>
      <div><div class="bar-l"><span>Paperwork${docs.some(x => x.req) ? ` <em class="miss">${paperMissing(d).length ? paperMissing(d).length + " brokerage item" + (paperMissing(d).length > 1 ? "s" : "") + " missing" : "brokerage list complete"}</em>` : ""}</span><span>${done} of ${docs.length}</span></div><div class="bar"><i style="width:${docs.length ? done / docs.length * 100 : 0}%"></i></div></div>
      <div class="next">${k[1] ? `<span class="pill ${n !== null && n >= 0 && n <= 3 && d.status !== "Closed" ? "due" : ""}">${k[0]}: ${inDays(n)}</span>` : ""}<span class="muted">Next: ${esc(nextStep(d))}</span></div>
    </button>`; }).join("") : `<p class="empty">${db.deals.length ? "No deals in this list." : "No deals yet. Add the first property you're working on with + New deal."}</p>`}</div>
  ${inboxCard()}`;
  el.querySelectorAll("[data-df]").forEach(b => b.onclick = () => { dfilt = b.dataset.df; renderDeals(); });
  const gi = el.querySelector("#goalIn"); if (gi) gi.onchange = () => { db.goal = num(gi.value); save(); renderDeals(); };
  const setComm = (k, v) => { db.settings = db.settings || {}; db.settings.comm = { ...commSet(), [k]: v }; save(); renderDeals(); toast("Saved. Take-home updated on every deal."); };
  el.querySelector("#cSplit").onchange = e => setComm("split", parseFloat(String(e.target.value).replace(/[^\d.]/g, "")) || 0);
  el.querySelector("#cFee").onchange = e => setComm("fee", num(e.target.value));
}
function commissionCard(yr) {
  const sum = (f, fn) => db.deals.filter(f).reduce((t, d) => t + fn(d), 0);
  const closedYr = d => d.status === "Closed" && (d.close || "").startsWith(yr), firmF = d => ["Firm", "Conditional"].includes(d.status), openF = d => d.status !== "Closed";
  const earned = sum(closedYr, takeHome), firm = sum(firmF, takeHome), open = sum(openF, takeHome), gross = sum(closedYr, commission);
  const cs = commSet();
  const goal = db.goal || 0, pct = goal ? Math.min(100, Math.round(earned / goal * 100)) : 0;
  const missing = db.deals.filter(d => d.status !== "Closed" && !commission(d)).length;
  return `<div class="card box comm-card"><div class="inbox-h"><h3>Commission you keep</h3><span class="meta">${missing ? missing + " open deal" + (missing > 1 ? "s" : "") + " without a commission yet" : "After your brokerage's share and fees"}</span></div>
    <div class="comm-grid"><div><small>Take-home in ${yr}</small><b>${money(earned) || "$0"}</b>${gross && gross !== earned ? `<small>${money(gross)} before splits and fees</small>` : ""}</div><div><small>Coming in (firm and conditional)</small><b>${money(firm) || "$0"}</b></div>
    <div><small>All open deals</small><b>${money(open) || "$0"}</b></div><div><small>Goal for ${yr}</small><b><input id="goalIn" inputmode="numeric" value="${goal ? money(goal) : ""}" placeholder="Set a goal" aria-label="Commission goal"></b></div></div>
    <div class="grid2 comm-set"><div class="field"><label for="cSplit">Brokerage keeps (%)</label><input id="cSplit" inputmode="decimal" value="${cs.split || ""}" placeholder="0"></div>
    <div class="field"><label for="cFee">Brokerage fee per deal</label><input id="cFee" inputmode="numeric" value="${cs.fee ? money(cs.fee) : ""}" placeholder="$0"></div></div>
    ${goal ? `<div class="bar-l"><span>${pct}% of your goal</span><span>${money(Math.max(0, goal - earned))} to go</span></div><div class="bar"><i style="width:${pct}%"></i></div>` : ""}</div>`;
}

function openDeal(id) { openId = "deal:" + id; drawDeal(id); openPanel(); }
function drawDeal(id) {
  const d = db.deals.find(x => x.id === id); if (!d) return closeSheet();
  d.docs = d.docs || []; d.ups = d.ups || [];
  const done = d.docs.filter(x => x.done).length, pct = d.docs.length ? Math.round(done / d.docs.length * 100) : 0;
  const reqDocs = d.docs.filter(x => x.req), stepDocs = d.docs.filter(x => !x.req);
  const chaseable = reqDocs.filter(x => !x.done && x.ask && (x.ask === "client" ? byId(d.client) && byId(d.client).email : /@/.test(d.otherAgent || "")));
  const chasing = d.chaseNow && !(d.chaseDone > d.chaseNow), allChased = chaseable.length && chaseable.every(x => x.chased);
  const docRow = x => { const i = d.docs.indexOf(x), f = x.got && (d.files || []).find(y => y.id === x.got.file);
    const note = x.done && x.got ? (x.got.from ? "From " + esc(x.got.from) + "'s email: " : "Uploaded: ") + (f ? `<a href="#" data-viewfile="${d.id}/${f.id}">${esc(x.got.name)}</a>` : esc(x.got.name))
      : x.done && x.by ? esc(x.by) : !x.done && x.chased ? "Chase-up drafted to " + esc(x.chased.who) + " " + dLabel(x.chased.t.slice(0, 10)) : "";
    const form = x.f ? `<em class="form">${x.f === "Office" ? "Office form" : x.f === "Webforms" || x.f === "Builder" ? esc(x.f) : "Form " + esc(x.f)}</em>` : "";
    return `<label class="doc ${x.done ? "done" : ""}"><input type="checkbox" data-doc="${i}" ${x.done ? "checked" : ""}><span><i class="nm">${esc(x.d)}</i>${form}${note ? `<small>${note}</small>` : ""}</span>${x.req ? (x.done ? "" : `<button type="button" class="x-sm na" data-nadoc="${i}" aria-label="${esc(x.d)} is not needed on this deal">Not needed</button>`) : `<button type="button" class="x-sm" data-rmdoc="${i}" aria-label="Remove ${esc(x.d)}">×</button>`}</label>`; };
  const dt = (l, v) => { const n = daysTo(v); return `<div class="${n !== null && n >= 0 && n <= 3 && d.status !== "Closed" ? "soon" : ""}"><small>${l}</small><b>${dLabel(v)}</b><em>${inDays(n)}</em></div>`; };
  const clients = db.contacts.slice().sort((a, b) => name(a).localeCompare(name(b)));
  const del = confirmRow("Remove this deal", () => { (d.files || []).forEach(f => server("files/" + d.id + "/" + f.id, { method: "DELETE" }));
    db.deals = db.deals.filter(x => x.id !== d.id); save(); closeSheet(); toast("Deal removed"); });
  const k = keyDate(d);
  sheet.innerHTML = `<div class="sheet-h"><div style="min-width:0"><div class="tags"><span class="pill ${stCls(d.status)}">${d.status}</span><span class="pill ${d.side === "Seller" ? "seller" : "buyer"}">${d.side === "Seller" ? "Selling" : "Buying"}</span></div>
    <h2 style="margin-top:6px">${esc(d.addr || "Untitled property")}</h2><div class="muted">${esc(d.area || "")}</div></div><button class="x" aria-label="Close">×</button></div>
  <div class="dates">${dt("Offer date", d.offer)}${dt("Conditions due", d.cond)}${dt("Closing", d.close)}</div>
  <div class="card box"><h3>Property and client</h3>
    <div class="field"><label for="d-addr">Address</label><input id="d-addr" value="${esc(d.addr)}"></div>
    <div class="grid2"><div class="field"><label for="d-area">Neighbourhood</label><input id="d-area" value="${esc(d.area)}"></div>
    <div class="field"><label for="d-mls">MLS number</label><input id="d-mls" value="${esc(d.mls)}"></div></div>
    <div class="grid2"><div class="field"><label for="d-client">Client</label><select id="d-client"><option value="">No client</option>${clients.map(c => `<option value="${c.id}"${c.id === d.client ? " selected" : ""}>${esc(name(c))}</option>`).join("")}</select></div>
    <div class="field"><label for="d-side">You're</label><select id="d-side"><option value="Buyer"${d.side === "Buyer" ? " selected" : ""}>Buying for them</option><option value="Seller"${d.side === "Seller" ? " selected" : ""}>Selling for them</option></select></div></div>
    ${d.client && byId(d.client) ? `<div><button class="btn ghost long" style="padding-left:0" data-open="${d.client}">Open ${esc(name(byId(d.client)))} →</button></div>` : ""}
  </div>
  <div class="card box"><h3>Status, price and dates</h3>
    <div class="grid2"><div class="field"><label for="d-st">Status</label><select id="d-st">${opt(DSTAT, d.status)}</select></div>
    <div class="field"><label for="d-list">List price</label><input id="d-list" inputmode="numeric" value="${d.list ? money(d.list) : ""}"></div>
    <div class="field"><label for="d-pr">${d.status === "Closed" ? "Sold for" : "Offer price"}</label><input id="d-pr" inputmode="numeric" value="${d.price ? money(d.price) : ""}"></div>
    <div class="field"><label for="d-dep">Deposit</label><input id="d-dep" inputmode="numeric" value="${d.dep ? money(d.dep) : ""}"></div>
    <div class="field"><label for="d-offer">Offer date</label><input type="date" id="d-offer" value="${d.offer || ""}"></div>
    <div class="field"><label for="d-cond">Conditions due</label><input type="date" id="d-cond" value="${d.cond || ""}"></div>
    <div class="field"><label for="d-close">Closing</label><input type="date" id="d-close" value="${d.close || ""}"></div>
    <div class="field"><label for="d-live">${d.side === "Seller" ? "Listing goes live" : "Possession"}</label><input type="date" id="d-live" value="${d.live || ""}"></div></div>
    <div class="grid2"><div class="field"><label for="d-cpct">Your commission (%)</label><input id="d-cpct" inputmode="decimal" value="${d.commPct || ""}" placeholder="2.5"></div>
    <div class="field"><label for="d-camt">Or a fixed amount</label><input id="d-camt" inputmode="numeric" value="${d.commAmt ? money(d.commAmt) : ""}" placeholder="$0"></div></div>
    <div class="grid2"><div class="field"><label for="d-reffee">Referral fee you pay</label><input id="d-reffee" inputmode="numeric" value="${d.refFee ? money(d.refFee) : ""}" placeholder="$0"></div>
    <div class="field"><label for="d-costs">Other costs on this deal</label><input id="d-costs" inputmode="numeric" value="${d.costs ? money(d.costs) : ""}" placeholder="Staging, photos, sign"></div>
    <div class="field"><label for="d-split">Brokerage keeps (%) on this deal</label><input id="d-split" inputmode="decimal" value="${d.splitPct ?? ""}" placeholder="${esc(String(commSet().split || 0))} (your usual)"></div>
    <div class="field"><label for="d-fee">Brokerage fee on this deal</label><input id="d-fee" inputmode="numeric" value="${d.feeOverride !== undefined && d.feeOverride !== "" ? money(d.feeOverride) || "$0" : ""}" placeholder="${money(commSet().fee) || "$0"} (your usual)"></div></div>
    ${commission(d) ? `<p class="muted" style="font-size:13px">${d.status === "Closed" ? "Earned" : "Expected"}: <b style="color:var(--ink)">${money(commission(d))}</b>${d.commPct && !d.commAmt ? " (" + d.commPct + "% of " + money(dealValue(d)) + ")" : ""}. You keep <b style="color:var(--ink)">${money(takeHome(d)) || "$0"}</b>.</p>` : ""}
    <div class="grid2"><div class="field"><label for="d-otherag">Other agent</label><input id="d-otherag" value="${esc(d.otherAgent)}" placeholder="Name, brokerage, phone"></div>
    <div class="field"><label for="d-lawyer">Client's lawyer</label><input id="d-lawyer" value="${esc(d.lawyer)}" placeholder="Name, phone, email"></div></div>
    ${+d.rep === 2 ? `<div class="field"><label for="d-lawyer2">Other side's lawyer</label><input id="d-lawyer2" value="${esc(d.lawyer2)}" placeholder="Name, phone, email"></div>` : ""}
    ${(d.docs || []).some(x => x.req && !x.done && x.ask === "agent") && !/@/.test(d.otherAgent || "") ? `<p class="note">Add the other agent's email above and I'll write the chase-up emails for missing paperwork for you.</p>` : ""}
    ${k[1] && d.status !== "Closed" ? `<div><a class="btn ghost" style="padding-left:0" target="_blank" rel="noopener" href="${calLink(k[0] + ": " + (d.addr || ""), k[1], (d.area || ""))}">Add ${k[0].toLowerCase()} to Google Calendar</a></div>` : ""}
  </div>
  <div class="card box"><h3>Paperwork</h3><div class="bar-l"><span>${done} of ${d.docs.length} done</span><span>${pct}%</span></div><div class="bar"><i style="width:${pct}%"></i></div>
    <div class="grid2"><div class="field"><label for="d-kind">Deal type</label><select id="d-kind">${d.kind ? "" : '<option value="" selected>Choose the deal type</option>'}${Object.entries(PAPER).map(([k, t]) => `<option value="${k}"${k === d.kind ? " selected" : ""}>${t.label}</option>`).join("")}</select></div>
    <div class="field"><label for="d-rep">You represent</label><select id="d-rep" ${d.kind ? "" : "disabled"}>${(PAPER[d.kind] || PAPER["res-sale"]).reps.map((r, i) => `<option value="${i}"${i === +d.rep ? " selected" : ""}>${esc(r)}</option>`).join("")}</select></div></div>
    ${reqDocs.length ? `<div class="doc-h"><b>For your brokerage</b><span>${reqDocs.filter(x => x.done).length} of ${reqDocs.length}</span></div>
    <div class="docs">${reqDocs.map(docRow).join("")}</div>
    ${chaseable.length ? `<div class="chase"><button class="btn small" id="d-chase">${chasing ? "Drafts on the way" : allChased ? "Write them again" : "Write chase-up emails"}</button><span class="muted">${chasing ? "They'll be in your Gmail Drafts within 5 minutes."
      : allChased ? "Chase-up emails for these are waiting in your Gmail Drafts. Nothing was sent."
      : "For " + chaseable.length + " missing item" + (chaseable.length > 1 ? "s" : "") + ". They go to your Gmail Drafts for you to check. Nothing is sent. Conditional and firm deals get them each morning anyway."}</span></div>` : ""}
    <div class="doc-h"><b>Deal steps</b><span>${stepDocs.filter(x => x.done).length} of ${stepDocs.length}</span></div>` : ""}
    <div class="docs">${stepDocs.map(docRow).join("")}</div>
    <div class="inline-add"><input id="d-newdoc" placeholder="Add a document or step" aria-label="Add a document or step"><button class="btn" id="d-adddoc">Add</button></div></div>
  <div class="card box"><h3>Documents</h3>
    <div class="files">${(d.files || []).map((f, i) => `<div class="file"><span class="fi">${esc((f.name.split(".").pop() || "").slice(0, 4).toUpperCase())}</span>
      <a href="#" data-viewfile="${d.id}/${f.id}">${esc(f.name)}</a><small>${fsize(f.size)}</small><button type="button" class="x-sm" data-rmfile="${i}" aria-label="Remove ${esc(f.name)}">×</button></div>`).join("") || `<p class="muted" style="font-size:14px">No documents yet. Attach the signed agreement, the APS, amendments, the deposit receipt and so on.</p>`}</div>
    <div><label class="btn" for="d-file">Attach a document</label><input id="d-file" type="file" multiple hidden accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.heic,.xls,.xlsx,.txt"><span class="muted" style="font-size:12px;margin-left:8px">PDF, Word or photos, up to 5 MB each</span></div></div>
  <div class="card box"><h3>Updates and notes</h3>
    <div class="inline-add"><input id="d-newup" placeholder="What's new on this deal?" aria-label="Add an update"><button class="btn" id="d-addup">Add</button></div>
    <div class="log">${d.ups.length ? d.ups.map((u, i) => `<div class="log-item"><i>${u.src === "email" ? "@" : "N"}</i><div><button class="x-sm" data-rmup="${i}" aria-label="Delete update">×</button><small>${u.src === "email" ? "From your email" : "Note"} · ${new Date(u.t).toLocaleString("en-CA", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</small>${esc(u.x)}</div></div>`).join("") : `<p class="muted">No updates yet.</p>`}</div></div>
  ${del.html}`;
  const $ = s => sheet.querySelector(s);
  $(".x").onclick = () => closeSheet();
  const redraw = new Set(["addr", "area", "status", "side", "client", "offer", "cond", "close", "live", "mls", "lawyer", "lawyer2", "otherAgent"]);
  const bind = (sel, key, fn) => { $(sel).onchange = e => { const old = d[key]; d[key] = fn ? fn(e.target.value) : e.target.value.trim();
    if (key === "status" && old !== d[key]) d.ups.unshift({ t: nowISO(), src: "note", x: "Status changed from " + old + " to " + d[key] });
    if (key === "side" && PAPER[d.kind]) { d.rep = defaultRep(d); syncPaperwork(d); }
    if (["mls", "lawyer", "lawyer2"].includes(key)) autoTick(d);
    save(); if (redraw.has(key)) drawDeal(id); else if (fn === num) e.target.value = d[key] ? money(d[key]) : ""; }; };
  bind("#d-addr", "addr"); bind("#d-area", "area");
  attachAddress($("#d-addr"), p => { if (!d.area && areaOf(p)) d.area = areaOf(p); }); bind("#d-mls", "mls"); bind("#d-client", "client", v => v || null); bind("#d-side", "side");
  bind("#d-st", "status"); bind("#d-list", "list", num); bind("#d-pr", "price", num); bind("#d-dep", "dep", num);
  bind("#d-offer", "offer", v => v || null); bind("#d-cond", "cond", v => v || null); bind("#d-close", "close", v => v || null); bind("#d-live", "live", v => v || null);
  bind("#d-otherag", "otherAgent"); bind("#d-lawyer", "lawyer"); if ($("#d-lawyer2")) bind("#d-lawyer2", "lawyer2");
  $("#d-kind").onchange = e => { if (!e.target.value) return; const was = d.kind; d.kind = e.target.value; if (was !== d.kind) d.rep = defaultRep(d); syncPaperwork(d);
    d.ups.unshift({ t: nowISO(), src: "note", x: "Deal type set to " + PAPER[d.kind].label.toLowerCase() }); save(); drawDeal(id); };
  $("#d-rep").onchange = e => { d.rep = +e.target.value; syncPaperwork(d); save(); drawDeal(id); };
  if ($("#d-chase")) $("#d-chase").onclick = () => { d.chaseNow = nowISO(); save(); drawDeal(id); toast("Chase-up emails will be in your Gmail Drafts within 5 minutes"); };
  $("#d-cpct").onchange = e => { d.commPct = parseFloat(String(e.target.value).replace(/[^\d.]/g, "")) || 0; save(); drawDeal(id); };
  $("#d-camt").onchange = e => { d.commAmt = num(e.target.value); save(); drawDeal(id); };
  $("#d-reffee").onchange = e => { d.refFee = num(e.target.value); save(); drawDeal(id); };
  $("#d-costs").onchange = e => { d.costs = num(e.target.value); save(); drawDeal(id); };
  $("#d-split").onchange = e => { const v = String(e.target.value).replace(/[^\d.]/g, ""); if (v === "") delete d.splitPct; else d.splitPct = parseFloat(v); save(); drawDeal(id); };
  $("#d-fee").onchange = e => { if (!String(e.target.value).trim()) delete d.feeOverride; else d.feeOverride = num(e.target.value); save(); drawDeal(id); };
  $("#d-file").onchange = async e => { for (const f of e.target.files) await uploadFile(d, f); drawDeal(id); };
  sheet.querySelectorAll("[data-rmfile]").forEach(b => b.onclick = async () => { const f = d.files[+b.dataset.rmfile];
    if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "Remove?"; return; }
    await server("files/" + d.id + "/" + f.id, { method: "DELETE" }); d.files.splice(+b.dataset.rmfile, 1);
    d.ups.unshift({ t: nowISO(), src: "note", x: "Removed document " + f.name }); save(); drawDeal(id); });
  sheet.querySelectorAll("[data-doc]").forEach(b => b.onchange = () => { const x = d.docs[+b.dataset.doc]; x.done = b.checked; if (!b.checked) { delete x.by; delete x.got; } save(); drawDeal(id); });
  sheet.querySelectorAll("[data-nadoc]").forEach(b => b.onclick = e => { e.preventDefault(); const x = d.docs[+b.dataset.nadoc]; x.done = true; x.by = "Marked not needed on this deal"; save(); drawDeal(id); });
  sheet.querySelectorAll("[data-rmdoc]").forEach(b => b.onclick = e => { e.preventDefault(); d.docs.splice(+b.dataset.rmdoc, 1); save(); drawDeal(id); });
  const addDoc = () => { const v = $("#d-newdoc").value.trim(); if (!v) return; d.docs.push({ d: v, done: false }); save(); drawDeal(id); $("#d-newdoc").focus(); };
  $("#d-adddoc").onclick = addDoc; $("#d-newdoc").onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); addDoc(); } };
  const addUp = () => { const v = $("#d-newup").value.trim(); if (!v) return; d.ups.unshift({ t: nowISO(), src: "note", x: v }); save(); drawDeal(id); };
  $("#d-addup").onclick = addUp; $("#d-newup").onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); addUp(); } };
  sheet.querySelectorAll("[data-rmup]").forEach(b => b.onclick = () => { d.ups.splice(+b.dataset.rmup, 1); save(); drawDeal(id); });
  del.wire();
}
const fsize = n => n > 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB";
// Opens a document in its own tab, with a link that stops working after 2 minutes.
async function viewFile(key) {
  const w = window.open("", "_blank"); if (w) w.opener = null; // opened before asking, or the browser blocks it as a pop-up
  const r = await api("files/" + key + "/link", { method: "POST" }).catch(() => ({}));
  if (r.status !== 200) { if (w) w.close(); if (r.status === 401) lock(); else toast("Couldn't open that document. Try again."); return; }
  if (w) w.location.replace(new URL(r.body.url, location.href)); else toast("Your browser blocked the document. Allow pop-ups for this site, then try again.");
}
async function uploadFile(d, f) {
  if (f.size > 5 * 1048576) { toast(f.name + " is over 5 MB"); return; }
  const fid = uid(); toast("Uploading " + f.name + "…");
  try {
    const r = await server("files/" + d.id + "/" + fid, { method: "PUT", body: f,
      headers: { "content-type": f.type || "application/octet-stream", "x-file-name": encodeURIComponent(f.name) } });
    if (r.status === 401) { lock(); return; }
    if (!r.ok) throw new Error(r.status);
    const ticked = fileArrived(d, { id: fid, name: f.name, size: f.size, type: f.type, t: nowISO() });
    save(); toast(ticked ? f.name + " attached and " + ticked.d + " ticked" : f.name + " attached");
  } catch (e) { toast("Couldn't upload " + f.name + ". Try again."); }
}

function newDeal(clientId) {
  openId = "__newdeal";
  const clients = db.contacts.slice().sort((a, b) => name(a).localeCompare(name(b)));
  const pre = clientId ? byId(clientId) : null;
  sheet.innerHTML = `<div class="sheet-h"><h2>New deal</h2><button class="x" aria-label="Close">×</button></div>
  <form class="card box" id="ndF"><div class="field"><label for="nd-addr">Property address</label><input id="nd-addr" required placeholder="45 Example St"></div>
  <div class="field"><label for="nd-area">Neighbourhood</label><input id="nd-area"></div>
  <div class="grid2"><div class="field"><label for="nd-client">Client</label><select id="nd-client"><option value="">No client yet</option>${clients.map(c => `<option value="${c.id}"${c.id === clientId ? " selected" : ""}>${esc(name(c))}</option>`).join("")}</select></div>
  <div class="field"><label for="nd-side">You're</label><select id="nd-side"><option value="Buyer"${pre && pre.type === "Seller" ? "" : " selected"}>Buying for them</option><option value="Seller"${pre && pre.type === "Seller" ? " selected" : ""}>Selling for them</option></select></div>
  <div class="field"><label for="nd-kind">Deal type</label><select id="nd-kind">${Object.entries(PAPER).map(([k, t]) => `<option value="${k}">${t.label}</option>`).join("")}</select></div>
  <div class="field"><label for="nd-st">Status</label><select id="nd-st">${opt(DSTAT, "Offer in")}</select></div>
  <div class="field"><label for="nd-list">List price</label><input id="nd-list" inputmode="numeric"></div></div>
  <p class="muted" style="font-size:13px">Your brokerage's required paperwork for this kind of deal is added for you, plus the usual deal steps. You can change who you represent on the deal, and add or remove steps any time.</p>
  <div><button class="btn primary" type="submit">Add deal</button></div></form>`;
  openPanel();
  sheet.querySelector(".x").onclick = () => closeSheet();
  attachAddress(sheet.querySelector("#nd-addr"), p => { const a = sheet.querySelector("#nd-area"); if (a && !a.value.trim()) a.value = areaOf(p); });
  sheet.querySelector("#ndF").onsubmit = e => { e.preventDefault(); const v = s => sheet.querySelector(s).value.trim(); const side = v("#nd-side");
    const d = { id: uid(), client: v("#nd-client") || null, side, addr: v("#nd-addr"), area: v("#nd-area"), status: v("#nd-st"), price: 0, list: num(v("#nd-list")), offer: v("#nd-st") === "Offer in" ? rel(0) : null, cond: null, close: null,
      kind: v("#nd-kind"), docs: (/lease/.test(v("#nd-kind")) ? LEASE_STEPS : side === "Buyer" ? BUY_STEPS : SELL_STEPS).map(x => ({ d: x, done: false })), ups: [], created: nowISO() };
    d.rep = defaultRep(d); syncPaperwork(d);
    db.deals.unshift(d); save(); toast("Deal added"); openDeal(d.id); };
}

/* ---------- meta leads ---------- */
let metaNow = { on: false, warn: "", stale: false }; // the Meta lead form connection, as the server last described it
const metaNote = () => metaNow.on && metaNow.warn ? `<p class="note bad"><b>New Facebook and Instagram leads aren't coming in.</b> ${esc(metaNow.warn)} <button class="linkbtn" data-act="connections">Open Connections</button></p>` : "";
// If the 5-minute check hasn't run lately, ask Meta for new leads now that the book is open.
async function checkMeta() {
  if (!metaNow.on || !metaNow.stale) return;
  metaNow.stale = false;
  try { const r = await api("meta/check", { method: "POST", body: "{}" });
    if (r.status === 200) { metaNow.warn = r.body.status.warn || ""; if (r.body.added && !dirty && !saving && !openId && await fetchBook()) render(); } } catch (e) {}
}
function renderMeta() {
  const el = $id("v-meta");
  const month = iso(new Date()).slice(0, 7);
  const camps = [...new Set(db.meta.map(m => m.campaign).filter(Boolean))];
  el.innerHTML = `<div class="sec-h"><h2>Ad leads</h2><span style="display:flex;gap:10px;align-items:center"><span class="meta">From your Facebook, Instagram and Google lead ads</span><button class="btn" id="mAdd">+ Add lead</button></span></div>
  <div class="stats wide">
    <div class="card stat hot"><b>${db.meta.filter(adNew).length}</b><span>Not contacted yet</span></div>
    <div class="card stat"><b>${db.meta.filter(m => (m.t || "").startsWith(month)).length}</b><span>This month</span></div>
    <div class="card stat"><b>${db.meta.filter(m => m.moved).length}</b><span>Added to client book</span></div>
    <div class="card stat"><b>${camps.length}</b><span>Campaigns</span></div>
  </div>
  ${metaNote()}
  <div class="card list">${db.meta.length ? db.meta.slice().sort((a, b) => (b.t || "").localeCompare(a.t || "")).map(m => `<div class="mlead">
    <div class="av">${esc(initials(m))}</div>
    <div class="who" style="min-width:0"><b>${adNew(m) ? '<span class="new-dot" aria-label="New"></span>' : ""}${esc((m.first + " " + m.last).trim() || "No name")}</b>
      <small>${esc([m.phone, m.email].filter(Boolean).join(" · "))}</small><small><span class="pill ${m.via === "Google" ? "buyer" : "web"}" style="font-size:11px;padding:0 7px">${m.via === "Google" ? "Google" : "Meta"}</span> ${m.ad ? "Ad: <b>" + esc(m.ad) + "</b> · " : m.organic ? "Not from an ad · " : ""}${m.campaign ? esc(m.campaign) + " · " : ""}${m.platform ? m.platform + " · " : ""}${timeAgo(m.t)}</small>
      ${answers(m)}</div>
    <div class="acts">${m.moved ? (byId(m.contact) ? `<button class="btn" data-open="${m.contact}">Open their card</button>` : `<span class="pill">In client book</span>`) : `<button class="btn primary" data-mmove="${m.id}">Add to client book</button>`}
      ${adNew(m) ? `<button class="btn ghost" data-mseen="${m.id}">Mark contacted</button>` : ""}<button class="x-sm" data-mdel="${m.id}">Remove</button></div></div>`).join("")
    : `<p class="empty">No ad leads yet. Once your lead ads are connected, people who fill in your ad forms show up here and in your contacts, with a follow-up plan started. You can also add one by hand.</p>`}</div>
  <p class="how">${metaNow.on ? `Your Facebook and Instagram lead forms are connected. <button class="linkbtn" data-act="connections">Connections</button>` : `<b>Connecting your ads:</b> your Facebook, Instagram and Google lead forms can send new leads here automatically. <button class="linkbtn" data-act="connections">Set it up</button>`}</p>`;
  el.querySelector("#mAdd").onclick = addMetaLead;
  el.querySelectorAll("[data-mseen]").forEach(b => b.onclick = () => { const m = db.meta.find(x => x.id === b.dataset.mseen); m.isNew = false; save(); render(); });
  el.querySelectorAll("[data-mdel]").forEach(b => b.onclick = () => { if (b.dataset.sure) { db.meta = db.meta.filter(x => x.id !== b.dataset.mdel); save(); render(); toast("Removed"); } else { b.dataset.sure = "1"; b.textContent = "Tap again to remove"; } });
  el.querySelectorAll("[data-mmove]").forEach(b => b.onclick = () => { const m = db.meta.find(x => x.id === b.dataset.mmove), r = adToContact(m);
    save(); render(); toast(r.fresh ? (m.first || "They") + " added to your client book" : "Already in your book. Added to " + name(r.c) + "'s card"); });
}
function addMetaLead() {
  openId = "__meta";
  sheet.innerHTML = `<div class="sheet-h"><h2>Add a Meta lead</h2><button class="x" aria-label="Close">×</button></div>
  <form class="card box" id="mF">
    <div class="grid2"><div class="field"><label for="m-first">First name</label><input id="m-first" required></div><div class="field"><label for="m-last">Last name</label><input id="m-last"></div></div>
    <div class="grid2"><div class="field"><label for="m-phone">Phone</label><input id="m-phone" type="tel"></div><div class="field"><label for="m-email">Email</label><input id="m-email" type="email"></div></div>
    <div class="grid2"><div class="field"><label for="m-ad">Ad</label><input id="m-ad" placeholder="Free home evaluation"></div><div class="field"><label for="m-camp">Campaign</label><input id="m-camp"></div></div>
    <div class="field"><label for="m-ans">Their answers</label><textarea id="m-ans" rows="3" style="width:100%;padding:9px 12px;border:1px solid var(--line);border-radius:10px;background:var(--surface)" placeholder="Looking to: Sell&#10;Timeline: 3 to 6 months"></textarea></div>
    <div><button class="btn primary" type="submit">Add lead</button></div></form>`;
  openPanel();
  sheet.querySelector(".x").onclick = () => closeSheet();
  sheet.querySelector("#mF").onsubmit = e => { e.preventDefault(); const v = s => sheet.querySelector(s).value.trim(); const a = {};
    v("#m-ans").split(/\n/).forEach(l => { const i = l.indexOf(":"); if (i > 0) a[l.slice(0, i).trim()] = l.slice(i + 1).trim(); else if (l.trim()) a["Note"] = l.trim(); });
    db.meta.push({ id: uid(), first: v("#m-first"), last: v("#m-last"), phone: v("#m-phone"), email: v("#m-email"), ad: v("#m-ad"), campaign: v("#m-camp"), t: nowISO(), a, isNew: true });
    const m = db.meta[db.meta.length - 1], r = m.phone || m.email ? adToContact(m) : null;
    save(); closeSheet(); toast(r && !r.fresh ? "Added to " + name(r.c) + "'s card, already in your book" : "Lead added"); };
}

/* ---------- lead sources report ---------- */
function openReport() {
  openId = "__report";
  const yr = String(new Date().getFullYear());
  const rows = {};
  const get = src => rows[src] || (rows[src] = { src, leads: 0, year: 0, reached: 0, active: 0, closed: 0, comm: 0 });
  db.contacts.forEach(c => { const r = get(c.source || "Other"); r.leads++; if ((c.created || "").startsWith(yr)) r.year++;
    if (wasReached(c) || [...midStages(), "Closed"].includes(c.stage)) r.reached++; if (midStages().includes(c.stage)) r.active++; });
  db.deals.forEach(d => { const c = byId(d.client); if (!c || d.status !== "Closed") return; const r = get(c.source || "Other"); r.closed++; r.comm += takeHome(d) || commission(d); });
  db.meta.filter(m => !m.moved).forEach(m => { const r = get(m.via === "Google" ? "Google ad" : "Meta ad"); r.leads++; if ((m.t || "").startsWith(yr)) r.year++; });
  const list = Object.values(rows).sort((a, b) => b.comm - a.comm || b.closed - a.closed || b.leads - a.leads);
  const pct = (a, b) => b ? Math.round(a / b * 100) + "%" : "—";
  sheet.innerHTML = `<div class="sheet-h"><h2>Where your business comes from</h2><button class="x" aria-label="Close">×</button></div>
  <p class="muted" style="font-size:14px">Every lead source, how many you reached, and which ones turned into closed deals and commission. Closed deals count once the deal is marked Closed and linked to the client.</p>
  <div class="card box"><div class="tbl-wrap"><table class="rep"><tr><th>Source</th><th>Leads</th><th>${yr}</th><th>Reached</th><th>Active</th><th>Closed</th><th>You kept</th></tr>
  ${list.map(r => `<tr><td><b>${esc(r.src)}</b></td><td>${r.leads}</td><td>${r.year}</td><td>${pct(r.reached, r.leads)}</td><td>${r.active}</td><td>${r.closed}${r.closed ? ` <span class="muted">(${pct(r.closed, r.leads)})</span>` : ""}</td><td>${money(r.comm) || "—"}</td></tr>`).join("")}</table></div></div>
  <p class="muted" style="font-size:13px">Tip: compare what you spend on each ad source with the commission it brings in to see where your money works hardest.</p>`;
  openPanel(); sheet.querySelector(".x").onclick = () => closeSheet();
}

/* ---------- how did it go, and what's next? ----------
   Tapping Call or Text opens the phone and leaves a question on screen for when you come back. Ticking someone done asks the same.
   Nothing is logged until you answer. asking.k: call, text, email (their buttons), tick (marked done) or next (book the next step). */
const callBox = $id("callBox");
// While it's open, the page and the open card get that much more room at the bottom, so you can scroll everything out from under it.
new ResizeObserver(() => document.body.style.setProperty("--call", (callBox.offsetHeight ? callBox.offsetHeight + 16 : 0) + "px")).observe(callBox);
const SKIP = { call: "I didn't call", text: "I didn't text", email: "I didn't email", tick: "Not done yet", next: "Close" };
let asking = null;
function ask(id, k) { asking = { id, k }; if (k === "tick" || k === "next") store("crm-call"); else store("crm-call", JSON.stringify({ id, k, t: Date.now() })); drawAsk(); }
const askCall = id => ask(id, "call");
function resumeCall() { let p = null; try { p = JSON.parse(load("crm-call") || "null"); } catch (e) {} if (p && Date.now() - p.t < 12 * 36e5 && byId(p.id)) { asking = { id: p.id, k: p.k || "call" }; drawAsk(); } }
function endCall(msg) { asking = null; store("crm-call"); callBox.hidden = true; callBox.innerHTML = ""; if (msg) { if (openId && byId(openId)) drawContact(); else if (!openId) render(); toast(msg); } }
// What the follow-up due now asks for: a call, a text, an email, or something else ("").
const taskKind = c => { if (!isDue(c)) return "call"; const n = taskOf(c); return /^(call|try)\b/i.test(n) ? "call" : /^text\b/i.test(n) ? "text" : /^e-?mail\b/i.test(n) ? "email" : ""; };
const planMore = c => !!(isDue(c) && c.plan && PLANS[c.plan.name] && c.plan.i + 1 < PLANS[c.plan.name].length);
// Ticked done. A text or email step of a plan is logged and the next step booked on its own. Everything else asks.
function tickDone(c, btn) {
  const k = taskKind(c);
  if ((k !== "text" && k !== "email") || !planMore(c)) return ask(c.id, "tick");
  if (btn) { btn.classList.add("done"); btn.disabled = true; }
  const msg = finish(c, k, "", "plan");
  setTimeout(() => endCall(msg), 350);
}
function drawAsk() {
  const c = byId(asking.id); if (!c) return endCall();
  callBox.hidden = false;
  const k = asking.k, task = taskKind(c);
  if (k === "tick" && (task === "text" || task === "email")) return drawNext(c, task);
  if (k !== "call" && k !== "tick") return drawNext(c, k);
  const n = tries(c), who = esc(c.first || name(c));
  callBox.innerHTML = `<div class="call-h"><b>${k === "call" || task === "call" ? `How did the call with ${who} go?` : `How did it go with ${who}?`}</b><button class="x-sm" data-skip>${SKIP[k]}</button></div>
    ${k === "tick" && isDue(c) && taskOf(c) ? `<small class="muted">${esc(taskOf(c))}</small>` : n ? `<small class="muted">Try ${n + 1} since you last spoke</small>` : ""}
    <div class="call-o">${Object.entries(CALLS).map(([o, l]) => `<button class="btn" data-o="${o}">${l}</button>`).join("")}${k === "tick" ? `<button class="btn" data-how="text">Texted</button><button class="btn" data-how="email">Emailed</button><button class="btn ghost wide" data-how="done">Just mark it done</button>` : ""}</div>`;
  callBox.querySelector("[data-skip]").onclick = () => endCall();
  callBox.querySelectorAll("[data-how]").forEach(b => b.onclick = () => drawNext(c, b.dataset.how, true));
  callBox.querySelectorAll("[data-o]").forEach(b => b.onclick = () => b.dataset.o === "talked" ? drawNext(c, "talked", true) : endCall(callResult(c, b.dataset.o)));
}
// When's next? how: talked, text, email, done, or next (only booking).
function drawNext(c, how, back) {
  const due = isDue(c), who = esc(c.first || name(c)), sent = asking.k === "text" || asking.k === "email";
  const keep = c.follow && !due ? [["keep", "Keep " + dueLabel(c)]] : [], today1 = due && sent ? [["keep", "Keep for today"]] : [];
  // Texting someone whose plan says to call doesn't finish the call, so that stays on today's list unless you pick something else.
  const first = today1.length && taskKind(c) === "call" ? today1 : planMore(c) ? [["plan", "Next step of the plan"]] : keep;
  const opts = [...first, ["1", "Tomorrow"], ["3", "In 3 days"], ["7", "Next week"], ["30", "In a month"], ...(first === today1 ? (planMore(c) ? [["plan", "Next step of the plan"]] : []) : today1), ["date", "Pick a date"], ["", "None"]];
  let pick = first.length ? opts[0][0] : how === "talked" ? "1" : "7";
  callBox.innerHTML = `<div class="call-h"><b>${{ talked: "You talked with " + who, text: "You texted " + who, email: "You emailed " + who, done: "Done with " + who, next: "What's next for " + who + "?" }[how]}</b><button class="x-sm" ${back ? "data-back" : "data-skip"}>${back ? "Back" : SKIP[asking.k]}</button></div>
    ${how === "next" ? "" : `<div class="field"><label for="call-note">What came up? (optional)</label><textarea id="call-note" rows="2" placeholder="Wants to see homes this weekend"></textarea></div>`}
    <div class="field"><label>When's next?</label><div class="call-o">${opts.map(([v, l]) => `<button class="chip" data-n="${v}">${esc(l)}</button>`).join("")}</div></div>
    <div class="field" data-when><label for="call-date">Date</label><input type="date" id="call-date" min="${iso(today())}"></div>
    <div class="field" data-what><label for="call-what">What for? (optional)</label><input id="call-what" placeholder="${NEXT_NOTE[how]}"></div>
    <div><button class="btn primary" data-savecall>Save</button></div>`;
  const $ = q => callBox.querySelector(q);
  const mark = () => { callBox.querySelectorAll("[data-n]").forEach(x => x.setAttribute("aria-pressed", x.dataset.n === pick)); $("[data-when]").hidden = pick !== "date"; $("[data-what]").hidden = ["plan", "keep", ""].includes(pick); };
  mark();
  if (back) $("[data-back]").onclick = drawAsk; else $("[data-skip]").onclick = () => endCall();
  callBox.querySelectorAll("[data-n]").forEach(b => b.onclick = () => { pick = b.dataset.n; mark(); if (pick === "date") $("#call-date").focus(); });
  $("[data-savecall]").onclick = () => { const day = $("#call-date").value; if (pick === "date" && !day) { toast("Pick a date first"); return; }
    endCall(finish(c, how, how === "next" ? "" : $("#call-note").value.trim(), pick === "date" ? day : pick, $("#call-what").value.trim())); };
}
const NEXT_NOTE = { talked: "Follow up on your call", text: "Follow up on your text", email: "Follow up on your email", done: "Follow up", next: "Follow up" };
function logCall(c, o, x) { (c.log = c.log || []).unshift({ id: uid(), t: nowISO(), k: "call", o, x }); }
// Logs what happened and books what's next: plan, keep, "" (nothing), a number of days, or a date.
function finish(c, how, note, next, what) {
  const task = isDue(c) ? taskOf(c) : "", l0 = (c.log || [])[0];
  if (how === "talked") logCall(c, "talked", note || "Spoke by phone");
  else if (how === "text" || how === "email") {
    // The Text and Email buttons on their card log it as they open, so don't log it twice.
    const same = !note && l0 && l0.k === how && / from the client book$/.test(l0.x || "") && Date.now() - new Date(l0.t) < 12 * 36e5;
    const did = taskKind(c) === how ? task.replace(/^(text|e-?mail)\b:?\s*/i, "") : "";
    if (!same) addLog(c, how, note || (did ? did[0].toUpperCase() + did.slice(1) : how === "text" ? "Sent a text" : "Sent an email"));
  } else if (how === "done") addLog(c, "note", "Done: " + (task || "follow-up") + (note ? ". " + note : ""));
  if (how !== "done" && how !== "next") {
    if (c.stage === "New lead") c.stage = "Contacted";
    if (how === "talked" && c.stage === "Contacted" && c.cold === "No answer") c.cold = null;
  }
  if (next !== "keep") {
    const more = planMore(c);
    if (next === "plan" || (!more && isDue(c) && c.plan)) advancePlan(c); // the last step finishes the plan
    if (next === "") { c.follow = null; c.followNote = ""; }
    else if (next !== "plan") { c.follow = /^\d{4}-/.test(next) ? next : rel(+next); c.followNote = what || NEXT_NOTE[how]; }
  }
  save();
  return c.follow ? (next === "keep" && isDue(c) ? "Saved. Still on today's list" : "Saved. Next follow-up " + whenIs(c)) : noNext(c) ? "Saved. They're under No next step until you book one" : "Saved";
}
function callResult(c, o) {
  const who = c.first || name(c);
  if (o === "wrong") {
    logCall(c, o, "The number isn't theirs");
    if (c.email) { if (!(c.tags || []).includes("Wrong number")) (c.tags = c.tags || []).push("Wrong number"); c.follow = rel(0); c.followNote = "Email " + who + " to ask for the right number"; save(); return "Saved. Email them for the right number"; }
    if (["New lead", "Contacted"].includes(c.stage)) setStage(c, "cold:Bad info"); else { c.follow = rel(1); c.followNote = "Find the right number"; }
    save(); return "Saved. There's no email on file either";
  }
  logCall(c, o, o === "message" ? "Left a voicemail" : "No answer");
  const n = tries(c);
  if (n >= MAX_TRIES && ["New lead", "Contacted"].includes(c.stage)) {
    c.plan = null; c.follow = null;
    if (leadOf(c) !== "No answer") setStage(c, "cold:No answer"); else { c.follow = rel(LEADK["No answer"].follow); c.followNote = LEADK["No answer"].note; }
    save(); return n + " tries with no answer. Parked, next try " + whenIs(c);
  }
  // Keep what the follow-up was for, without stacking "Try 2: Try 1: ..."
  const why = String(c.followNote || "").replace(/^Try \d+: /, "");
  c.follow = rel(RETRY[Math.min(n, RETRY.length) - 1]); c.followNote = "Try " + (n + 1) + ": " + (why || "Call again");
  save(); return "Saved. Try again " + whenIs(c);
}

/* ---------- global clicks ---------- */
document.addEventListener("click", e => {
  const d = e.target.closest("[data-done]");
  if (d) { e.stopPropagation(); const c = byId(d.dataset.done); if (c) tickDone(c, d); return; }
  const sn = e.target.closest("[data-setnext]"); if (sn) { e.stopPropagation(); ask(sn.dataset.setnext, "next"); return; }
  const st = e.target.closest("[data-sent]"); if (st) { e.stopPropagation(); ask(st.dataset.c, st.dataset.sent); return; }
  const sf = e.target.closest("[data-seefilt]"); if (sf) { filt = sf.dataset.seefilt; q = ""; show("contacts"); const b = $id("q"); if (b) b.value = ""; return; }
  const w = e.target.closest("[data-wish]");
  if (w) { e.stopPropagation(); const c = byId(w.dataset.wish); addLog(c, "text", "Sent " + w.dataset.wlabel.toLowerCase() + " wishes"); save(); return; }
  const vf = e.target.closest("[data-viewfile]"); if (vf) { e.preventDefault(); viewFile(vf.dataset.viewfile); return; }
  const cl = e.target.closest("[data-call]");
  if (cl) { e.stopPropagation(); askCall(cl.dataset.call); return; }
  const ci = e.target.closest("[data-checkin]");
  if (ci) { e.stopPropagation(); const c = byId(ci.dataset.checkin); if (!startPlan(c, "Past client")) { c.follow = rel(0); c.followNote = "Check in"; } save(); render(); toast("Check-in booked for " + (c.first || "them")); return; }
  const a = e.target.closest("[data-act]");
  if (a) { const k = a.dataset.act; if (k === "new-contact") newContact(); else if (k === "new-deal") newDeal(); else if (k === "import") show("import"); else if (k === "connections") openConnections(); return; }
  const g = e.target.closest("[data-go]"); if (g) { show(g.dataset.go); return; }
  const dl = e.target.closest("[data-deal]"); if (dl) { openDeal(dl.dataset.deal); return; }
  const o = e.target.closest("[data-open]"); if (o) { openContact(o.dataset.open); return; }
  if (!e.target.closest(".menu")) { $id("menuList").hidden = true; $id("menuBtn").setAttribute("aria-expanded", "false"); }
});
document.addEventListener("keydown", e => {
  if (e.key !== "Enter" && e.key !== " ") return;
  const t = e.target; if (!t.matches || !t.matches(".row[tabindex],.deal[tabindex]")) return;
  e.preventDefault(); t.click();
});
$id("addBtn").onclick = newContact;
$id("menuBtn").onclick = () => { const l = $id("menuList"); l.hidden = !l.hidden; $id("menuBtn").setAttribute("aria-expanded", String(!l.hidden)); };
$id("mConn").onclick = () => { $id("menuList").hidden = true; openConnections(); };
$id("mImport").onclick = () => { $id("menuList").hidden = true; show("import"); };
$id("mExport").onclick = () => { $id("menuList").hidden = true; exportCSV(); };
$id("mReport").onclick = () => { $id("menuList").hidden = true; openReport(); };
$id("mAuto").onclick = () => { $id("menuList").hidden = true; openAuto(); };
$id("mCustom").onclick = () => { $id("menuList").hidden = true; openCustomize(); };
$id("mSecure").onclick = () => { $id("menuList").hidden = true; openSecurity(); };
$id("mRefresh").onclick = async () => { $id("menuList").hidden = true; if (dirty) await saveNow(); if (dirty) { toast("Your last change isn't saved yet. Check your connection."); return; } const had = db.contacts.length + db.meta.length; if (await fetchBook()) { render(); if (db.contacts.length + db.meta.length === had) toast("Up to date"); } };
$id("mLogout").onclick = async () => { $id("menuList").hidden = true; if (dirty) await saveNow(); if (dirty) { toast("Your last change isn't saved yet. Check your connection."); return; } endCall(); lock(); };

showSignin();
})();
