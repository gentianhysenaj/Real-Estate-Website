/* The full sold map at /sold/: a dark map of southern Ontario with a light on each neighbourhood, a list beside it, and filters.
   Homes come from assets/sold-homes.js. The list shows the homes in view; tapping a light (or a home) opens the details for that neighbourhood.
   Nearby lights join into one while the map is zoomed out, and the glow grows with the number of homes. */
(() => {
  const box = document.getElementById("sm-map");
  if (!box || !window.SOLD) return;
  const $ = id => document.getElementById(id), NS = "http://www.w3.org/2000/svg";
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const money = n => "$" + n.toLocaleString("en-CA");
  const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  // ---------- the map: flat projection, 1 unit is about 77 m ----------
  const K = Math.cos(43.55 * Math.PI / 180);
  const X = lng => (lng + 80.06) * 1000 / .96, Y = lat => (43.92 - lat) * 1000 / (.96 * K);
  const pts = a => a.map(([la, ln]) => `${X(ln).toFixed(1)},${Y(la).toFixed(1)}`).join(" ");
  const water = [
    // Lake Ontario
    [[43.262,-79.765],[43.298,-79.796],[43.325,-79.795],[43.355,-79.757],[43.392,-79.711],[43.441,-79.665],[43.500,-79.605],[43.551,-79.583],[43.587,-79.540],[43.613,-79.492],[43.634,-79.468],[43.632,-79.425],
     [43.612,-79.390],[43.622,-79.345],[43.650,-79.318],[43.672,-79.283],[43.705,-79.235],[43.748,-79.185],[43.793,-79.118],[43.810,-79.085],[43.820,-79.020],[43.850,-78.930],[43.864,-78.825],[43.872,-78.720],
     [43.888,-78.665],[43.895,-78.575],[43.918,-78.430],[43.943,-78.290],[43.955,-78.165],[43.960,-77.600],[43.260,-77.600],[43.372,-78.190],[43.340,-78.715],[43.268,-79.030],[43.262,-79.070],[43.225,-79.170],
     [43.207,-79.268],[43.185,-79.375],[43.195,-79.470],[43.210,-79.560],[43.228,-79.640],[43.245,-79.715]],
    // Hamilton Harbour
    [[43.300,-79.803],[43.276,-79.792],[43.272,-79.830],[43.274,-79.872],[43.290,-79.890],[43.306,-79.862],[43.318,-79.822]],
    // Lake Erie
    [[42.560,-82.000],[42.660,-81.210],[42.645,-80.810],[42.590,-80.460],[42.550,-80.050],[42.690,-80.330],[42.785,-80.200],[42.857,-79.580],[42.880,-79.250],[42.885,-78.910],[42.690,-79.050],[42.490,-79.330],[42.270,-79.780],[42.150,-80.100],[41.900,-80.800],[41.700,-82.000]],
    // Lake Simcoe
    [[44.385,-79.690],[44.362,-79.560],[44.402,-79.505],[44.320,-79.530],[44.250,-79.525],[44.185,-79.500],[44.250,-79.470],[44.320,-79.370],[44.350,-79.250],[44.430,-79.160],[44.550,-79.220],[44.600,-79.370],[44.500,-79.440],[44.420,-79.590]],
    // Georgian Bay
    [[45.200,-79.900],[44.850,-79.780],[44.755,-79.770],[44.755,-79.885],[44.790,-79.930],[44.860,-79.990],[44.830,-80.080],[44.740,-80.120],[44.620,-80.010],[44.520,-80.010],[44.510,-80.220],[44.535,-80.350],[44.565,-80.450],[44.610,-80.590],[44.700,-80.750],[45.200,-80.900]]
  ];
  const roads = [
    [[42.830,-81.600],[42.935,-81.220],[43.090,-80.720],[43.395,-80.380],[43.455,-80.130],[43.525,-79.900],[43.580,-79.765],[43.638,-79.660],[43.685,-79.590],[43.712,-79.520],[43.722,-79.460],[43.748,-79.410],
     [43.768,-79.320],[43.795,-79.210],[43.832,-79.060],[43.865,-78.940],[43.883,-78.860],[43.897,-78.690],[43.920,-78.580],[43.970,-78.300],[44.000,-78.000]], // 401
    [[43.090,-80.660],[43.165,-80.270],[43.215,-79.990],[43.265,-79.900],[43.325,-79.822],[43.420,-79.770],[43.530,-79.700],[43.595,-79.640],[43.640,-79.600]], // 403
    [[42.910,-78.920],[43.100,-79.120],[43.172,-79.240],[43.180,-79.330],[43.200,-79.570],[43.232,-79.715],[43.300,-79.800],[43.345,-79.800],[43.405,-79.732],[43.465,-79.680],[43.555,-79.605],[43.610,-79.545],[43.637,-79.460],[43.641,-79.380]], // QEW and Gardiner
    [[43.712,-79.535],[43.800,-79.545],[43.920,-79.570],[44.060,-79.600],[44.200,-79.640],[44.330,-79.690],[44.400,-79.710],[44.560,-79.740],[44.740,-79.790]], // 400
    [[43.650,-79.355],[43.700,-79.335],[43.770,-79.335],[43.860,-79.365],[43.970,-79.385],[44.060,-79.410],[44.220,-79.430]], // DVP and 404
    [[43.640,-79.650],[43.700,-79.710],[43.755,-79.775],[43.860,-79.990],[43.920,-80.090],[44.080,-80.200]], // 410 and 10
    [[43.340,-79.830],[43.440,-79.800],[43.555,-79.790],[43.640,-79.720],[43.735,-79.640],[43.790,-79.520],[43.840,-79.380],[43.860,-79.250],[43.905,-79.050],[43.945,-78.920]], // 407
    [[43.265,-79.905],[43.400,-80.040],[43.545,-80.250]], [[43.395,-80.380],[43.450,-80.490],[43.480,-80.540]] // 6 and 8
  ];
  // name, latitude, longitude, and how far in the map has to be before it shows (0 = always)
  const towns = [["Toronto",43.690,-79.420,0],["Mississauga",43.590,-79.700,.35],["Brampton",43.725,-79.800,.35],["Hamilton",43.235,-79.930,0],["Oakville",43.455,-79.700,.5],["Burlington",43.375,-79.825,.35],["Milton",43.535,-79.930,.5],
    ["Vaughan",43.855,-79.530,.35],["Markham",43.870,-79.330,.35],["Richmond Hill",43.895,-79.430,.9],["Scarborough",43.790,-79.250,.9],["Etobicoke",43.665,-79.570,1.1],["North York",43.780,-79.430,1.1],["Pickering",43.850,-79.080,.6],["Whitby",43.895,-78.945,.6],
    ["Oshawa",43.920,-78.860,.2],["Bowmanville",43.935,-78.680,.5],["Newmarket",44.060,-79.450,.35],["Aurora",43.985,-79.490,.9],["Barrie",44.390,-79.740,0],["Innisfil",44.290,-79.620,.6],["Orangeville",43.920,-80.110,.35],["Shelburne",44.095,-80.180,.35],
    ["Midland",44.740,-79.860,.35],["Caledon",43.870,-79.880,.6],["Bolton",43.885,-79.750,1.1],["Georgetown",43.665,-79.930,.8],["Guelph",43.555,-80.260,.2],["Kitchener",43.455,-80.450,0],["Waterloo",43.490,-80.560,.6],["Cambridge",43.365,-80.290,.6],
    ["Brantford",43.150,-80.250,.35],["Woodstock",43.125,-80.720,.35],["London",42.990,-81.240,0],["St. Thomas",42.760,-81.160,.35],["Stoney Creek",43.215,-79.720,1.1],["Grimsby",43.190,-79.580,.8],["St. Catharines",43.155,-79.240,.2],["Niagara Falls",43.080,-79.100,.35]];

  const svg = document.createElementNS(NS, "svg"); svg.setAttribute("aria-hidden", "true"); svg.setAttribute("focusable", "false");
  const el = (tag, attrs) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); svg.appendChild(e); return e; };
  water.forEach(w => el("polygon", {class: "lake", points: pts(w)}));
  roads.forEach(r => el("polyline", {class: "road", points: pts(r)}));
  const lakeName = [["Lake Ontario",43.500,-79.300],["Lake Erie",42.620,-79.900],["Lake Simcoe",44.440,-79.390],["Georgian Bay",44.700,-80.350]].map(([n, la, ln]) => { const t = el("text", {class: "lake-name", x: X(ln), y: Y(la), "text-anchor": "middle"}); t.textContent = n; return t; });
  const names = towns.map(([n, la, ln, from]) => { const t = el("text", {class: "city", x: X(ln), y: Y(la), "text-anchor": "middle"}); t.textContent = n; return [t, from]; });
  const lights = make("div", "sm-lights");
  box.prepend(svg, lights);

  // ---------- homes ----------
  const AGENT = {G: "Gentian Hysenaj", S: "Sam Luthera", J: "Jasi Shoker"};
  const agents = w => { const a = [...w].map(c => AGENT[c]); return a.length > 1 ? a.slice(0, -1).join(", ") + " and " + a.at(-1) : a[0]; };
  const areas = Object.fromEntries(Object.entries(window.SOLD.areas).map(([id, [name, city, lat, lng]]) => [id, {id, name, city, title: city ? `${name}, ${city}` : name, x: X(lng), y: Y(lat)}]));
  const homes = window.SOLD.homes.map(([area, kind, type, beds, side, price, who]) => ({area: areas[area], kind, type, beds, side, price, who, mine: who.includes("G")}));
  const hasTeam = homes.some(h => !h.mine);
  const pick = {who: "", kind: "", side: ""};
  let chosen = null, open = false; // chosen: the ids of the areas behind the light that was tapped
  const fits = h => (!pick.who || (pick.who === "mine") === h.mine) && (!pick.kind || h.kind === pick.kind) && (!pick.side || h.side === pick.side);

  // ---------- view ----------
  const xs = Object.values(areas).map(a => a.x), ys = Object.values(areas).map(a => a.y);
  const all = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], gta = [X(-80.02), Y(44.08), X(-79.14), Y(43.14)];
  const v = {x: 0, y: 0, s: 1}; let W = 1, H = 1, frame = 0;
  const MAX = 5, clamp = (n, a, b) => Math.min(b, Math.max(a, n));
  const fit = ([x0, y0, x1, y1], pad = 56) => ({x: (x0 + x1) / 2, y: (y0 + y1) / 2, s: clamp(Math.min((W - pad * 2) / Math.max(x1 - x0, 1), (H - pad * 2) / Math.max(y1 - y0, 1)), .05, 2.4)});
  const least = () => Math.min(fit(all, 70).s, fit(gta, 0).s);
  const set = to => { v.s = clamp(to.s, least(), MAX); v.x = clamp(to.x, Math.min(all[0], gta[0]), Math.max(all[2], gta[2])); v.y = clamp(to.y, Math.min(all[1], gta[1]), Math.max(all[3], gta[3])); };
  const go = to => {
    cancelAnimationFrame(frame);
    if (calm) { set(to); draw(); list(); return; }
    const from = {...v}, t0 = performance.now(), end = clamp(to.s, least(), MAX);
    const step = now => {
      const t = clamp((now - t0) / 480, 0, 1), e = 1 - (1 - t) ** 3;
      set({x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, s: from.s * (end / from.s) ** e}); draw();
      t < 1 ? frame = requestAnimationFrame(step) : list();
    };
    frame = requestAnimationFrame(step);
  };
  const zoom = (f, px = W / 2, py = H / 2, soft = true) => { // keeps the point under the cursor or finger still
    const s = clamp(v.s * f, least(), MAX), wx = v.x + (px - W / 2) / v.s, wy = v.y + (py - H / 2) / v.s;
    const to = {s, x: wx - (px - W / 2) / s, y: wy - (py - H / 2) / s};
    soft ? go(to) : (set(to), draw(), later());
  };

  // join lights that would overlap on screen
  const groups = () => {
    const byArea = new Map();
    homes.filter(fits).forEach(h => { if (!byArea.has(h.area)) byArea.set(h.area, []); byArea.get(h.area).push(h); });
    const out = [];
    [...byArea].sort((a, b) => b[1].length - a[1].length || (a[0].id < b[0].id ? -1 : 1)).forEach(([a, hs]) => {
      const near = v.s < MAX && out.find(g => Math.hypot(g.x - a.x, g.y - a.y) * v.s < 34);
      if (near) { near.areas.push(a); near.homes.push(...hs); } else out.push({x: a.x, y: a.y, areas: [a], homes: [...hs]});
    });
    return out;
  };
  let shown = "", pins = [];
  const draw = () => {
    const w = W / v.s, h = H / v.s;
    svg.setAttribute("viewBox", `${(v.x - w / 2).toFixed(2)} ${(v.y - h / 2).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)}`);
    names.forEach(([t, from]) => { t.style.display = v.s >= from ? "" : "none"; t.style.fontSize = 13 / v.s + "px"; });
    lakeName.forEach(t => { t.style.fontSize = 16 / v.s + "px"; });
    const gs = groups(), key = gs.map(g => g.areas.map(a => a.id).join("+") + g.homes.length).join("|") + "#" + (chosen || "");
    if (key !== shown) {
      const focus = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.ids : "";
      shown = key;
      pins = gs.map((g, i) => {
        const n = g.homes.length, own = g.homes.filter(x => x.mine).length, ids = g.areas.map(a => a.id), b = make("button", "sm-light" + (own * 2 >= n ? "" : " team"));
        if (own && own < n) { b.classList.add("mixed"); b.style.setProperty("--own", Math.round(own / n * 100) + "%"); }
        const split = own && own < n ? `, ${own} my own` : "";
        b.type = "button"; b.dataset.ids = ids.join("+"); b.style.setProperty("--r", Math.round(46 + 20 * Math.sqrt(n)) + "px"); b.style.setProperty("--d", (i % 7) * .5 + "s");
        const title = g.areas.length > 1 ? `${g.areas[0].name} and nearby` : g.areas[0].title;
        b.setAttribute("aria-label", `${title}: ${n} ${n === 1 ? "home" : "homes"}${split}`);
        b.append(make("i", "", n > 1 ? n : ""), make("span", "", title + (n > 1 ? ` · ${n} homes${split}` : ` · ${money(g.homes[0].price)}`)));
        if (chosen && ids.some(id => chosen.includes(id))) b.classList.add("on");
        b.addEventListener("click", () => {
          if (g.areas.length > 1 && v.s < MAX) { // a joined light: move in until it comes apart
            const gx = g.areas.map(a => a.x), gy = g.areas.map(a => a.y), to = fit([Math.min(...gx), Math.min(...gy), Math.max(...gx), Math.max(...gy)], Math.min(W, H) * .22);
            chosen = null; go({...to, s: clamp(Math.max(to.s, v.s * 1.8), 0, MAX)});
          } else choose(ids);
        });
        return {g, b};
      });
      lights.replaceChildren(...pins.map(p => p.b));
      if (focus) { const same = pins.find(p => p.b.dataset.ids === focus); if (same) same.b.focus({preventScroll: true}); }
    }
    pins.forEach(({g, b}) => {
      const px = (g.x - v.x) * v.s + W / 2, py = (g.y - v.y) * v.s + H / 2;
      b.style.transform = `translate(${px.toFixed(1)}px,${py.toFixed(1)}px)`; b.hidden = px < -90 || py < -90 || px > W + 90 || py > H + 90;
      b.classList.toggle("left", px > W - 150); b.classList.toggle("right", px < 150);
    });
    $("sm-out").disabled = v.s <= least() * 1.001; $("sm-in").disabled = v.s >= MAX * .999;
  };

  // ---------- list and details ----------
  const FIRST = 12, ul = $("sm-list");
  const inView = h => { const px = (h.area.x - v.x) * v.s + W / 2, py = (h.area.y - v.y) * v.s + H / 2; return px > 0 && py > 0 && px < W && py < H; };
  const row = (h, full) => {
    const li = make("li", h.mine ? "" : "team");
    const b = make(full ? "div" : "button", "sm-home"); if (!full) b.type = "button";
    b.append(make("b", "", full ? h.type : h.area.title), make("strong", "", money(h.price)), make("span", "", full ? (h.mine ? "My own sale" : "Team sale") : `${h.type} · ${h.beds} bed`), make("em", "", h.side));
    li.append(b);
    if (full) {
      const dl = make("dl", "sm-facts");
      [["Bedrooms", h.beds.replace("+", " + ")], ["Price", money(h.price)], ["We helped", h.side === "Bought" ? "The buyer" : "The seller"], [h.who.length > 1 ? "Agents" : "Agent", agents(h.who)]]
        .forEach(([k, t]) => { const d = make("div"); d.append(make("dt", "", k), make("dd", "", t)); dl.append(d); });
      li.append(dl);
    } else b.addEventListener("click", () => { choose([h.area.id], true); });
    return li;
  };
  const list = () => {
    const matching = homes.filter(fits), hs = chosen ? matching.filter(h => chosen.includes(h.area.id)) : matching.filter(inView);
    const first = chosen && areas[chosen[0]];
    $("sm-title").textContent = chosen ? (chosen.length > 1 ? `${first.name} and nearby` : first.title) : hs.length === matching.length ? "All homes" : "Homes in view";
    $("sm-count").textContent = `${hs.length} ${hs.length === 1 ? "home" : "homes"}${!chosen && hs.length < matching.length ? ` of ${matching.length}` : ""}, highest price first`;
    $("sm-back").hidden = !chosen; $("sm-next").hidden = !chosen;
    const some = chosen || open ? hs : hs.slice(0, FIRST);
    ul.replaceChildren(...some.map(h => row(h, !!chosen)));
    if (!hs.length) ul.append(make("li", "none", matching.length ? "No homes in this part of the map. Zoom out to see more." : "No homes match. Try another filter."));
    $("sm-more").hidden = some.length === hs.length; $("sm-more").textContent = `Show all ${hs.length}`;
  };
  let wait = 0; const later = () => { clearTimeout(wait); wait = setTimeout(list, 120); };
  const choose = (ids, scroll) => {
    chosen = ids; open = false; list(); $("sm-panel").scrollTop = 0;
    history.replaceState(null, "", "#" + ids[0]);
    const a = areas[ids[0]]; go({x: a.x, y: a.y, s: Math.max(v.s, 1.5)});
    if (scroll && matchMedia("(max-width: 900px)").matches) box.scrollIntoView({block: "start", behavior: calm ? "auto" : "smooth"});
  };
  const clear = () => { chosen = null; history.replaceState(null, "", location.pathname); draw(); list(); };

  $("sm-back").addEventListener("click", clear);
  $("sm-more").addEventListener("click", () => { open = true; list(); });
  $("sm-in").addEventListener("click", () => zoom(1.8)); $("sm-out").addEventListener("click", () => zoom(1 / 1.8));
  $("sm-all").addEventListener("click", () => { chosen = null; history.replaceState(null, "", location.pathname); go(fit(all, 70)); });
  document.querySelectorAll("[data-pick]").forEach(b => {
    if (b.dataset.pick === "who" && !hasTeam) return;
    b.addEventListener("click", () => {
      pick[b.dataset.pick] = b.value; open = false;
      document.querySelectorAll(`[data-pick="${b.dataset.pick}"]`).forEach(o => o.setAttribute("aria-pressed", o === b));
      if (chosen && !homes.some(h => fits(h) && chosen.includes(h.area.id))) chosen = null;
      draw(); list();
    });
  });
  document.querySelectorAll("[data-team]").forEach(e => { e.hidden = !hasTeam; });

  // ---------- drag, pinch, double-click, Ctrl + wheel, arrow keys ----------
  const fingers = new Map(); let moved = 0, spread = 0;
  const at = e => { const r = box.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  box.addEventListener("pointerdown", e => { moved = 0; if (e.target.closest(".sm-tools")) return; cancelAnimationFrame(frame); fingers.set(e.pointerId, at(e)); moved = fingers.size > 1 ? 99 : 0; spread = 0; });
  addEventListener("pointermove", e => {
    if (!fingers.has(e.pointerId)) return;
    const was = fingers.get(e.pointerId), now = at(e); fingers.set(e.pointerId, now);
    if (fingers.size === 1) {
      moved += Math.hypot(now[0] - was[0], now[1] - was[1]); if (moved < 8) return;
      box.classList.add("drag"); set({...v, x: v.x - (now[0] - was[0]) / v.s, y: v.y - (now[1] - was[1]) / v.s}); draw(); later();
    } else {
      const [a, b] = [...fingers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (spread) zoom(d / spread, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, false);
      spread = d;
    }
  });
  const lift = e => { if (!fingers.delete(e.pointerId)) return; spread = 0; box.classList.remove("drag"); };
  addEventListener("pointerup", lift); addEventListener("pointercancel", lift);
  box.addEventListener("click", e => { if (moved >= 8 && e.detail) { e.stopPropagation(); e.preventDefault(); moved = 0; } }, true); // a drag that ends on a light is not a tap
  box.addEventListener("dblclick", e => { if (!e.target.closest("button")) zoom(1.8, ...at(e)); });
  box.addEventListener("wheel", e => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); zoom(Math.exp(-clamp(e.deltaY, -60, 60) * .012), ...at(e), false); }, {passive: false});
  box.addEventListener("keydown", e => {
    const d = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[e.key];
    if (d) { e.preventDefault(); go({...v, x: v.x + d[0] * 90 / v.s, y: v.y + d[1] * 90 / v.s}); }
    else if (e.key === "+" || e.key === "=") zoom(1.8); else if (e.key === "-") zoom(1 / 1.8); else if (e.key === "Escape" && chosen) clear();
  });

  // ---------- start: the GTA, or the neighbourhood in the address (/sold/#bram-east) ----------
  const size = () => { W = box.clientWidth; H = box.clientHeight; };
  size(); set(fit(gta, 8)); draw(); list();
  new ResizeObserver(() => { const w = W; size(); if (w !== W) set(v); draw(); later(); }).observe(box);
  const start = decodeURIComponent(location.hash.slice(1));
  if (areas[start]) choose([start]);
})();
