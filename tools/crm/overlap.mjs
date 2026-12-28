/* Opens every screen of the client book with worst-case made-up data, at phone, tablet and computer widths, and looks for
   information that overlaps, spills out of its box, is cut off without "...", or makes the page slide sideways.
     node tools/crm/overlap.mjs                          every screen at every width (about a minute)
     node tools/crm/overlap.mjs --widths 390,870 --only "contact|deal" --shots out/ --dark
     node tools/crm/overlap.mjs --live                   the pages that are live now (its data is still made up, nothing is signed in or saved)
   Needs Playwright with Chromium. */
import { readFile, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { book, inbox, setup, metaOn, places, backups } from "./overlap-data.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");
const arg = (n, d) => { const i = process.argv.indexOf("--" + n); return i < 0 ? d : process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : true; };
const LIVE = arg("live", false), SHOTS = arg("shots", ""), ONLY = arg("only", "") ? new RegExp(arg("only", "")) : null, DARK = !!arg("dark", false), HEIGHT = +arg("height", 0); // --height 844: a real screen instead of one tall enough for everything
const WIDTHS = String(arg("widths", "320,360,390,430,560,641,761,870,921,1024,1121,1440")).split(",").map(Number);
const SITE = "https://gentianhysenaj.com", ROOT = new URL("../../", import.meta.url);
const TYPES = { js: "text/javascript", css: "text/css", html: "text/html", webp: "image/webp", svg: "image/svg+xml", png: "image/png" };

/* ---------- the pretend site and server ---------- */
const files = new Map();
const grab = (url, headers = {}) => { if (!files.has(url)) files.set(url, fetch(url, { headers }).then(async r => ({ status: r.status, contentType: r.headers.get("content-type") || "", body: Buffer.from(await r.arrayBuffer()) })).catch(() => null)); return files.get(url); };
const local = p => { if (!files.has(p)) files.set(p, readFile(new URL("." + (p === "/crm/" ? "/crm/index.html" : p), ROOT)).then(body => ({ status: 200, contentType: TYPES[(p === "/crm/" ? "html" : p.split(".").pop())] || "", body })).catch(() => ({ status: 404, body: "" }))); return files.get(p); };
async function wire(ctx, st) {
  const json = (r, b, status = 200) => r.fulfill({ status, contentType: "application/json", body: JSON.stringify(b) });
  await ctx.route("**/*", async r => {
    const q = r.request(), u = new URL(q.url());
    if (u.origin === SITE && u.pathname.startsWith("/api/crm/")) {
      const p = u.pathname.slice(9), m = q.method();
      if (p === "login") return st.code ? json(r, { error: "code" }, 401) : json(r, { ok: true, token: "made-up" });
      if (p === "data" && m === "GET") return json(r, { db: st.book, etag: "1", inbox: st.inbox, meta: { on: true, warn: st.warn ? metaOn.warn : "", stale: false } });
      if (p === "data") return json(r, { ok: true, etag: "1" });
      if (p === "setup") return json(r, setup);
      if (p === "meta") return json(r, st.meta);
      if (p === "2fa") return json(r, st.fa);
      if (p === "2fa/start") return json(r, { secret: "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP", uri: "otpauth://totp/x" });
      if (p === "2fa/confirm" || p === "2fa/recovery") return json(r, { recovery: Array.from({ length: 10 }, (_, i) => "abcd-efgh-" + (1000 + i)) });
      if (p === "backups") return json(r, backups);
      return json(r, { error: "made up" }, 400);
    }
    if (u.hostname === "photon.komoot.io") return json(r, places);
    const f = u.origin === SITE ? (LIVE ? await grab(q.url()) : await local(u.pathname)) : /^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname) ? await grab(q.url(), { "user-agent": q.headers()["user-agent"] }) : null;
    return f ? r.fulfill(f) : r.abort();
  });
}

