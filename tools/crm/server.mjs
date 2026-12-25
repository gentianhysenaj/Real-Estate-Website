// Runs the client book on this computer with an empty store, for testing. Nothing reaches the live book.
//   node tools/crm/server.mjs [port]     PIN: 1234     lead key: test-key
import http from "node:http";
import { readFile, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, extname, normalize } from "node:path";
import { pbkdf2Sync } from "node:crypto";
import { BlobsServer } from "@netlify/blobs/server";

const ROOT = new URL("../../", import.meta.url).pathname;
export async function serve(port = 0) {
  const blobs = new BlobsServer({ directory: await mkdtemp(join(tmpdir(), "crm-")), token: "t" });
  const { port: bp } = await blobs.start(), at = `http://127.0.0.1:${bp}`;
  globalThis.netlifyBlobsContext = Buffer.from(JSON.stringify({ edgeURL: at, uncachedEdgeURL: at, siteID: "s", token: "t" })).toString("base64");
  // The real store checks "only if new" and writes in one step. This local one doesn't, so writes go through one at a time.
  const real = globalThis.fetch; let line = Promise.resolve();
  globalThis.fetch = (u, o) => String(u).startsWith(at) && String(o && o.method).toUpperCase() === "PUT" ? (line = line.catch(() => {}).then(() => real(u, o))) : real(u, o);
  const env = { CRM_SECRET: "test-secret", CRM_LEAD_KEY: "test-key", CRM_PIN_HASH: "pbkdf2$1000$00$" + pbkdf2Sync("1234", Buffer.from("00", "hex"), 1000, 32, "sha256").toString("hex") };
  globalThis.Netlify = { env: { get: k => env[k] } };
  const api = (await import("../../netlify/functions/crm.mjs")).default, form = (await import("../../netlify/functions/submission-created.mjs")).default;
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".webp": "image/webp", ".png": "image/png", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json" };
  const srv = http.createServer(async (q, a) => {
    const url = new URL(q.url, "http://" + q.headers.host), body = []; for await (const c of q) body.push(c);
    if (url.pathname.startsWith("/api/crm") || url.pathname === "/test/form") {
      const req = new Request(url, { method: q.method, headers: q.headers, body: ["GET", "HEAD"].includes(q.method) ? undefined : Buffer.concat(body) }), set = [];
      const cookies = { get: n => (String(q.headers.cookie || "").match(new RegExp("(?:^|; )" + n + "=([^;]*)")) || [])[1],
        set: c => set.push(`${c.name}=${c.value}; Path=${c.path}; HttpOnly; Max-Age=${c.maxAge ?? 0}`), delete: c => set.push(`${c.name || c}=; Path=/api/crm; Max-Age=0`) };
      let r; try { r = await (url.pathname === "/test/form" ? form(req) : api(req, { ip: "127.0.0.1", cookies })); } catch (e) { console.error(e); r = new Response("error", { status: 500 }); }
      a.writeHead(r.status, { ...Object.fromEntries(r.headers), ...(set.length ? { "set-cookie": set } : {}) }); return a.end(Buffer.from(await r.arrayBuffer()));
    }
    try { const p = normalize(url.pathname).replace(/\/$/, "/index.html"), f = await readFile(join(ROOT, p)); a.writeHead(200, { "content-type": types[extname(p)] || "application/octet-stream" }); a.end(f); }
    catch { a.writeHead(404); a.end(); }
  });
  await new Promise(ok => srv.listen(port, ok));
  return { url: `http://localhost:${srv.address().port}`, stop: async () => { srv.close(); srv.closeAllConnections(); await blobs.stop(); } };
}
if (process.argv[1] === new URL(import.meta.url).pathname) console.log((await serve(+process.argv[2] || 8899)).url + "/crm/");
