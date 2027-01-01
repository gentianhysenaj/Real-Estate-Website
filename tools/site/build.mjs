#!/usr/bin/env node
// Builds the parts of the site that repeat or list other pages. No packages needed: run `node tools/site/build.mjs`
// from the repo root after adding a blog post or changing the header, footer or phone bar.
//
// 1. Shared parts: every page that has the markers <!-- site:header --> … <!-- /site:header -->
//    (also site:footer and site:callbar) gets the matching file from tools/site/partials/.
// 2. Blog: every post in blog/_posts/ (a .md or .html file with a short header, see blog/_posts/README.md)
//    becomes blog/<slug>/index.html. The list on blog/index.html (<!-- blog:list -->), the three newest
//    posts on the home page (<!-- blog:latest -->) and sitemap.xml are rewritten to match.
// 4. Area pages: tools/site/areas.json (numbers, photo) and tools/site/areas/<slug>.md (the words) become /<slug>/index.html, with Gentian's own deals from assets/sold-homes.js.
// 3. Current listings: tools/site/listings.json fills <!-- listings --> on the home page.
import { readFileSync, writeFileSync, readdirSync, mkdirSync, statSync, existsSync } from "node:fs";
import { join, dirname, relative, extname, basename } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
const SITE = "https://gentianhysenaj.com";
const read = p => readFileSync(join(root, p), "utf8");
const write = (p, s) => { mkdirSync(dirname(join(root, p)), { recursive: true }); writeFileSync(join(root, p), s); };
const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const swap = (html, name, inner) => {
  const re = new RegExp(`(<!-- ${name} -->)[\\s\\S]*?(<!-- /${name} -->)`, "g");
  return html.replace(re, (_, a, b) => `${a}\n${inner.trim()}\n${b}`);
};

// ---------- blog posts ----------
const POSTS_DIR = "blog/_posts";
const parse = file => {
  const raw = read(join(POSTS_DIR, file)).replace(/\r\n/g, "\n");
  const m = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) throw new Error(`${file}: needs a header between two --- lines`);
  const meta = {};
  for (const line of m[1].split("\n")) {
    const i = line.indexOf(":"); if (i < 0) continue;
    meta[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^"(.*)"$/, "$1");
  }
  for (const k of ["title", "description", "date", "topic"]) if (!meta[k]) throw new Error(`${file}: missing "${k}"`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(meta.date)) throw new Error(`${file}: date must look like 2026-12-14`);
  const body = extname(file) === ".md" ? markdown(m[2]) : m[2].trim();
  const words = body.replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length;
  return { ...meta, slug: meta.slug || basename(file, extname(file)).replace(/^\d{4}-\d{2}-\d{2}-/, ""),
    minutes: +meta.minutes || Math.max(2, Math.round(words / 220)), body, draft: meta.draft === "yes" };
};

// A small Markdown reader: ## and ### headings, paragraphs, - and 1. lists, > quotes, **bold**, *italic*,
// [links](https://…). A line that starts with < is kept as HTML.
function markdown(src) {
  const inline = s => esc(s)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*(?!\s)(.+?)\*/g, "$1<em>$2</em>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+|\/[^)\s]*)\)/g, (_, t, u) =>
      `<a href="${u}"${u.startsWith("http") ? ' target="_blank" rel="noopener"' : ""}>${t}</a>`);
  const out = []; let list = null, para = [];
  const flush = () => {
    if (para.length) { out.push(`<p>${inline(para.join(" "))}</p>`); para = []; }
    if (list) { out.push(`<${list.tag}>${list.items.map(i => `<li>${inline(i)}</li>`).join("")}</${list.tag}>`); list = null; }
  };
  for (const line of src.split("\n")) {
    const t = line.trim(); let m;
    if (!t) { flush(); continue; }
    if (t.startsWith("<")) { flush(); out.push(t); continue; }
    if ((m = t.match(/^(#{2,3})\s+(.*)$/))) { flush(); out.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`); continue; }
    if ((m = t.match(/^>\s?(.*)$/))) { flush(); out.push(`<blockquote><p>${inline(m[1])}</p></blockquote>`); continue; }
    const li = t.match(/^[-*]\s+(.*)$/) ? ["ul", t.replace(/^[-*]\s+/, "")] : t.match(/^\d+[.)]\s+/) ? ["ol", t.replace(/^\d+[.)]\s+/, "")] : null;
    if (li) { if (para.length) flush(); if (!list || list.tag !== li[0]) { flush(); list = { tag: li[0], items: [] }; } list.items.push(li[1]); continue; }
    if (list) flush();
    para.push(t);
  }
  flush();
  return out.join("\n");
}

const json = o => JSON.stringify(o).replace(/</g, "\\u003c");
const crumbs = (...list) => ({ "@context": "https://schema.org", "@type": "BreadcrumbList",
  itemListElement: [["Home", "/"], ...list].map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: SITE + path })) });