/* ---------- what counts as overlapping (runs in the page) ---------- */
function scan() {
  const out = [], T = 1.5, vis = e => e.checkVisibility({ visibilityProperty: true }) && +getComputedStyle(e).opacity > .05; // not hidden, and not in a closed fold
  const say = e => { let t = (e.nodeType === 3 ? e.data : e.value || e.textContent || e.className || e.tagName) + ""; return t.replace(/\s+/g, " ").trim().slice(0, 46); };
  const at = e => { e = e.nodeType === 3 ? e.parentElement : e; const p = []; for (let i = 0; e && i < 4 && e.id !== "app"; i++, e = e.parentElement) p.unshift(e.tagName.toLowerCase() + (e.id ? "#" + e.id : "") + (typeof e.className === "string" && e.className ? "." + e.className.trim().split(/\s+/).join(".") : "")); return p.join(" > "); };
  const bar = document.querySelector(".tabs"), roots = ["#signin:not([hidden])", "#app:not([hidden]) .top", getComputedStyle(bar).position === "fixed" ? "#app:not([hidden]) .tabs" : "none", ".view:not([hidden])", "#sheet.on", "#callBox:not([hidden])", "#menuList:not([hidden])", ".addr-list:not([hidden])", ".toast.on"].map(s => document.querySelector(s)).filter(e => e && e.getClientRects().length);
  const cut = (a, b) => ({ l: Math.max(a.l, b.l), t: Math.max(a.t, b.t), r: Math.min(a.r, b.r), b: Math.min(a.b, b.b) }), R = r => ({ l: r.left, t: r.top, r: r.right, b: r.bottom });
  const dw = document.documentElement;
  if (dw.scrollWidth > dw.clientWidth + 1) out.push({ k: "slides sideways", a: "page is " + dw.scrollWidth + " wide in " + dw.clientWidth, at: "page" });
  for (const root of roots) {
    const rb = R(root.getBoundingClientRect()), items = [];
    if (root.scrollWidth > root.clientWidth + 1 && root.id !== "app") out.push({ k: "slides sideways", a: say(root), at: at(root) + " " + root.scrollWidth + " in " + root.clientWidth });
    const skip = e => roots.some(o => o !== root && o.contains(e) && root.contains(o)); // counted in its own layer
    // The part of a box you can see once every scrolling or cut-off parent is taken into account. scroll: you can scroll to the rest.
    const seen = (r, el, self) => { let scroll = false, dots = false, c = r; for (let p = self ? el : el.parentElement; p && p !== dw; p = p.parentElement) { const s = getComputedStyle(p);
      if (s.overflowX !== "visible" || s.overflowY !== "visible") { const pr = R(p.getBoundingClientRect()); const n = cut(c, pr); if (n.r - n.l < c.r - c.l - T || n.b - n.t < c.b - c.t - T) { if (/auto|scroll/.test(s.overflowX + s.overflowY)) scroll = true; if (s.textOverflow === "ellipsis" || s.webkitLineClamp !== "none") dots = true; } c = n; }
      if (p === root || s.position === "fixed") break; } return { c, scroll, dots }; };
    const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const el = n.nodeType === 3 ? n.parentElement : n; if (!el.getClientRects().length || !vis(el) || skip(el)) continue;
      if (n.nodeType === 3) { if (!n.data.trim() || el.closest("option,select,textarea,script,style,.sr")) continue;
        const g = document.createRange(); g.selectNodeContents(n);
        const fs = parseFloat(getComputedStyle(el).fontSize);
        if (g.getClientRects().length > 1) for (const m of n.data.replace(/\S+:\/\/\S+/g, u => " ".repeat(u.length)).matchAll(/[^\s\-/]+/g)) if (m[0].length < 15 && !el.closest("code")) { g.setStart(n, m.index); g.setEnd(n, m.index + m[0].length); const q = [...g.getClientRects()]; if (q.length > 1 && q.some(x => Math.abs(x.top - q[0].top) > 4)) out.push({ k: "splits a word", a: m[0], at: at(n) }); }
        g.selectNodeContents(n);
        for (const q of g.getClientRects()) { if (q.width < 1) continue; const mid = (q.top + q.bottom) / 2, r = { l: q.left, r: q.right, t: mid - fs * .42, b: mid + fs * .42 }; // the letters, without the space around the line
          const s = seen(r, el, true);
          if (!s.scroll && !s.dots && (r.r - s.c.r > T || s.c.l - r.l > T || r.b - s.c.b > T + 1 || s.c.t - r.t > T + 1)) out.push({ k: "cut off", a: say(n), at: at(n) });
          if (s.c.r - s.c.l > T && s.c.b - s.c.t > T) items.push({ n, el, r: s.c, text: true });
          // Does it stay inside the nearest thing with a visible edge or background?
          let p = el; for (; p && p !== root; p = p.parentElement) { const c = getComputedStyle(p); if ((c.backgroundColor !== "rgba(0, 0, 0, 0)" && c.backgroundColor !== "transparent") || (parseFloat(c.borderLeftWidth) && parseFloat(c.borderRightWidth) && c.borderLeftColor !== "rgba(0, 0, 0, 0)")) break; if (c.display.startsWith("inline") && c.display === "inline") continue; }
          const box = R((p || root).getBoundingClientRect()), inl = p && getComputedStyle(p).display === "inline", q2 = s.c;
          if (!inl && q2.r - q2.l > T && q2.b - q2.t > T && (q2.r - box.r > .5 || box.l - q2.l > .5 || q2.b - box.b > 1.5 || box.t - q2.t > 1.5)) out.push({ k: "spills out", a: say(n), at: at(n) + "  box: " + at(p || root).split(" > ").pop() });
          // Round pictures and pills have less room than their square: the corners are gone.
          if (p && !inl && !s.dots) { const br = getComputedStyle(p).borderTopLeftRadius, w2 = (box.r - box.l) / 2, h2 = (box.b - box.t) / 2, rad = Math.min(w2, h2, /%/.test(br) ? w2 : parseFloat(br) || 0), cx = (box.l + box.r) / 2, cy = (box.t + box.b) / 2;
            if (rad && [[r.l, r.t + 2], [r.r, r.t + 2], [r.l, r.b - 2], [r.r, r.b - 2]].some(([x, y]) => { const dx = Math.abs(x - cx) - (w2 - rad), dy = Math.abs(y - cy) - (h2 - rad); return dx > 0 && dy > 0 && Math.hypot(dx, dy) > rad + 1; })) out.push({ k: "spills out", a: say(n), at: at(n) + "  box: round corner" }); }
        } }
      else if (/^(INPUT|SELECT|TEXTAREA|BUTTON|IMG|svg|SUMMARY)$/i.test(n.tagName) || n.matches(".btn,.pill,.av,.dot,.new-dot,.chip,.bar,.card,.deal,.answers span,.log-item > i,.note,.dates > div,.fi")) {
        const s = seen(R(n.getBoundingClientRect()), n, false); if (s.c.r - s.c.l > T && s.c.b - s.c.t > T) items.push({ n, el, r: s.c });
        if (!s.scroll) { const r = R(n.getBoundingClientRect()); if (r.r - rb.r > T || rb.l - r.l > T) out.push({ k: "spills out", a: say(n), at: at(n) + "  box: " + at(root) }); } }
    }
    items.sort((a, b) => a.r.t - b.r.t);
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length && items[j].r.t < items[i].r.b; j++) {
      const a = items[i], b = items[j]; if (a.n === b.n || a.n.contains(b.n) || b.n.contains(a.n)) continue;
      if (a.el.closest("label.doc,label.switch") && a.el.closest("label") === b.el.closest("label") && (a.n.type === "checkbox" || b.n.type === "checkbox")) { /* still compared below */ }
      const c = cut(a.r, b.r); if (c.r - c.l > T && c.b - c.t > T + (a.text && b.text ? .5 : 0)) out.push({ k: "overlaps", a: say(a.n), b: say(b.n), at: at(a.n) + "  |  " + at(b.n) });
    }
  }
  return out;
}

