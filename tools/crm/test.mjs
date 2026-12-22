// node --test tools/crm/test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { serve } from "./server.mjs";
import { buildReply, sendPush, savePhone } from "../../netlify/functions/crm-auto.mjs";
import "../../assets/crm-merge.js";
import "../../assets/crm-phone.js";
const { merge, into } = globalThis.CRMMerge;

test("phones: one format, however the number is typed", () => {
  const { format, inText, typing, digits } = globalThis.CRMPhone;
  for (const s of ["4165550123", "416-555-0123", "416.555.0123", "(416)555-0123", "+1 416 555 0123", "1-416-555-0123", "+14165550123", "\u202a(416) 555-0123\u202c", "(416) 555 - 0123"]) assert.equal(format(s), "(416) 555 - 0123", s);
  assert.equal(format("905-555-0123 x12"), "(905) 555 - 0123 ext. 12"); assert.equal(format(format("905-555-0123 x12")), "(905) 555 - 0123 ext. 12");
  assert.equal(format("416-555-0123 / 647 555 0188 (cell)"), "(416) 555 - 0123 / (647) 555 - 0188 (cell)");
  assert.equal(format("555-0123"), "555 - 0123");
  for (const s of ["", "+44 207 946 0958", "+355 69 555 0123", "416-555", "none", "911"]) assert.equal(format(s), s);
  assert.equal(inText("Jane Lee, 416-555-0123, jane@example.com"), "Jane Lee, (416) 555 - 0123, jane@example.com");
  assert.equal(inText("Call 6475550123 after 5"), "Call (647) 555 - 0123 after 5");
  for (const s of ["MLS W12345678, $1,250,000", "Ref 2005550123", "https://wa.me/14165550123", "4165550123@example.com", "UK +44 207 946 0958", "2026-12-22 at 416 Main"]) assert.equal(inText(s), s);
  let v = ""; for (const k of "4165550123") v = typing(v + k); assert.equal(v, "(416) 555 - 0123");
  assert.equal(typing("(416) 555 - 0123 "), "(416) 555 - 0123 "); assert.equal(typing("+44 20"), "+44 20"); assert.equal(typing("1"), "1");
  assert.equal(digits("(416) 555 - 0123 ext. 12"), "14165550123"); assert.equal(digits("416-555-0123"), "14165550123");
});
const book = () => ({ contacts: [{ id: "a", first: "Ann", phone: "1", tags: ["x"], log: [{ id: "1", t: "2026-01-01", x: "old" }] }, { id: "b", first: "Bob" }], deals: [], settings: { lists: { mid: ["Showing", "Offer"] } } });
const edit = f => { const b = book(); f(b); return b; };

