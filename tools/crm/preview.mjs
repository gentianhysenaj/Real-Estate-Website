// Builds a one-file preview of the client book with made-up clients: node tools/crm/preview.mjs out.html
import { readFile, writeFile } from "node:fs/promises";
import { REPLY_TEXT, REPLY_SIGN } from "../../netlify/functions/crm-auto.mjs";
const at = p => new URL("../../" + p, import.meta.url), text = p => readFile(at(p), "utf8");
const [html, css, merge, phone, app, mock] = await Promise.all(["crm/index.html", "assets/crm.css", "assets/crm-merge.js", "assets/crm-phone.js", "assets/crm.js", "tools/crm/preview-mock.js"].map(text));
const photo = "data:image/webp;base64," + (await readFile(at("assets/img/gentian-avatar.webp"))).toString("base64");
const inline = s => s.replace(/<\/script/gi, "<\\/script");
const extra = `
.pv-bar{display:flex;gap:12px;align-items:center;justify-content:space-between;font-size:13px;background:var(--accent-soft);color:var(--accent-strong);border-radius:12px;padding:10px 14px;margin-top:10px}
.pv-bar .btn{flex:none}
.pv{position:fixed;inset:0;z-index:50;background:rgba(20,14,8,.45);display:grid;place-items:end center;padding:12px 12px calc(12px + env(safe-area-inset-bottom,0px))}
.pv-in{width:min(520px,100%);max-height:86vh;overflow-y:auto;padding:18px;display:grid;gap:8px;background:var(--bg)}
.pv-row{all:unset;box-sizing:border-box;cursor:pointer;display:grid;gap:2px;padding:12px 14px;border:1px solid var(--line);border-radius:12px;background:var(--surface)}
.pv-row:hover,.pv-row:focus-visible{border-color:var(--accent)}
.pv-row b{font-weight:600}.pv-row small{color:var(--muted);font-size:13px}
@media (min-width:761px){.pv{place-items:center}}`;
const out = html
  .replace(/<title>.*?<\/title>/, `<title>Client book: nothing overlaps, preview</title>\n<meta name="claude:search" content="A preview of an upgraded real estate client book (CRM) with made-up clients: follow-ups, pipeline, deals, ad leads, partners, call results and automatic replies. Tap through it on a phone; nothing is saved or sent. Warm cream and brown design.">`)
  .replace(/<meta name="robots".*\n/, "").replace(/<link rel="(manifest|icon|apple-touch-icon)".*\n/g, "").replace(/<meta name="apple-mobile.*\n/, "")
  .replace(/<link rel="stylesheet" href="\/assets\/crm\.css.*\n/, () => `<style>\n${css}${extra}\n</style>\n`)
  .replaceAll("/assets/img/gentian-avatar.webp", photo)
  .replace(/<script src="\/assets\/crm-merge\.js.*\n/, () => `<script>\n${inline(mock.replace("__REPLY_TEXT__", () => JSON.stringify(REPLY_TEXT)).replace("__REPLY_SIGN__", () => JSON.stringify(REPLY_SIGN)))}\n</script>\n<script>\n${inline(merge)}\n${inline(phone)}\n</script>\n`)
  .replace(/<script src="\/assets\/crm\.js.*\n/, () => `<script>\n${inline(app)}\n</script>\n`);
if (/(src|href)="\/(assets|crm)/.test(out.split("<script>")[0])) throw new Error("something still points at the live site");
await writeFile(process.argv[2], out);
