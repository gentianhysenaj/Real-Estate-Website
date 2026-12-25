// New-lead automation for the client book: the automatic reply (sent by the Apps Script from Gentian's Gmail)
// and phone alerts (web push to the phones that turned them on).
import * as webpush from "web-push";
import { createHash } from "node:crypto";

/* ---------- automatic reply ----------
   It only answers the person's own request. Marketing needs consent under Canada's anti-spam law, so keep it out of these. */
export const REPLY_TEXT = {
  search: { subject: "Your listing alert request", body: "Hi {first},\n\nThanks for signing up for listing alerts on my website. I have what you're looking for, and I'll get back to you personally.\n\nIf anything has changed, or you'd like to talk it through, reply to this email or call or text me at (416) 836-9772." },
  contact: { subject: "I got your message", body: "Hi {first},\n\nThanks for reaching out through my website. I got your message and I'll get back to you personally.\n\nIf there's a good time to call you, reply and let me know. You can also call or text me at (416) 836-9772." },
  ad: { subject: "Thanks for your request", body: "Hi {first},\n\nThanks for filling in my form. I got your details and I'll be in touch personally.\n\nIf there's a good time to call you, reply and let me know. You can also call or text me at (416) 836-9772." },
};
export const REPLY_SIGN = "Gentian Hysenaj, REALTOR®\nRoyal LePage Pinnacle Real Estate, Brokerage\n1075 North Service Rd W, Unit 17, Oakville, ON L6M 2G2\n(416) 836-9772\n\nYou're getting this because you contacted me. Reply \"stop\" and I won't email you again.";
const REPEAT_DAYS = 7, DAY_MAX = 25;

const okEmail = e => /^[\w.+'-]+@[\w-]+(\.[\w-]+)+$/.test(e) && e.length <= 160;
// Anyone can type anything into a public form, so only a plain first name is ever put in the email.
const plainName = n => { const f = String(n || "").trim().split(/\s+/)[0]; return /^[\p{L}'’-]{2,20}$/u.test(f) ? f : "there"; };

// The reply for one lead, or null. st remembers who was answered so nobody gets it twice in a week, and caps each day.
export function buildReply(lead, db, st, now = new Date()) {
  const auto = (db && db.settings && db.settings.auto) || {};
  const to = String(lead.email || "").trim().toLowerCase();
  if (!auto.reply || !okEmail(to) || (lead.answers && lead.answers["Test lead"])) return null;
  if (lead.received && now - new Date(lead.received) > 864e5) return null; // too late to say "I just got your message"
  const c = ((db && db.contacts) || []).find(x => String(x.email || "").trim().toLowerCase() === to);
  if (c && ((c.stage === "Contacted" && c.cold === "Do not contact") || (c.tags || []).includes("Do not contact") || (c.consent || {}).type === "unsub")) return null;
  const day = now.toISOString().slice(0, 10), key = createHash("sha256").update(to).digest("hex").slice(0, 24);
  if (st.day !== day) { st.day = day; st.n = 0; }
  st.to = Object.fromEntries(Object.entries(st.to || {}).filter(([, t]) => now - new Date(t) < REPEAT_DAYS * 864e5));
  if (st.to[key] || st.n >= DAY_MAX) return null;
  st.to[key] = now.toISOString(); st.n += 1;
  const kind = lead.kind === "search" || lead.kind === "contact" ? lead.kind : "ad", mine = (auto.text || {})[kind] || {};
  const fill = t => String(t).replaceAll("{first}", plainName(lead.first));
  return { to, subject: fill(mine.subject || REPLY_TEXT[kind].subject).replace(/[\r\n]+/g, " ").slice(0, 150),
    body: fill(mine.body || REPLY_TEXT[kind].body).slice(0, 3000) + "\n\n" + REPLY_SIGN };
}

/* ---------- phone alerts ---------- */
async function vapid(s) {
  let k = await s.get("push/keys", { type: "json" });
  if (k) return k;
  await s.setJSON("push/keys", webpush.generateVAPIDKeys(), { onlyIfNew: true });
  return s.get("push/keys", { type: "json" });
}
export const pushKey = async s => (await vapid(s)).publicKey;
const subId = endpoint => "push/phones/" + createHash("sha256").update(endpoint).digest("hex").slice(0, 24);
// Only the browser makers' own push services are accepted, so an alert can't be pointed at some other server.
const PUSH_HOSTS = /(^|\.)(push\.apple\.com|googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/;
export async function savePhone(s, sub) {
  let u; try { u = new URL(sub.endpoint); } catch { return false; }
  if (u.protocol !== "https:" || !PUSH_HOSTS.test(u.hostname) || !sub.keys || !sub.keys.p256dh || !sub.keys.auth) return false;
  await s.setJSON(subId(sub.endpoint), { endpoint: sub.endpoint, keys: { p256dh: String(sub.keys.p256dh), auth: String(sub.keys.auth) }, added: new Date().toISOString() });
  return true;
}
export const removePhone = (s, endpoint) => s.delete(subId(String(endpoint || "")));
export async function sendPush(s, msg, send = webpush.sendNotification) {
  const { blobs } = await s.list({ prefix: "push/phones/" });
  if (!blobs.length) return 0;
  const k = await vapid(s); let ok = 0;
  await Promise.all(blobs.map(async b => {
    const sub = await s.get(b.key, { type: "json" }); if (!sub) return;
    try {
      await send(sub, JSON.stringify(msg), { TTL: 86400, urgency: "high", timeout: 5000,
        vapidDetails: { subject: "https://gentianhysenaj.com", publicKey: k.publicKey, privateKey: k.privateKey } });
      ok++;
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) await s.delete(b.key); // alerts were turned off on that phone
      else console.error("phone alert failed", e.statusCode || e.message);
    }
  }));
  return ok;
}
const FROM = { search: "asked for listing alerts", contact: "sent your contact form", meta: "filled in your Meta ad", google: "filled in your Google ad" };
export const leadAlert = l => ({ title: "New lead: " + (String(l.first || "").trim() || "someone new"), body: "They just " + (FROM[l.kind] || "got in touch") + (l.ad ? " (" + String(l.ad).slice(0, 80) + ")" : "") + ". Tap to open your client book.", tag: l.id });
