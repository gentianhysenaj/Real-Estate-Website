// A pretend Meta for testing the lead form connection. Answers in the shapes Meta documents; nothing reaches the real one.
import { createHmac } from "node:crypto";

export const TOKEN = "EAA" + "k".repeat(60), PAGE_TOKEN = "EAA" + "p".repeat(60), SECRET = "0123456789abcdef0123456789abcdef";
export const at = min => new Date(Date.now() - min * 6e4).toISOString().replace(/\.\d+Z$/, "+0000");
const Q = [{ key: "how_many_bedrooms?", label: "How many bedrooms are you looking for?", type: "CUSTOM", options: [{ key: "2_bedrooms", value: "2 bedrooms" }, { key: "3_bedrooms", value: "3 bedrooms" }] },
  { key: "realtor", label: "Are you working with a realtor?", type: "CUSTOM", options: [{ key: "yes", value: "Yes" }, { key: "no", value: "No" }] },
  { key: "full_name", label: "Full name", type: "FULL_NAME" }, { key: "email", label: "Email", type: "EMAIL" }, { key: "phone_number", label: "Phone number", type: "PHONE" }];
export const lead = (id, min, name, o = {}) => ({ id: String(id), created_time: at(min), form_id: "f2", ad_id: "120001", ad_name: "South Banks story 1", adset_name: "GTA buyers", campaign_name: "South Banks Phase 3 Leads", platform: "ig",
  field_data: [["how_many_bedrooms?", "3_bedrooms"], ["realtor", "no"], ["full_name", name], ["email", name.toLowerCase().replace(/\W+/g, ".") + "@example.com"], ["phone_number", "+1416555" + String(id).slice(-4).padStart(4, "0")]].map(([n, v]) => ({ name: n, values: [v] })),
  custom_disclaimer_responses: [{ checkbox_key: "stay", is_checked: "1" }], ...o });

export function fakeMeta() {
  const m = { calls: [], down: false, revoked: false, noAdNames: false, scopes: ["leads_retrieval", "ads_read", "ads_management", "pages_show_list", "pages_read_engagement", "pages_manage_ads", "pages_manage_metadata"],
    pages: [{ id: "100", name: "Peel Home Information", access_token: PAGE_TOKEN }], hook: null, subscribed: false, pageSize: 100,
    // two saved copies with the same name, like the real page has
    forms: [{ id: "f1", name: "South Banks Phase 3 Story Dec 2026", status: "ACTIVE", questions: Q }, { id: "f2", name: "South Banks Phase 3 Story Dec 2026", status: "ACTIVE", questions: Q }], leads: [] };
  const err = (code, message, status = 400) => { throw { status, body: { error: { code, message } } }; };
  async function answer(path, q, method) {
    if (m.down) throw new Error("offline");
    const t = q.get("access_token"), proof = q.get("appsecret_proof"), f = q.get("fields") || "";
    if (proof && proof !== createHmac("sha256", SECRET).update(t).digest("hex")) err(100, "Invalid appsecret_proof provided in the API argument");
    if (path === "555/subscriptions" && method === "POST") {
      if (t !== "555|" + SECRET) err(190, "Invalid OAuth access token");
      const r = await m.fetch(q.get("callback_url") + "?hub.mode=subscribe&hub.challenge=98765&hub.verify_token=" + q.get("verify_token"));
      if (await r.text() !== "98765") err(2200, "Callback verification failed");
      m.hook = q.get("callback_url"); return { success: true };
    }
    if (m.revoked || ![TOKEN, PAGE_TOKEN].includes(t)) err(190, "Error validating access token: Session has expired");
    if (path === "debug_token") return { data: { app_id: "555", application: "Gentian Hysenaj CRM", type: "SYSTEM_USER", is_valid: true, expires_at: 0, scopes: m.scopes } };
    if (path === "me") return { id: "900" };
    if (path === "me/accounts") return { data: m.pages };
    if (t !== PAGE_TOKEN && !/^12/.test(path)) err(210, "A page access token is required to request this resource.");
    if (path === "100/subscribed_apps") { m.subscribed = method === "POST"; return { success: true }; }
    if (path === "100/leadgen_forms") return { data: m.forms.map(x => ({ ...x, leads_count: m.leads.filter(l => l.form_id === x.id).length })) };
    const cut = l => { if (m.noAdNames && /ad_name/.test(f)) err(10, "(#10) Permission denied: ads_read"); return Object.fromEntries(Object.entries(l).filter(([k]) => k === "id" || f.split(",").includes(k))); };
    const list = path.match(/^(f\d)\/leads$/);
    if (list) {
      const flt = JSON.parse(q.get("filtering") || "[]")[0], from = Number(q.get("after") || 0);
      const all = m.leads.filter(l => l.form_id === list[1] && (!flt || new Date(l.created_time.replace("+0000", "Z")) / 1000 > flt.value)), page = all.slice(from, from + m.pageSize), more = from + m.pageSize < all.length;
      return { data: page.map(cut), paging: { cursors: { after: String(from + m.pageSize) }, ...(more ? { next: "https://graph.facebook.com/…" } : {}) } };
    }
    if (path === "120001") return m.noAdNames ? err(200, "(#200) Requires ads_read") : { id: path, name: "South Banks story 1", adset: { name: "GTA buyers" }, campaign: { name: "South Banks Phase 3 Leads" } };
    const form = m.forms.find(x => x.id === path); if (form) return /legal_content/.test(f) ? { id: path, legal_content: { custom_disclaimer: { checkboxes: [{ key: "stay", text: "Yes, stay in touch with me about new homes", is_checked_by_default: false }] } } } : form;
    const l = m.leads.find(x => x.id === path); if (l) return cut(l);
    err(100, "Unsupported get request. Object with ID '" + path + "' does not exist");
  }
  const real = globalThis.fetch;
  m.fetch = real;
  globalThis.fetch = async (u, o = {}) => {
    u = String(u.url || u); if (!u.startsWith("https://graph.facebook.com/v26.0/")) return real(u, o);
    const url = new URL(u), q = o.method === "POST" ? new URLSearchParams(String(o.body)) : url.searchParams, path = url.pathname.replace("/v26.0/", "");
    m.calls.push((o.method || "GET") + " " + path);
    try { return Response.json(await answer(path, q, o.method || "GET")); } catch (e) { if (!e.body) throw e; return Response.json(e.body, { status: e.status }); }
  };
  m.stop = () => { globalThis.fetch = real; };
  // Meta telling our address about one lead, signed the way Meta signs it
  m.tell = async (url, l, o = {}) => { const body = JSON.stringify({ object: "page", entry: [{ id: "100", time: 1, changes: [{ field: "leadgen", value: { leadgen_id: l.id, page_id: "100", form_id: l.form_id, ad_id: l.ad_id, created_time: 1 } }] }], ...o.extra });
    return real(url, { method: "POST", body, headers: { "content-type": "application/json", "x-hub-signature-256": "sha256=" + createHmac("sha256", o.secret || SECRET).update(body).digest("hex") } }); };
  return m;
}