const longDate = d => new Date(d + "T12:00:00").toLocaleDateString("en-CA", { year: "numeric", month: "long", day: "numeric" });
const posts = existsSync(join(root, POSTS_DIR))
  ? readdirSync(join(root, POSTS_DIR)).filter(f => /\.(md|html)$/.test(f) && !f.startsWith("_") && f !== "README.md").map(parse)
      .filter(p => !p.draft).sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title))
  : [];
const slugs = new Set();
for (const p of posts) { if (slugs.has(p.slug)) throw new Error(`two posts use the slug "${p.slug}"`); slugs.add(p.slug); }

const card = p => `<a class="card post" href="/blog/${p.slug}/" data-topic="${esc(p.topic)}">
  ${p.image ? `<img src="${esc(p.image)}" alt="" width="1200" height="750" loading="lazy">` : `<span class="post-art" aria-hidden="true"><span>${esc(p.topic)}</span></span>`}
  <span class="meta">${esc(p.topic)} · ${p.minutes} min read · ${esc(longDate(p.date))}</span>
  <h3>${esc(p.title)}</h3>
  <p class="muted">${esc(p.description)}</p>
</a>`;

const template = readFileSync(join(here, "templates", "post.html"), "utf8");
for (const [i, p] of posts.entries()) {
  const next = posts[i + 1] || posts[0];
  const ld = { "@context": "https://schema.org", "@type": "BlogPosting", headline: p.title, description: p.description,
    datePublished: p.date, dateModified: p.updated || p.date, url: `${SITE}/blog/${p.slug}/`,
    ...(p.image ? { image: SITE + (p.imageLarge || p.image) } : {}),
    mainEntityOfPage: `${SITE}/blog/${p.slug}/`,
    author: { "@type": "Person", "@id": SITE + "/#gentian", name: "Gentian Hysenaj", url: SITE + "/about/" },
    publisher: { "@type": "RealEstateAgent", "@id": SITE + "/#business", name: "Gentian Hysenaj Real Estate", url: SITE + "/", logo: SITE + "/assets/brand/icon-512.png" } };
  const vars = { title: esc(p.title), pagetitle: esc(p.seoTitle || p.title), description: esc(p.description), slug: p.slug, topic: esc(p.topic), minutes: p.minutes,
    intro: esc(p.intro || p.description), date: p.date, longdate: esc(longDate(p.date)), body: p.body, ld: json([ld, crumbs(["Blog", "/blog/"], [p.title, `/blog/${p.slug}/`])]),
    hero: p.image ? `<img class="hero-img" src="${esc(p.imageLarge || p.image)}" alt="${esc(p.imageAlt || "")}" width="2000" height="1250">` : "",
    ogimage: SITE + (p.imageLarge || p.image || "/assets/tour/01-front.webp"),
    next: next && next !== p ? `<a class="card post next" href="/blog/${next.slug}/"><span class="meta">Read next · ${esc(next.topic)}</span><h3>${esc(next.title)}</h3></a>` : "" };
  write(`blog/${p.slug}/index.html`, template.replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k] ?? ""));
}

// ---------- Gentian's current listings on the home page (tools/site/listings.json) ----------
// status is "For sale", "Sold conditional" or "Sold". A home marked "Sold" drops off the page; add it to assets/soldmap.js instead.
const homes = JSON.parse(readFileSync(join(here, "listings.json"), "utf8"));
// Leave "address" empty to keep it off the site: the area becomes the heading.
const home = h => {
  const open = h.status === "For sale";
  const ask = open ? `I'd like to know more about ${h.address} (${h.area}).` : `I'm looking for a home like ${h.address ? `${h.address} (${h.area})` : `the one in ${h.area}`}.`;
  return `<li class="card listing">
  <span class="ph"><img src="${esc(h.photo)}" alt="${esc(h.alt)}" width="1080" height="720" loading="lazy" decoding="async"><span class="tag${open ? "" : " held"}">${esc(h.status)}</span></span>
  <p class="price">$${h.price.toLocaleString("en-CA")}</p>
  <div><h3>${esc(h.address || h.area)}</h3>${h.address ? `<p class="muted">${esc(h.area)}</p>` : ""}</div>
  <p class="facts-line">${h.facts.map(f => esc(f).replace(/ /g, "\u00a0")).join(" · ")}</p>
  <p class="muted">${esc(h.text)}</p>
  <a class="link" href="#contact" data-reason="Buying" data-message="${esc(ask)}">${open ? "Ask about this home" : "Find me one like it"}</a>
  <p class="fine">MLS® ${esc(h.mls)}<br>Royal LePage Pinnacle Real Estate, Brokerage</p>
</li>`;
};
const forSale = homes.listings.filter(h => h.status !== "Sold").map(home);
const listings = forSale.length
  ? `<ul class="listings" data-reveal>\n${forSale.join("\n")}\n</ul>\n<p class="fine">Prices and status checked ${longDate(homes.checked)}. Measurements are approximate.</p>`
  : `<p class="muted">Nothing on the market this minute. Ask me what's coming up.</p>`;

