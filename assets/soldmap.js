/* Sold map on the home page: a dark map of the GTA with a light on each neighbourhood where Gentian helped a client buy or sell.
   To add a deal, add a line to SOLD. Use the neighbourhood's centre, not the house (lat/lng from any map, 3 decimals is plenty).
   No street addresses or dates here. Add a price only with the written consent of both buyer and seller (RECO); leave it out and the home shows without one.
   tag: where the price tag sits from the light, as [x, y] on the map, so neighbours don't overlap. */
(() => {
  const SOLD = [
    {area: "Bayview Village", city: "Toronto",     type: "2-bed condo",       side: "Bought", price: 545000, tag: [0, -40], lat: 43.768, lng: -79.383},
    {area: "Churchill Meadows", city: "Mississauga", type: "4-bed semi",      side: "Bought", price: 985000, tag: [90, 0], lat: 43.546, lng: -79.720},
    {area: "Southgate", city: "Brampton",          type: "Townhouse",         side: "Sold",   price: 513000, tag: [88, -14], lat: 43.697, lng: -79.732},
    {area: "Walker", city: "Milton",               type: "Detached home",     side: "Bought", price: 1415000, tag: [-10, 42], lat: 43.495, lng: -79.858},
    {area: "Stoney Creek", city: "Hamilton",       type: "Bungalow",          side: "Bought", price: 1015000, tag: [0, -40], lat: 43.188, lng: -79.788},
    {area: "Fletcher's West", city: "Brampton",    type: "Detached home",     side: "Sold",   price: 1198000, tag: [-100, 4], lat: 43.662, lng: -79.762},
  ];

  const svg = document.getElementById("soldmap");
  if (!svg) return;
  const NS = "http://www.w3.org/2000/svg";
  // map window and a simple flat projection (fine at city scale)
  const W = 1000, west = -80.06, east = -79.10, south = 43.13, north = 43.92;
  const k = Math.cos(43.55 * Math.PI / 180), H = Math.round(W * (north - south) / ((east - west) * k));
  const x = lng => (lng - west) / (east - west) * W, y = lat => (north - lat) / (north - south) * H;
  const pts = a => a.map(([la, ln]) => `${x(ln).toFixed(1)},${y(la).toFixed(1)}`).join(" ");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);

  // Lake Ontario's shore, roughly (north shore west to east, then the south shore back)
  const lake = [[43.256,-79.776],[43.300,-79.796],[43.330,-79.792],[43.362,-79.752],[43.392,-79.713],[43.437,-79.668],[43.488,-79.612],[43.548,-79.585],
    [43.585,-79.536],[43.625,-79.476],[43.628,-79.418],[43.615,-79.380],[43.632,-79.340],[43.660,-79.310],[43.690,-79.262],[43.708,-79.232],[43.745,-79.180],
    [43.772,-79.140],[43.792,-79.100],[43.792,-79.05],[43.10,-79.05],[43.10,-79.30],[43.205,-79.265],[43.178,-79.380],[43.183,-79.470],[43.205,-79.560],[43.230,-79.680],[43.245,-79.740]];
  const harbour = [[43.300,-79.800],[43.287,-79.840],[43.270,-79.880],[43.282,-79.898],[43.305,-79.862],[43.318,-79.815]];
  const roads = [
    [[43.505,-80.06],[43.530,-79.900],[43.580,-79.760],[43.640,-79.660],[43.678,-79.590],[43.712,-79.520],[43.722,-79.460],[43.745,-79.410],[43.768,-79.320],[43.792,-79.210],[43.810,-79.10]], // 401
    [[43.150,-79.10],[43.195,-79.420],[43.215,-79.620],[43.262,-79.760],[43.305,-79.797],[43.345,-79.790],[43.405,-79.730],[43.465,-79.680],[43.560,-79.590],[43.610,-79.520],[43.630,-79.440],[43.640,-79.360]], // QEW and Gardiner
    [[43.712,-79.540],[43.800,-79.540],[43.92,-79.560]],  // 400
    [[43.680,-79.340],[43.760,-79.355],[43.840,-79.380],[43.92,-79.390]], // DVP and 404
    [[43.640,-79.700],[43.700,-79.720],[43.760,-79.760],[43.92,-79.800]], // 410
    [[43.600,-79.660],[43.520,-79.700],[43.440,-79.770],[43.360,-79.810],[43.290,-79.880],[43.250,-79.900],[43.230,-80.06]], // 403
  ];
  const cities = [["Toronto",43.665,-79.400],["Mississauga",43.600,-79.680],["Brampton",43.735,-79.790],["Milton",43.530,-79.930],["Oakville",43.470,-79.740],
    ["Burlington",43.370,-79.880],["Hamilton",43.235,-79.960],["Vaughan",43.840,-79.520],["Markham",43.870,-79.300],["Scarborough",43.790,-79.230]];

  const el = (tag, attrs, parent = svg) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); parent.appendChild(e); return e; };
  const defs = el("defs", {});
  const g = el("radialGradient", {id: "sold-glow"}, defs);
  [["0%", "#ffe2b0", 1], ["35%", "#ffb45e", .55], ["100%", "#ff9a3c", 0]].forEach(([o, c, a]) => el("stop", {offset: o, "stop-color": c, "stop-opacity": a}, g));
  el("rect", {class: "land", x: 0, y: 0, width: W, height: H});
  for (let i = 1; i < 10; i++) { el("line", {class: "grid", x1: i * W / 10, y1: 0, x2: i * W / 10, y2: H}); el("line", {class: "grid", x1: 0, y1: i * H / 10, x2: W, y2: i * H / 10}); }
  el("polygon", {class: "lake", points: pts(lake)});
  el("polygon", {class: "lake", points: pts(harbour)});
  roads.forEach(r => el("polyline", {class: "road", points: pts(r)}));
  cities.forEach(([n, la, ln]) => { const t = el("text", {class: "city", x: x(ln), y: y(la), "text-anchor": "middle"}); t.textContent = n; });
  const ln = el("text", {class: "lake-name", x: x(-79.42), y: y(43.42), "text-anchor": "middle"}); ln.textContent = "Lake Ontario";

  // the lights, then the list beside the map; hovering or tapping either highlights both
  const list = document.getElementById("sold-keys");
  const money = n => "$" + n.toLocaleString("en-CA");
  const items = SOLD.map((s, i) => {
    const price = s.price ? money(s.price) : "";
    const pin = el("g", {class: "pin", tabindex: 0, role: "img", "aria-label": [s.side, price, s.type, `${s.area}, ${s.city}`].filter(Boolean).join(" · ")});
    const cx = x(s.lng), cy = y(s.lat);
    el("circle", {class: "glow", fill: "url(#sold-glow)", cx, cy, r: 58, style: `--d:${(i * .55).toFixed(2)}s`}, pin);
    el("circle", {class: "dot", cx, cy, r: 7}, pin);
    if (price) {
      const [dx, dy] = s.tag || [0, -40], w = price.length * 12 + 26;
      const t = el("g", {class: "tag"}, pin);
      el("rect", { x: cx + dx - w / 2, y: cy + dy - 19, width: w, height: 38, rx: 19}, t);
      el("text", {class: "price", x: cx + dx, y: cy + dy + 7, "text-anchor": "middle"}, t).textContent = price;
    }
    let li = null;
    if (list) {
      li = document.createElement("li");
      const add = (tag, cls, text) => { const e = document.createElement(tag); e.className = cls; e.textContent = text; li.append(e); };
      add("span", "deal", s.side);
      if (price) add("b", "amount", price);
      add("span", "area", `${s.area}, ${s.city}`);
      add("span", "type", s.type);
      list.appendChild(li);
    }
    return {pin, li};
  });
  const on = (i, v) => { items[i].pin.classList.toggle("on", v); if (items[i].li) items[i].li.classList.toggle("on", v); };
  items.forEach(({pin, li}, i) => {
    [pin, li].filter(Boolean).forEach(n => {
      n.addEventListener("mouseenter", () => on(i, true)); n.addEventListener("mouseleave", () => on(i, false));
      n.addEventListener("focus", () => on(i, true)); n.addEventListener("blur", () => on(i, false));
    });
    pin.addEventListener("click", () => { const v = !pin.classList.contains("on"); items.forEach((_, j) => on(j, false)); on(i, v); });
  });
})();
