/* Preview only: made-up clients and a pretend server in this page. Nothing is saved, sent or called. */
(function () {
const DAY = 864e5, pad = n => String(n).padStart(2, "0"), iso = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const rel = n => iso(new Date(Date.now() + n * DAY)), ago = (d, h = 0) => new Date(Date.now() - d * DAY - h * 36e5).toISOString();
const yearsAgo = (y, n) => { const d = new Date(Date.now() + n * DAY); d.setFullYear(d.getFullYear() - y); return iso(d); };
let nid = 0; const log = (t, k, x, o) => ({ id: "s" + ++nid, t, k, x, ...(o ? { o } : {}) });
const C = (id, first, last, type, source, stage, more) => ({ id, first, last, type, source, stage, phone: "(416) 555-01" + pad(10 + ++nid % 90), email: first.toLowerCase() + "." + last.toLowerCase() + "@example.com", tags: [], follow: null, followNote: "", crit: {}, log: [], created: ago(10), ...more });
const yes = { type: "express", date: rel(-20), how: "Ticked yes on the home search sign-up" };
let book = { v: 1, rev: 1, seen: [], partners: [
  { id: "p1", name: "Sample Mortgages", kind: "Mortgage agent", company: "Example Lending", phone: "(416) 555-0191", email: "agent@example.com", addr: "100 Sample Road, Oakville", moreBy: 4, moreTo: 7, notes: "Quick with pre-approvals" },
  { id: "p2", name: "Sample Law Office", kind: "Lawyer", company: "", phone: "(905) 555-0192", email: "law@example.com", notes: "" }],
 contacts: [
  C("c1", "Priya", "Raman", "Buyer", "Home search", "New lead", { consent: yes, created: ago(0, 5), follow: rel(0), followNote: "Call: intro and what they're looking for (New buyer lead 1/7)", plan: { name: "New buyer lead", i: 0, start: rel(0) }, crit: { max: 780000, areas: "Oakville, Burlington", beds: "2", pre: "Yes", when: "0-3 months" },
    log: [log(ago(0, 4.9), "note", "Automatic reply sent: \"Your listing alert request\""), log(ago(0, 5), "note", "Asked for a listing alert (agreed to be contacted). Looking for: Areas: Oakville, Burlington · Budget up to: $780,000 · Beds: 2")] }),
  C("c2", "Marco", "Bellini", "Seller", "Contact form", "New lead", { created: ago(2), follow: rel(0), followNote: "Try 3: Call: intro and their plans (New seller lead 1/6)", plan: { name: "New seller lead", i: 0, start: rel(-2) }, tags: ["Home evaluation"], crit: { when: "3-6 months" },
    log: [log(ago(1), "call", "Left a voicemail", "message"), log(ago(2), "call", "No answer", "none"), log(ago(2, 1), "note", "Sent the contact form about home value.")] }),
  C("c3", "Aisha", "Okafor", "Buyer", "Referral", "Showing homes", { refBy: "p1", follow: rel(0), followNote: "Book Saturday showings", tags: ["Relocating"], crit: { min: 1100000, max: 1350000, areas: "Mississauga, Port Credit", beds: "3", baths: "2", notes: "Close to the GO", pre: "Yes", preAmt: 1400000, preExp: rel(21), preBy: "Sample Mortgages" },
    agrs: [{ type: "Buyer representation", signed: rel(-40), expires: rel(18) }], recoGuide: rel(-41), log: [log(ago(1), "showing", "Saw 3 homes. Loved the second one, worried about the basement."), log(ago(6), "call", "Talked about the areas she likes", "talked")] }),
  C("c4", "Daniel", "Cho", "Buyer", "Home search", "Offer out", { follow: rel(1), followNote: "Hear back on the offer", tags: ["Investor"], crit: { max: 620000, areas: "Oakville", pre: "Yes" }, agrs: [{ type: "Buyer representation", signed: rel(-20), expires: rel(70) }], log: [log(ago(0, 9), "text", "Sent him the offer summary.")] }),
  C("c5", "Elena", "Kovac", "Seller", "Past client", "Firm deal", { follow: rel(4), followNote: "Check the lawyer has everything", tags: ["Repeat client"], agrs: [{ type: "Listing agreement", signed: rel(-50), expires: rel(60) }], log: [log(ago(4), "call", "Firm! Went over the closing steps.", "talked")] }),
  C("c6", "James", "Whitfield", "Buyer", "Open house", "Contacted", { cold: "Warm", follow: rel(-2), followNote: "Check in after the open house", crit: { max: 1000000, areas: "Oakville", when: "3-6 months", pre: "In progress" }, log: [log(ago(5), "call", "Nice chat, needs a bigger yard", "talked")] }),
  C("c7", "Sofia", "Marques", "Both", "Instagram", "Contacted", { cold: "Hot", follow: rel(2), followNote: "Walk through her condo", tags: ["Has home to sell"], crit: { max: 1600000, areas: "Burlington", when: "0-3 months", pre: "In progress" }, log: [log(ago(1), "call", "Wants to sell her condo first", "talked")] }),
  C("c8", "Hannah", "Levi", "Buyer", "Meta ad", "Showing homes", { follow: rel(3), followNote: "Send new townhouses", crit: { max: 850000, areas: "Milton", beds: "3" }, log: [log(ago(3), "showing", "Toured 4 townhouses in Milton.")] }),
  C("c9", "Tom", "Park", "Buyer", "Referral", "Closed", { refBy: "p1", bday: yearsAgo(38, 6), mortEnd: rel(190).slice(0, 7), consent: { type: "deal", date: rel(-200), how: "Closed deal" }, created: ago(400), log: [log(ago(120), "call", "Settled in and happy", "talked")] }),
  C("c10", "Grace", "Thompson", "Buyer", "Meta ad", "Contacted", { cold: "Nurture", follow: rel(40), followNote: "Nurture: check in on their plans", crit: { when: "6-12 months" }, log: [log(ago(8), "call", "Saving for a down payment", "talked")] }),
  C("c12", "Renee", "Dubois", "Seller", "Referral", "Contacted", { cold: "Warm", created: ago(30), tags: ["Home evaluation"], crit: { when: "3-6 months" }, log: [log(ago(9), "call", "Wants to list in the spring", "talked")] }),
  C("c13", "Maria-Alessandra", "Vandenberghe-Christodoulopoulos", "Both", "Referral", "Showing homes", { refBy: "p1", email: "maria.alessandra.vandenberghe.christodoulopoulos@longcompanyname.example.com", follow: rel(0), followNote: "Call: go over the five homes from Saturday and ask about selling their house in Burlington first", tags: ["Has home to sell", "Waiting for their mortgage agent to call back"], crit: { min: 11250000, max: 12750000, areas: "Oakville, Burlington, Mississauga, Port Credit" }, log: [log(ago(1), "call", "Long call. They sent this link: https://www.example.com/listings/a-very-long-web-address-with-no-spaces-in-it-at-all-1200-example-boulevard-north", "talked")] }),
  C("c11", "Omar", "Haddad", "Buyer", "Google ad", "Contacted", { cold: "No answer", follow: rel(9), followNote: "Try again: no answer so far", log: [1, 2, 4, 6, 9, 12].map(d => log(ago(d), "call", "No answer", "none")) })],
 deals: [
  { id: "d1", client: "c4", side: "Buyer", addr: "12 Sample Street, Oakville", area: "Bronte", status: "Offer in", price: 598000, list: 615000, offer: rel(1), close: rel(60), commPct: 2.5, docs: [], ups: [{ t: ago(0, 6), src: "email", x: "Offer received, seller is reviewing tonight" }] },
  { id: "d2", client: "c5", side: "Seller", addr: "34 Example Avenue, Burlington", area: "Roseland", status: "Firm", price: 1215000, list: 1199000, close: rel(38), commPct: 2, docs: [], ups: [] },
  { id: "d4", client: "c13", side: "Buyer", addr: "1200 Example Boulevard North, Unit 2405, Mississauga, Ontario L5B 4M2", area: "Downtown Mississauga and Cooksville", status: "Conditional", price: 12598000, list: 12915000, cond: rel(3), close: rel(360), commPct: 2.5, docs: [], ups: [] },
  { id: "d5", client: "c9", side: "Seller", addr: "78 Placeholder Road, Milton", area: "Milton", status: "Closed", price: 8662000, close: iso(new Date()), commPct: 2, docs: [], ups: [] },
  { id: "d3", client: "c9", side: "Buyer", addr: "56 Placeholder Road, Milton", area: "Milton", status: "Closed", price: 962000, close: yearsAgo(1, 12), commPct: 2.5, kind: "res-sale", rep: 1, docs: [], ups: [] }],
 meta: [{ id: "m1", first: "Hannah", last: "Levi", phone: "(416) 555-0118", email: "hannah.levi@example.com", ad: "First-time buyer guide", campaign: "Buyers", t: ago(9), a: { "Looking to": "Buy" }, isNew: false, moved: true, contact: "c8", via: "Meta" }],
 mail: { last: ago(0, 3), recent: [{ deal: "d2", subject: "Requisition letter, 34 Example Avenue", from: "Buyer's lawyer", t: ago(0, 7) }] },
 settings: { auto: { reply: true }, comm: { split: 10 } } };
// Three made-up leads from the lead form: a full one, one who skipped questions, and one who already has a realtor.
const FORM = "South Banks Phase 3 Story Dec 2026", BEDS = "How many bedrooms are you looking for?", REA = "Are you working with a realtor?", STAY = [{ text: "Yes, stay in touch with me about new homes", yes: true, pre: false }];
const L = (id, h, first, last, ad, platform, a, more) => ({ id, kind: "meta", received: ago(0, h), first, last, email: first.toLowerCase() + "." + last.toLowerCase() + "@example.com", phone: "(416) 555-01" + (60 + h), ad, adset: "GTA buyers", campaign: "South Banks Phase 3 Leads", form: FORM, formId: "1", platform, organic: false, ticks: [], answers: a, ...more });
let inbox = [L("m1000", 0, "TG", "", "Story 14: Lakeside living, 2 and 3 bedroom homes from the high $800s, December copy", "Instagram", { [BEDS]: "3 bedrooms", [REA]: "No" }, { email: "tg.averyveryverylongemailaddress.forthelist@longcompanyname.example.com" }),
  L("m1001", 1, "Nadia", "Rahman", "Story 1: Lakeside living", "Instagram", { [BEDS]: "2 bedrooms", [REA]: "No", "Consent box": "Ticked" }, { ticks: STAY }),
  L("m1002", 3, "Leo", "Fontaine", "Story 2: Floor plans", "Facebook", {}, { phone: "" }),
  L("m1003", 6, "Simone", "Achebe", "Story 1: Lakeside living", "Instagram", { [BEDS]: "3 bedrooms", [REA]: "Yes", "Consent box": "Not ticked" })];
let metaOn = false; const metaState = () => metaOn ? { on: true, page: "Peel Home Information", app: "Gentian Hysenaj CRM", adNames: true, instant: false, hasSecret: true, ok: new Date().toISOString(), lastLead: ago(0, 1), warn: "", forms: [{ id: "10017734", name: FORM, status: "ACTIVE", n: 3 }, { id: "10018812", name: FORM, status: "ACTIVE", n: 0 }] } : { on: false };
let server = JSON.stringify(book);
const replyText = __REPLY_TEXT__, replySign = __REPLY_SIGN__;
const send = (b, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json" } });
const real = window.fetch.bind(window);
window.fetch = async (u, o = {}) => {
  u = String(u && u.url || u); const i = u.indexOf("/api/crm/"); if (i < 0) return u.includes("photon.") ? send({ features: [] }) : real(u, o);
  const p = u.slice(i + 9), m = o.method || "GET";
  if (p === "data" && m === "GET") { const d = JSON.parse(server); return send({ db: d, etag: String(d.rev), inbox, meta: { on: metaOn, warn: "", stale: false } }); }
  if (p === "data") { const b = JSON.parse(o.body), cur = JSON.parse(server); if (String(b.etag) !== String(cur.rev)) return send({ error: "conflict" }, 409);
    b.db.rev = cur.rev + 1; server = JSON.stringify(b.db); inbox = inbox.filter(x => !(b.ack || []).includes(x.id)); return send({ ok: true, etag: String(b.db.rev) }); }
  if (p === "login") return send({ ok: true, token: "preview" });
  if (p === "setup") return send({ key: "preview", base: "https://example.com/api/crm", alertsLast: ago(0, 0.05), summaryLast: ago(0, 8), chaseLast: ago(0, 8), script: 3, replyText, replySign });
  if (p === "meta") return send(metaState());
  if (p.startsWith("meta/")) { await new Promise(r => setTimeout(r, 500)); metaOn = p !== "meta/off"; return send({ ok: true, added: 0, status: metaState() }); }
  if (p === "2fa") return send({ on: false, recoveryLeft: 0 });
  if (p === "backups") return send({ days: [0, 1, 2, 3, 4, 5].map(n => rel(-n)), last: ago(0, 0.1) });
  return send({ error: "preview" }, 400);
};
try { delete window.PushManager; } catch (e) {}
// Phone, text and email links stay inside the preview.
document.addEventListener("click", e => { const a = e.target.closest("a[href]"); if (a && /^(tel:|sms:|mailto:|https:\/\/wa\.me)/.test(a.getAttribute("href"))) e.preventDefault(); }, true);

const $ = q => document.querySelector(q), wait = ms => new Promise(r => setTimeout(r, ms));
const until = async q => { for (let i = 0; i < 60; i++) { const x = $(q); if (x) return x; await wait(50); } };
const closeAll = async () => { const s = $("#callBox [data-skip]"); if (s) s.click(); const x = $("#sheet.on .x"); if (x) { x.click(); await wait(200); } };
const tab = v => $(`.tab[data-v="${v}"]`).click(), open = async id => { const h = document.createElement("i"); h.dataset.open = id; document.body.append(h); h.click(); h.remove(); await wait(350); };
const show = (t) => { const h = [...document.querySelectorAll("#sheet h3")].find(x => x.textContent.startsWith(t)); if (h) h.scrollIntoView({ block: "start" }); };
let n = 0; const people = [["Kevin", "Osei", "Sell"], ["Mei", "Lin", "Buy"], ["Carlos", "Mendes", "Sell"]];
const TOUR = [
 ["The lead that started this", "TG in Ad leads: one letter in the circle, and a long email that stays in its box.", async () => { tab("meta"); scrollTo(0, 0); }],
 ["A very long name", "The whole name shows on the card, and the close button keeps its place.", async () => { await open("c13"); }],
 ["Long notes and links", "A long web address wraps inside the note.", async () => { await open("c13"); show("Notes"); }],
 ["Deal desk", "Millions fit in the boxes at the top, and long addresses stay on their own card.", async () => { tab("deals"); scrollTo(0, 0); }],
 ["Partners", "On a phone the referral counts sit under the name.", async () => { tab("partners"); scrollTo(0, 0); }],
 ["Logging a call", "The page behind the questions goes dim, so the words don't run together.", async () => { tab("today"); await wait(200); const h = document.createElement("i"); h.dataset.call = "c13"; document.body.append(h); h.click(); h.remove(); }]];
window.addEventListener("DOMContentLoaded", () => {
  $("#pin").value = "0"; $("#pinForm").requestSubmit(); // the preview opens without a PIN
  const bar = document.createElement("div"); bar.className = "pv-bar"; bar.innerHTML = `<span><b>Preview.</b> Made-up clients. Nothing is saved or sent.</span><button class="btn primary" id="pvOpen">See what's new</button>`;
  $("#app").prepend(bar);
  const box = document.createElement("div"); box.className = "pv"; box.id = "pv"; box.hidden = true;
  box.innerHTML = `<div class="pv-in card" role="dialog" aria-label="What's new"><div class="sheet-h"><h2>What's new</h2><button class="x" aria-label="Close">×</button></div>
    <p class="muted">Tap one to try it. You can also just look around.</p>${TOUR.map(([t, d], i) => `<button class="pv-row" data-pv="${i}"><b>${t}</b><small>${d}</small></button>`).join("")}</div>`;
  document.body.append(box);
  const hide = () => { box.hidden = true; };
  $("#pvOpen").onclick = async () => { await closeAll(); box.hidden = false; };
  box.onclick = async e => { if (e.target === box || e.target.closest(".x")) return hide(); const b = e.target.closest("[data-pv]"); if (!b) return; hide(); await closeAll(); await TOUR[+b.dataset.pv][2](); };
  document.addEventListener("keydown", e => { if (e.key === "Escape") hide(); });
  $("#mLogout").remove(); until("#v-today .stats").then(() => { box.hidden = false; });
});
})();