// ---------- area pages (tools/site/areas.json and tools/site/areas/*.md) ----------
// Monthly: when TRREB's numbers come out, change month, updated, lede, stats and types for every area together,
// then the sentences with prices in the .md files. In the .md files {{prices}}, {{ltt}} and {{work}} are filled in here.
const cities = JSON.parse(readFileSync(join(here, "areas.json"), "utf8"));
const areaTemplate = readFileSync(join(here, "templates", "area.html"), "utf8");
const sold = new Function("window", read("assets/sold-homes.js") + "; return window.SOLD;")({});
const dollars = v => "$" + Math.round(v).toLocaleString("en-CA");
const bands = (v, list) => { let tax = 0, low = 0; for (const [top, rate] of list) { if (v <= low) break; tax += (Math.min(v, top) - low) * rate; low = top; } return tax; };
const lttRate = [[55000, .005], [250000, .01], [400000, .015], [2000000, .02]]; // same for Ontario and Toronto up to $2 million (see assets/calc.js)
const slugId = t => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
for (const a of cities.areas) {
  const s = a.stats, url = `/${a.slug}/`;
  if (s.median > 2000000) throw new Error(`${a.city}: land transfer tax bands above $2 million are missing here`);
  const stat = (label, value, note) => `<div><dt>${label}</dt><dd>${value}</dd><span>${note}</span></div>`;
  const prices = `<dl class="area-stats">${stat("Middle price", dollars(s.median), "All home types")}${stat("Benchmark price", `${s.benchYoY < 0 ? "Down" : "Up"} ${Math.abs(s.benchYoY).toFixed(1)}%`, "From a year earlier")}${stat("Homes sold", s.sales, `${s.salesPrev} a year earlier`)}${stat("Days to sell", s.days, `${s.daysPrev} a year earlier`)}</dl>
<div class="area-table"><table>
<caption>${esc(a.city)} sales by home type, ${esc(cities.month)}</caption>
<thead><tr><th scope="col">Type of home</th><th scope="col">Median sold price</th><th scope="col">Homes sold</th><th scope="col">Average days</th></tr></thead>
<tbody>${a.types.map(([t, price, n, d]) => `<tr><th scope="row">${esc(t)}</th><td>${price ? dollars(price) : "Too few to show"}</td><td>${n}</td><td>${d ?? "–"}</td></tr>`).join("")}</tbody>
</table></div>
<p class="fine">Source: TRREB Market Watch, ${esc(cities.month)}, <a href="${esc(a.source)}" target="_blank" rel="noopener">as published by Elixir Real Estate</a>. Median means half sold for more and half for less. When only a few homes sell, one sale can move it.</p>`;
  const tax = bands(s.median, lttRate);
  const ltt = `<p><strong>Land transfer tax.</strong> Buyers in ${esc(a.city)} pay Ontario's tax, but not the second one Toronto charges. At the middle price of ${dollars(s.median)}, that's about ${dollars(tax)}, against about ${dollars(tax * 2)} for the same price in Toronto. First-time buyers who qualify can get up to $4,000 back. <a href="/calculators/">Work out your own numbers</a>.</p>`;
  const inCity = sold.homes.filter(h => { const [name, city] = sold.areas[h[0]]; return h[6].includes("G") && (city === a.city || (!city && [a.city, ...a.also].includes(name))); });
  const mine = homes.listings.filter(h => h.status !== "Sold" && h.area.endsWith(a.city));
  const deals = inCity.length ? `<ul class="area-deals">${inCity.map(h => `<li><div><b>${esc(sold.areas[h[0]][0])}</b><span>${esc(h[2])} · ${esc(h[3])} bed · ${dollars(h[5])}</span></div><em>${h[4] === "Bought" ? "Client bought" : "Client sold"}</em></li>`).join("")}</ul>
<p class="fine">Completed with ${inCity.length > 1 ? "my previous brokerages" : "a previous brokerage"}${inCity.some(h => h[6] !== "G") ? (inCity.length > 1 ? "; some were" : ", and") + " shared with a teammate" : ""}. Shown by neighbourhood. <a href="/sold/">See the full sold map</a>.</p>` : "";
  const words = readFileSync(join(here, "areas", `${a.slug}.md`), "utf8").replace("{{work}}", mine.length || inCity.length ? `## Homes I've worked on in ${a.city}\n{{work}}` : "");
  const work = `${mine.length ? `<ul class="listings">\n${mine.map(home).join("\n").replace(/href="#contact"/g, 'href="/#contact"')}\n</ul>` : ""}${deals}`;
  const fill = { prices, ltt, work }, jump = [];
  const short = h => h.startsWith("What homes") ? "Prices" : h.startsWith("Homes for") ? "Areas" : h.startsWith("Homes I've") ? "My work" : h.startsWith("Common") ? "Questions" : h.includes("basement") ? "Basement units" : h.includes("country") ? "Country homes" : h.startsWith("Land") ? "Taxes" : h.split(" ")[0];
  const sections = words.split(/^## /m).slice(1).map(part => {
    const [head, ...rest] = part.split("\n"), id = slugId(short(head));
    jump.push(`<a href="#${id}">${esc(short(head))}</a>`);
    const body = markdown(rest.join("\n")).replace(/<p><em>(Sources?: .*?)<\/em><\/p>/g, '<p class="fine">$1</p>')
      .replace(/<p>\{\{(\w+)\}\}<\/p>/g, (_, k) => { if (!fill[k]) throw new Error(`${a.slug}.md: unknown {{${k}}}`); return fill[k]; });
    return `  <section class="area-sec wrap" id="${id}">\n    <h2>${esc(head)}</h2>\n    <div class="prose">\n${body}\n    </div>\n  </section>`;
  });
  const near = cities.areas.find(x => x.city === a.near);
  const others = cities.areas.filter(x => x !== a).map(x => `<a href="/${x.slug}/">${esc(x.city)}</a>`);
  const vars = { slug: a.slug, city: esc(a.city), region: esc(a.region), title: esc(a.title), description: esc(a.description), lede: esc(a.lede), month: esc(cities.month),
    image: esc(a.image), alt: esc(a.imageAlt), jump: jump.join(""), sections: sections.join("\n"), others: `${others.slice(0, -1).join(", ")} and ${others.at(-1)}`,
    near: `If you're comparing towns, read my <a href="/${near.slug}/">${esc(near.city)} page</a> too.`,
    posts: a.posts.map(slug => { const p = posts.find(x => x.slug === slug); if (!p) throw new Error(`${a.city}: no post "${slug}"`); return card(p); }).join("\n"),
    ld: json([{ "@context": "https://schema.org", "@type": "WebPage", name: `${a.city} real estate`, description: a.description, url: SITE + url, dateModified: cities.updated,
      about: { "@type": "City", name: a.city, containedInPlace: { "@type": "AdministrativeArea", name: "Ontario, Canada" } },
      author: { "@type": "Person", "@id": SITE + "/#gentian", name: "Gentian Hysenaj", url: SITE + "/about/" } }, crumbs([`${a.city} real estate`, url])]) };
  write(`${a.slug}/index.html`, areaTemplate.replace(/\{\{(\w+)\}\}/g, (_, k) => { if (!(k in vars)) throw new Error(`area.html: no value for ${k}`); return vars[k]; }));
}