/* ---------- every screen ---------- */
const click = (p, s, i = 0) => p.evaluate(([s, i]) => { const e = document.querySelectorAll(s)[i]; if (!e) throw new Error("no " + s); e.click(); }, [s, i]);
const open = (p, k, id) => p.evaluate(([k, id]) => { const i = document.createElement("i"); i.dataset[k] = id; document.body.append(i); i.click(); i.remove(); }, [k, id]);
const tab = (p, v) => click(p, `.tab[data-v="${v}"]`);
const set = (p, s, v, ev = "change") => p.evaluate(([s, v, ev]) => { const e = document.querySelector(s); if (!e) throw new Error("no " + s); if (e.type === "checkbox") e.checked = v; else e.value = v; e.dispatchEvent(new Event(ev, { bubbles: true })); }, [s, v, ev]);
const until = (p, s) => p.waitForSelector(s, { state: "attached", timeout: 4000 });
const shut = p => p.evaluate(() => { const s = document.querySelector("#callBox [data-skip]"); if (s) s.click(); const b = document.querySelector("#callBox [data-back]"); if (b) { b.click(); document.querySelector("#callBox [data-skip]").click(); } const x = document.querySelector("#sheet.on .x"); if (x) x.click(); document.querySelector("#menuList").hidden = true; document.querySelector("#toast").classList.remove("on"); });
const details = p => p.evaluate(() => document.querySelectorAll("#sheet details, .view:not([hidden]) details").forEach(d => { d.open = true; }));
const CSV = "First name,Last name,Email,Phone\nMaria-Alessandra,Vandenberghe-Christodoulopoulos,maria.alessandra.vandenberghe@longcompanyname.example.com,416-555-0101\nAisha,Okafor,aisha.okafor@example.com,416-555-0102\nCher,,,\n";
const S = [
  ["today, everything open", async p => { await tab(p, "today"); await details(p); }],
  ["today, show all", async p => { await click(p, "[data-todayall]"); }],
  ["today, everything closed", async p => { await p.evaluate(() => document.querySelectorAll(".fold").forEach(d => { d.open = false; })); }],
  ["pipeline", async p => { await tab(p, "pipeline"); }],
  ["pipeline, one stage", async p => { await click(p, '[data-pipe="Contacted"]'); }],
  ["pipeline, all parked", async p => { await click(p, '#pipeSubs [data-sub="cold"]'); }],
  ["pipeline, status with long name", async p => { await click(p, '#pipeSubs [data-sub="Do not contact"]'); }],
  ["pipeline, new leads", async p => { await click(p, '[data-stagechip="New lead"]'); await click(p, "#pipeBack"); }],
  ["deals", async p => { await tab(p, "deals"); }],
  ["deals, past", async p => { await click(p, '[data-df="Past deals"]'); }],
  ["ad leads", async p => { await tab(p, "meta"); }],
  ["ad leads, removing", async p => { await click(p, "[data-mdel]"); await click(p, "[data-mdel]", 2); }],
  ["add an ad lead", async p => { await click(p, "#mAdd"); }],
  ["contacts", async p => { await tab(p, "contacts"); }],
  ["contacts, no one", async p => { await set(p, "#q", "zzzz", "input"); }],
  ["partners", async p => { await set(p, "#q", "", "input"); await tab(p, "partners"); }],
  ["import", async p => { await click(p, "#mImport"); }],
  ["import, read", async p => { await set(p, "#paste", CSV); await click(p, "#readPaste"); }],
  ["menu", async p => { await tab(p, "contacts"); await click(p, "#menuBtn"); }],
  ["new contact, already there", async p => { await click(p, "#addBtn"); await set(p, "#n-first", "Aisha"); await set(p, "#n-email", "aisha.okafor@example.com"); await click(p, "#newF [type=submit]"); }],
  ["contact, everything filled in", async p => { await open(p, "open", "c1"); await details(p); await click(p, "[data-logall]"); await details(p); await click(p, "[data-del]"); }],
  ["contact, address suggestions", async p => { await p.focus("#e-addr"); await set(p, "#e-addr", "1200 Exam", "input"); await until(p, ".addr-list:not([hidden]) button"); }],
  ["contact, one name only", async p => { await open(p, "open", "c2"); await details(p); }],
  ["contact, no name", async p => { await open(p, "open", "c6"); await details(p); }],
  ["contact, tenant", async p => { await open(p, "open", "c8"); await details(p); }],
  ["contact, past client", async p => { await open(p, "open", "c9"); await details(p); }],
  ["contact, long single name", async p => { await open(p, "open", "c10"); await details(p); }],
  ["contact, from an ad", async p => { await open(p, "open", "in-m1001"); await details(p); }],
  ["call, over a card", async p => { await click(p, '#sheet [data-act-log="call"]'); }],
  ["call, over today", async p => { await tab(p, "today"); await open(p, "call", "c1"); }],
  ["call, talked", async p => { await click(p, '#callBox [data-o="talked"]'); await click(p, '#callBox [data-n="date"]'); }],
  ["done, what happened", async p => { await open(p, "done", "c1"); }],
  ["done, texted", async p => { await click(p, '#callBox [data-how="text"]'); }],
  ["book next", async p => { await open(p, "setnext", "c10"); }],
  ["new deal", async p => { await tab(p, "deals"); await click(p, '[data-act="new-deal"]'); }],
  ["deal, both sides", async p => { await open(p, "deal", "d1"); await click(p, "[data-del]"); await click(p, "[data-rmfile]"); }],
  ["deal, other steps", async p => { await open(p, "deal", "d1"); await set(p, "#d-kind", "com-sale"); await set(p, "#d-rep", "2"); }],
  ["deal, nothing filled in", async p => { await open(p, "deal", "d4"); }],
  ["deal, closed", async p => { await open(p, "deal", "d3"); }],
  ["deal, long street", async p => { await open(p, "deal", "d5"); }],
  ["partner", async p => { await tab(p, "partners"); await open(p, "partner", "x"); await click(p, "[data-partner]"); await click(p, "[data-del]"); }],
  ["partner, new", async p => { await shut(p); await click(p, "[data-newpartner]"); }],
  ["new leads settings", async p => { await click(p, "#mAuto"); await until(p, "#au-sub"); }],
  ["connections, needs a look", async p => { await click(p, "#mConn"); await until(p, "#metaBox .inbox-h"); await details(p); await click(p, "#showScript"); }],
  ["connections, not connected", async (p, st) => { st.meta = { on: false }; await click(p, "#mConn"); await until(p, "#metaBox #mlForm"); await details(p); st.meta = metaOn; }],
  ["lead sources report", async p => { await click(p, "#mReport"); }],
  ["customize", async p => { await click(p, "#mCustom"); await click(p, "[data-pdel]"); }],
  ["customize, own lists", async p => { await click(p, '[data-mv="mid:0:1"]'); await click(p, '[data-rm="mid:0"]'); }],
  ["security, off", async p => { await click(p, "#mSecure"); await until(p, "[data-start]"); await click(p, "[data-restore]"); }],
  ["security, setting up", async p => { await click(p, "[data-start]"); await until(p, "#f-confirm"); }],
  ["security, recovery codes", async (p, st) => { st.fa = { on: true, since: "2026-12-01T00:00:00Z", recoveryLeft: 10 }; await set(p, "#f-confirm", "123456"); await click(p, "[data-confirm]"); await until(p, ".recov"); await click(p, "[data-off]"); st.fa = { on: false }; }],
  ["short message", async p => { await shut(p); await tab(p, "contacts"); await p.evaluate(() => { const t = document.querySelector("#toast"); t.textContent = "Agreement of Purchase and Sale, 1200 Example Boulevard North, final signed copy (3).pdf attached and Agreement (Residential) ticked"; t.classList.add("on"); document.querySelector("#saveState").textContent = "Not saved. Check your connection."; }); }],
];
// Tapping another screen keeps the sheet open, so close what the last step left behind unless the step builds on it.
const KEEP = /show all|closed$|removing|one stage|parked$|long name$|new leads$|past$|no one$|import, read|suggestions|over a card|talked|texted|other steps|own lists|setting up|recovery/;

