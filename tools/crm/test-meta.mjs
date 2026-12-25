// The Facebook and Instagram lead form connection, against a pretend Meta: node --test tools/crm/test-meta.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { serve } from "./server.mjs";
import { fakeMeta, lead, at, TOKEN, PAGE_TOKEN, SECRET } from "./fake-meta.mjs";
import { toLead } from "../../netlify/functions/crm-meta.mjs";

const { url, stop } = await serve(), meta = fakeMeta(), key = { "x-crm-key": "test-key" };
let pass = "";
const call = async (p, body, headers = {}) => { const r = await fetch(url + "/api/crm/" + p, { method: body ? "POST" : "GET", body: body && JSON.stringify(body), headers: { "x-crm-session": pass, ...headers } }); return { s: r.status, b: await r.json().catch(() => ({})) }; };
const alerts = async () => (await call("hook/alerts", null, { ...key, "x-script": "3" })).b.items;
const inbox = async () => (await call("data")).b.inbox.filter(i => i.kind === "meta");
test.after(async () => { meta.stop(); await stop(); });

test("signed out: nothing about the connection opens, and the 5-minute check works without one", async () => {
  for (const p of ["meta", "data"]) assert.equal((await call(p)).s, 401);
  for (const p of ["meta/connect", "meta/check", "meta/off"]) assert.equal((await call(p, {})).s, 401);
  assert.equal((await fetch(url + "/api/crm/meta-webhook?hub.mode=subscribe&hub.challenge=1&hub.verify_token=")).status, 404);
  assert.deepEqual(await alerts(), []);
  pass = (await call("login", { pin: "1234" })).b.token;
  assert.deepEqual((await call("meta")).b, { on: false });
  await fetch(url + "/api/crm/data", { method: "PUT", headers: { "x-crm-session": pass }, body: JSON.stringify({ db: { contacts: [], deals: [], meta: [], settings: { auto: { reply: true } } }, etag: null }) });
});
test("a wrong key, a missing permission or an unshared page says what to do, and saves nothing", async () => {
  assert.match((await call("meta/connect", { token: "hello" })).b.error, /starts with EAA/);
  assert.match((await call("meta/connect", { token: "EAA" + "x".repeat(60) })).b.error, /no longer accepts the key/);
  assert.match((await call("meta/connect", { token: TOKEN, secret: "f".repeat(32) })).b.error, /secret doesn't match/);
  const was = meta.scopes; meta.scopes = was.filter(x => x !== "leads_retrieval");
  assert.match((await call("meta/connect", { token: TOKEN })).b.error, /tick: leads_retrieval/); meta.scopes = was;
  const pages = meta.pages; meta.pages = [];
  assert.match((await call("meta/connect", { token: TOKEN })).b.error, /can't see any of your Facebook pages/);
  meta.pages = [...pages, { id: "101", name: "Other page", access_token: PAGE_TOKEN }];
  assert.deepEqual((await call("meta/connect", { token: TOKEN })).b.pages.map(p => p.name), ["Peel Home Information", "Other page"]); meta.pages = pages;
  assert.deepEqual((await call("meta")).b, { on: false });
});
test("connecting brings over earlier leads from every copy of the form, quietly and with their own dates", async () => {
  meta.leads = [lead(1, 30, "Ana Silva"), lead(2, 3 * 1440, "Ben Osei", { form_id: "f1" })];
  const r = await call("meta/connect", { token: TOKEN }); assert.equal(r.s, 200); assert.equal(r.b.added, 2);
  const got = await inbox(), ana = got.find(l => l.first === "Ana"), ben = got.find(l => l.first === "Ben");
  assert.deepEqual([ana.ad, ana.campaign, ana.adset, ana.platform, ana.form], ["South Banks story 1", "South Banks Phase 3 Leads", "GTA buyers", "Instagram", "South Banks Phase 3 Story Dec 2026"]);
  assert.deepEqual(ana.answers, { "How many bedrooms are you looking for?": "3 bedrooms", "Are you working with a realtor?": "No", "Consent box": "Ticked" });
  assert.deepEqual(ana.ticks, [{ text: "Yes, stay in touch with me about new homes", yes: true, pre: false }]);
  assert.ok(Math.abs(new Date(ben.received) - (Date.now() - 3 * 864e5)) < 5000);
  const a = await alerts(); assert.deepEqual(a.map(x => x.first), ["Ana"]); assert.equal(a[0].reply.to, "ana.silva@example.com"); // only the one from today
  const all = JSON.stringify([(await call("meta")).b, (await call("data")).b, (await call("setup")).b, r.b]);
  for (const x of [TOKEN, PAGE_TOKEN, SECRET]) assert.ok(!all.includes(x)); // the key never comes back out
});
test("the 5-minute check adds each new lead once and mostly makes one small request", async () => {
  assert.deepEqual(await alerts(), []);
  meta.calls.length = 0; await alerts(); assert.deepEqual(meta.calls, ["GET 100/leadgen_forms"]);
  meta.leads.push(lead(3, 1, "Cam Diaz"));
  const two = await Promise.all([alerts(), alerts(), call("meta/check", { all: true })]);
  const later = await alerts();
  assert.equal([...two[0], ...two[1], ...later].filter(l => l.first === "Cam").length, 1);
  assert.equal((await inbox()).length, 3);
});
test("skipped questions, short answers and test leads", () => {
  const f = meta.forms[0], d = (...x) => x.map(([name, ...values]) => ({ name, values }));
  let l = toLead({ id: "9", ad_id: "1", field_data: d(["full_name", "Dee"], ["how_many_bedrooms?", ""], ["realtor"], ["email", "dee@example.com"]) }, f);
  assert.deepEqual([l.first, l.last, l.phone, l.answers], ["Dee", "", "", {}]);
  assert.deepEqual(toLead({ id: "9" }).answers, {});
  assert.deepEqual(toLead({ id: "9", field_data: d(["how_many_bedrooms?", "2_bedrooms_+_den"]) }).answers, { "How many bedrooms?": "2 bedrooms + den" }); // the form couldn't be read
  l = toLead({ id: "9", field_data: d(["full_name", "<test lead: dummy data for full_name>"], ["email", "test@fb.com"], ["phone_number", "<test lead: dummy data for phone_number>"]) }, f);
  assert.deepEqual([l.first, l.last, l.phone, !!l.answers["Test lead"]], ["Test", "lead", "", true]);
  l = toLead({ id: "9", field_data: d(["full_name", "<b>Eve</b> O'Neil"]) }, f); assert.deepEqual([l.first, /[<>]/.test(l.last)], ["b", false]);
  l = toLead({ id: "9", custom_disclaimer_responses: [{ checkbox_key: "x", is_checked: "" }] }, f); assert.deepEqual([l.answers, l.ticks[0].yes, l.organic], [{ "Consent box": "Not ticked" }, false, true]);
});
test("leads within seconds: Meta can only reach it with the right signature, and nothing arrives twice", async () => {
  assert.equal((await call("meta/connect", { secret: SECRET })).s, 200); // the key was already saved
  assert.ok(meta.subscribed); assert.equal(meta.hook, url + "/api/crm/meta-webhook");
  const l = lead(4, 0, "Finn Roy"); meta.leads.push(l);
  assert.equal((await meta.tell(meta.hook, l, { secret: "x" })).status, 403);
  assert.equal((await fetch(meta.hook, { method: "POST", body: "{}" })).status, 403);
  assert.equal((await fetch(meta.hook + "?hub.mode=subscribe&hub.challenge=1&hub.verify_token=no")).status, 403);
  assert.equal((await inbox()).length, 3);
  assert.equal((await meta.tell(meta.hook, l)).status, 200); assert.equal((await meta.tell(meta.hook, l)).status, 200);
  const got = (await inbox()).filter(x => x.first === "Finn"); assert.equal(got.length, 1); assert.equal(got[0].ad, "South Banks story 1"); assert.equal(got[0].answers["How many bedrooms are you looking for?"], "3 bedrooms");
  assert.deepEqual((await alerts()).map(x => x.first), ["Finn"]);
  assert.equal((await meta.tell(meta.hook, { id: "444444444444", form_id: "1" })).status, 200); // the sample Meta's test button sends
  meta.down = true; assert.equal((await meta.tell(meta.hook, lead(5, 0, "Gus Lee"))).status, 500); meta.down = false; // Meta tries again
});
test("a lead still comes in when Meta won't share the ad's name", async () => {
  meta.noAdNames = true; meta.leads.push(lead(6, 1, "Hope Tran"));
  assert.equal((await alerts())[0].ad, "Ad 120001"); assert.equal((await call("meta")).b.adNames, false); meta.noAdNames = false;
});
test("when the key stops working the book says so, and a new key catches up on what was missed", async () => {
  meta.revoked = true; meta.leads.push(lead(7, 1, "Ivy Park"));
  assert.deepEqual(await alerts(), []);
  assert.match((await call("data")).b.meta.warn, /Make a new one/);
  meta.revoked = false;
  assert.equal((await call("meta/connect", { token: TOKEN })).b.added, 1);
  assert.equal((await call("data")).b.meta.warn, "");
  meta.down = true; await alerts(); assert.equal((await call("data")).b.meta.warn, ""); meta.down = false; // a blip isn't worth a warning
});
test("many earlier leads come over a page at a time", async () => {
  meta.pageSize = 7; for (let i = 0; i < 40; i++) meta.leads.push(lead(1000 + i, 2000 + i, "Many P" + i));
  assert.equal((await call("meta/check", { all: true })).b.added, 0); // older than the last check: already covered
  await call("meta/off", {}); assert.equal(meta.subscribed, false); assert.deepEqual((await call("meta")).b, { on: false });
  const { store } = await import("../../netlify/functions/crm-lib.mjs"); await store().delete("meta/state");
  assert.equal((await call("meta/connect", { token: TOKEN })).b.added, 40);
  assert.equal(new Set((await inbox()).map(l => l.id)).size, (await inbox()).length);
});