// ---------- lists, shared parts and sitemap ----------
const partial = n => readFileSync(join(here, "partials", n + ".html"), "utf8");
const parts = { "site:header": partial("header"), "site:footer": partial("footer"), "site:callbar": partial("callbar") };
const skip = new Set([".git", "node_modules", "netlify", "tools", "crm", "presentations", "email", "assets", "_posts"]);
const pages = [];
(function walk(dir) {
  for (const f of readdirSync(join(root, dir))) {
    const p = join(dir, f);
    if (statSync(join(root, p)).isDirectory()) { if (!skip.has(f)) walk(p); }
    else if (f.endsWith(".html")) pages.push(p);
  }
})("");
for (const p of pages) {
  let html = read(p), before = html;
  for (const [name, inner] of Object.entries(parts)) html = swap(html, name, inner);
  html = swap(html, "blog:list", posts.length ? posts.map(card).join("\n") : `<p class="muted">New posts are on the way.</p>`);
  html = swap(html, "listings", listings);
  html = swap(html, "blog:latest", posts.slice(0, 3).map(card).join("\n"));
  if (html !== before) write(p, html);
}

const urls = ["/", "/selling/", "/buying/", "/calculators/", "/search/", "/sold/", "/about/",
  ...cities.areas.map(a => `/${a.slug}/`), "/blog/",
  ...posts.map(p => `/blog/${p.slug}/`), "/privacy/"];
write("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => { const p = posts.find(x => `/blog/${x.slug}/` === u) || (cities.areas.some(a => `/${a.slug}/` === u) && { date: cities.updated });
  return `  <url><loc>${SITE}${u}</loc>${p ? `<lastmod>${p.updated || p.date}</lastmod>` : ""}</url>`; }).join("\n")}
</urlset>
`);
console.log(`Built ${posts.length} blog posts, ${cities.areas.length} area pages and refreshed ${pages.length} pages.`);