test("changes to different clients are both kept", () => {
  const r = merge(book(), edit(b => { b.contacts[0].phone = "2"; }), edit(b => { b.contacts[1].first = "Rob"; b.contacts.push({ id: "c" }); }));
  assert.equal(r.contacts[0].phone, "2"); assert.equal(r.contacts[1].first, "Rob"); assert.equal(r.contacts.length, 3);
});
test("same client: fields, tags and notes combine, newest note first; same field keeps mine", () => {
  const r = merge(book(), edit(b => { const c = b.contacts[0]; c.phone = "2"; c.first = "Mine"; c.tags.push("m"); c.log.unshift({ id: "2", t: "2026-01-02" }); }),
    edit(b => { const c = b.contacts[0]; c.email = "e"; c.first = "Theirs"; c.tags = ["t"]; c.log.unshift({ id: "3", t: "2026-01-03" }); })).contacts[0];
  assert.deepEqual([r.phone, r.email, r.first, r.tags, r.log.map(l => l.id)], ["2", "e", "Mine", ["m", "t"], ["3", "2", "1"]]);
});
test("a removed client stays removed unless the other device changed them", () => {
  const gone = edit(b => { b.contacts.shift(); });
  assert.equal(merge(book(), gone, edit(b => { b.contacts[1].first = "Rob"; })).contacts.length, 1);
  assert.equal(merge(book(), edit(b => { b.contacts[1].first = "Rob"; }), gone).contacts.length, 1);
  assert.equal(merge(book(), gone, edit(b => { b.contacts[0].phone = "9"; })).contacts.length, 2);
});
test("ordered settings are taken whole, and nothing changed means nothing changes", () => {
  assert.deepEqual(merge(book(), edit(b => { b.settings.lists.mid = ["Offer", "Showing"]; }), edit(b => { b.settings.lists.mid.push("New"); })).settings.lists.mid, ["Offer", "Showing"]);
  assert.deepEqual(merge(book(), book(), book()), book());
});
test("into() updates the objects already on screen", () => {
  const live = book(), a = live.contacts[0], log = a.log;
  into(live, edit(b => { b.contacts[0].phone = "7"; b.contacts[0].log.unshift({ id: "9", t: "z" }); b.contacts.reverse(); }));
  assert.equal(live.contacts[1], a); assert.equal(a.phone, "7"); assert.equal(a.log, log); assert.equal(log.length, 2);
});
test("automatic reply: only when on, once a week, never to people who said stop, no form text in it", () => {
  const db = { settings: { auto: { reply: true } }, contacts: [{ email: "Stop@x.com", tags: ["Do not contact"] }] }, st = {}, lead = { kind: "contact", first: "Zoë", email: "z@x.com" };
  assert.equal(buildReply(lead, { settings: {} }, {}), null);
  const r = buildReply(lead, db, st); assert.match(r.body, /^Hi Zoë,/); assert.match(r.body, /Royal LePage Pinnacle/);
  assert.equal(buildReply(lead, db, st), null);
  assert.ok(buildReply(lead, db, st, new Date(Date.now() + 8 * 864e5)));
  assert.equal(buildReply({ ...lead, email: "stop@x.com" }, db, st), null);
  assert.equal(buildReply({ ...lead, email: "a@x.com, b@x.com" }, db, st), null);
  assert.match(buildReply({ ...lead, email: "q@x.com", first: "http://spam.example" }, db, st).body, /^Hi there,/);
  const many = {}; let n = 0; for (let i = 0; i < 60; i++) if (buildReply({ ...lead, email: `p${i}@x.com` }, db, many)) n++; assert.equal(n, 25);
});
test("server: sign-in, leads, replies, conflicts, phones", async () => {
  const { url, stop } = await serve(), key = { "x-crm-key": "test-key" };
  try {
    const call = async (p, o = {}) => { const r = await fetch(url + "/api/crm/" + p, { ...o, body: o.body && JSON.stringify(o.body), headers: { "content-type": "application/json", "x-crm-session": pass, ...o.headers } }); return { s: r.status, b: await r.json().catch(() => ({})), h: r.headers }; };
    let pass = "";
    assert.equal((await call("data")).s, 401); assert.equal((await call("push")).s, 401);
    assert.equal((await call("login", { method: "POST", body: { pin: "0000" } })).s, 401);
    pass = (await call("login", { method: "POST", body: { pin: "1234" } })).b.token;
    // Only the pass in the page opens the book: a cookie from an earlier sign-in, or no pass at all, doesn't.
    const { makeToken, store: files } = await import("../../netlify/functions/crm-lib.mjs");
    assert.equal((await call("data", { headers: { "x-crm-session": "", cookie: "crm_session=" + pass } })).s, 401);
    assert.equal((await call("data", { headers: { "x-crm-session": makeToken(60) } })).s, 401);
    assert.equal((await call("data", { headers: { "x-crm-session": makeToken(-1, "app") } })).s, 401);
    // A document link opens that one document, and nothing else.
    await files().set("files/d1/f1", "hello", { metadata: { name: "a.txt", type: "text/plain" } });
    assert.equal((await fetch(url + "/api/crm/files/d1/f1")).status, 401); assert.equal((await fetch(url + "/api/crm/files/d1/f1/link", { method: "POST" })).status, 401);
    const link = (await call("files/d1/f1/link", { method: "POST" })).b.url, t = link.split("?t=")[1];
    assert.equal(await (await fetch(url + link)).text(), "hello");
    for (const [p, o] of [["files/d1/f2?t=" + t], ["data?t=" + t], ["files/d1/f1?t=" + t, { method: "DELETE" }], ["files/d1/f1/link?t=" + t, { method: "POST" }]]) assert.equal((await fetch(url + "/api/crm/" + p, o)).status, 401);
    assert.equal((await call("data", { headers: { "x-crm-session": t } })).s, 401);
    const db = { contacts: [], deals: [], meta: [], settings: { auto: { reply: true } } };
    let r = await call("data", { method: "PUT", body: { db, etag: null, ack: [] } }); assert.deepEqual([r.s, r.b.etag], [200, "1"]);
    // two saves at the very same moment: exactly one wins, the other is told to combine
    const two = await Promise.all([1, 2, 3].map(n => call("data", { method: "PUT", body: { db: { ...db, n }, etag: "1", ack: [] } })));
    assert.deepEqual(two.map(x => x.s).sort(), [200, 409, 409]);
    await call("lead", { method: "POST", headers: key, body: { full_name: "Mei Lin", email: "mei@x.com" } });
    assert.equal((await call("hook/alerts")).s, 401);
    r = await call("hook/alerts", { headers: { ...key, "x-script": "3" } }); assert.equal(r.b.items[0].reply.to, "mei@x.com");
    await call("lead", { method: "POST", headers: key, body: { full_name: "Old Script", email: "old@x.com" } });
    r = await call("hook/alerts", { headers: key }); assert.equal(r.b.items[0].reply, undefined);
    await call("hook/replied", { method: "POST", headers: key, body: { lead: "1", email: "mei@x.com", subject: "S" } });
    assert.deepEqual((await call("data")).b.inbox.map(i => i.kind).sort(), ["meta", "meta", "reply"]);
    const k = (await call("push")).b.key; assert.equal(k, (await call("push")).b.key); assert.ok(k.length > 80);
    const sub = { endpoint: "https://web.push.apple.com/abc", keys: { p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM", auth: "tBHItJI5svbpez7KI4CCXg" } };
    assert.equal((await call("push/on", { method: "POST", body: { subscription: { ...sub, endpoint: "https://evil.example/x" } } })).s, 400);
    assert.equal((await call("push/on", { method: "POST", body: { subscription: sub } })).s, 200);
    const { store } = await import("../../netlify/functions/crm-lib.mjs"), sent = [];
    assert.equal(await sendPush(store(), { title: "Hi" }, async (s, m, o) => { sent.push([s.endpoint, m, o]); }), 1); assert.equal(sent[0][0], sub.endpoint);
    const webpush = await import("web-push"); assert.ok(webpush.generateRequestDetails(sub, sent[0][1], sent[0][2]).headers.Authorization);
    assert.equal(await sendPush(store(), {}, async () => { throw Object.assign(new Error("gone"), { statusCode: 410 }); }), 0);
    assert.equal(await sendPush(store(), {}, async () => {}), 0); // that phone was forgotten
  } finally { await stop(); }
});