const MAIN = [["today", p => tab(p, "today")], ["pipeline", p => tab(p, "pipeline")], ["deals", p => tab(p, "deals")], ["ad leads", p => tab(p, "meta")], ["contacts", p => tab(p, "contacts")], ["partners", p => tab(p, "partners")], ["contact card", p => open(p, "open", "c1")], ["deal card", p => open(p, "deal", "d1")]];
// The main screens at every width from 320 to 1500 in steps of 10, for the sizes a dragged window can have.
async function between(browser, [name, step]) {
  const st = { book: book(), inbox: [], meta: metaOn, fa: { on: false }, warn: true }, found = [], ws = Array.from({ length: 119 }, (_, i) => 320 + i * 10);
  const ctx = await browser.newContext({ viewport: { width: 320, height: 9000 }, reducedMotion: "reduce" }); await wire(ctx, st);
  const p = await ctx.newPage(); await p.goto(SITE + "/crm/", { waitUntil: "load" }); await set(p, "#pin", "0"); await click(p, "#pinBtn"); await until(p, "#v-today > *"); await step(p); await p.evaluate(() => document.fonts.ready);
  for (const width of ws) { await p.setViewportSize({ width, height: 9000 }); (await p.evaluate(scan)).forEach(x => found.push({ width, found: [{ ...x, name }] })); }
  await ctx.close(); found.ran = ws.length; return found;
}
async function run(browser, width) {
  const phone = width <= 560, found = [], ran = [];
  const st = { book: book(), inbox, meta: metaOn, fa: { on: false, recoveryLeft: 0 }, warn: true };
  const ctx = await browser.newContext({ viewport: { width, height: HEIGHT || 9000 }, reducedMotion: "reduce", hasTouch: phone, isMobile: phone, colorScheme: DARK ? "dark" : "light", deviceScaleFactor: SHOTS ? (phone ? 2 : 1) : 1 });
  await wire(ctx, st);
  const p = await ctx.newPage(), errs = []; p.on("pageerror", e => errs.push(e.message));
  const shot = async name => { if (!SHOTS) return; const el = await p.$("#sheet.on") || await p.$("body"); const f = `${SHOTS}/${width}-${name.replace(/\W+/g, "-")}.png`;
    if (HEIGHT) return void await p.screenshot({ path: f });
    const h = await p.evaluate(() => { const s = document.querySelector("#sheet.on"); return Math.ceil(s ? [...s.children].reduce((m, c) => Math.max(m, c.getBoundingClientRect().bottom), 0) + 30 : document.querySelector("#app").getBoundingClientRect().bottom + 110); });
    await p.screenshot({ path: f, clip: { x: 0, y: 0, width, height: Math.min(Math.max(h, 700), 9000) } }); };
  const check = async (name, step) => {
    if (ONLY && !ONLY.test(name) && !step.always) { try { await step(p, st); } catch (e) {} return; }
    try { await step(p, st); } catch (e) { found.push({ k: "could not open", a: e.message.split("\n")[0], at: "", name }); return; }
    ran.push(name); (await p.evaluate(scan)).forEach(x => found.push({ ...x, name })); await shot(name);
  };
  const start = async () => { await p.goto(SITE + "/crm/", { waitUntil: "load" }); await p.evaluate(() => document.fonts.ready); };
  const signIn = async () => { await set(p, "#pin", "0"); await click(p, "#pinBtn"); await p.waitForFunction(() => !document.querySelector("#app").hidden && document.querySelector(".view:not([hidden]) > *"), null, { timeout: 6000 }).catch(async () => { throw new Error("The book didn't open: " + await p.textContent("#pinErr") + " " + errs.join("; ")); }); };
  await start();
  await check("sign in", async () => { await p.evaluate(() => { document.querySelector("#code").hidden = false; document.querySelector("#pinErr").textContent = "That's not it. After 8 tries the client book locks for 15 minutes."; }); });
  await start(); await signIn();
  for (const [name, step] of S) { if (!KEEP.test(name)) await shut(p); await check(name, step); }
  // The same main screens with changed lists (long stage and source names), then an empty book.
  for (const kind of ["custom", "empty"]) { st.book = book(kind); st.inbox = []; st.warn = false; await start(); await signIn();
    for (const v of ["today", "pipeline", "deals", "meta", "contacts", "partners"]) await check(kind + " book, " + v, async () => { await tab(p, v); await details(p); });
    if (kind === "custom") await check("custom book, contact", async () => { await open(p, "open", "c1"); await details(p); }); }
  errs.forEach(e => found.push({ k: "script error", a: e, at: "", name: "page" }));
  await ctx.close();
  return { width, ran: ran.length, found };
}

if (SHOTS) await mkdir(SHOTS, { recursive: true });
const browser = await chromium.launch({ ignoreDefaultArgs: ["--hide-scrollbars"] }), res = [], quick = arg("widths", "") || ONLY;
let looked = 0;
const jobs = [...WIDTHS.map(w => async () => { const r = await run(browser, w); looked += r.ran; res.push(r); }), ...(quick ? [] : MAIN.map(m => async () => { const f = await between(browser, m); looked += f.ran; res.push(...f); }))];
await Promise.all(Array.from({ length: 4 }, async () => { while (jobs.length) await jobs.shift()(); }));
await browser.close();
// One line per problem, with the widths it shows up at.
const all = new Map();
for (const { width, found } of res) for (const x of found) { const k = [x.k, x.at.replace(/#\S+/g, "")].join("|"); const g = all.get(k) || { ...x, widths: new Set(), names: new Set(), n: 0 }; g.widths.add(width); g.names.add(x.name); g.n++; all.set(k, g); }
for (const g of [...all.values()].sort((a, b) => a.k.localeCompare(b.k) || b.n - a.n)) console.log(`${g.k.toUpperCase()} at ${[...g.widths].sort((a, b) => a - b).join(", ")}  [${[...g.names].slice(0, 3).join("; ")}${g.names.size > 3 ? " +" + (g.names.size - 3) : ""}]\n   "${g.a}"${g.b ? ` and "${g.b}"` : ""}\n   ${g.at}`);
console.log(`\n${looked} screens looked at (${S.length + 14} at each of ${WIDTHS.length} widths${quick ? "" : ", and the main ones at every width between 320 and 1500"}): ${all.size ? all.size + " kinds of problem" : "nothing overlaps"}`);
process.exit(all.size ? 1 : 0);
