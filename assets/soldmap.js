/* Sold map on the home page: a dark map of the GTA with a light on each neighbourhood where Gentian helped a client buy or sell.
   To add a deal, add a line to SOLD. Use the neighbourhood's centre, not the house (lat/lng from any map, 3 decimals is plenty).
   A home outside the map window still shows in the list, just without a light.
   No street addresses or dates here. Add a price only with the written consent of both buyer and seller (RECO); leave it out and the home shows without one. */
(() => {
  const SOLD = [
    {area: "Bayview Village", city: "Toronto",     type: "2-bed condo",       side: "Bought", price: 545000, lat: 43.768, lng: -79.383},
    {area: "Churchill Meadows", city: "Mississauga", type: "4-bed semi",      side: "Bought", price: 985000, lat: 43.546, lng: -79.720},
    {area: "Southgate", city: "Brampton",          type: "Townhouse",         side: "Sold",   price: 513000, lat: 43.697, lng: -79.732},
    {area: "Walker", city: "Milton",               type: "Detached home",     side: "Bought", price: 1415000, lat: 43.495, lng: -79.858},
    {area: "Stoney Creek", city: "Hamilton",       type: "Bungalow",          side: "Bought", price: 1015000, lat: 43.188, lng: -79.788},
    {area: "Fletcher's West", city: "Brampton",    type: "Detached home",     side: "Sold",   price: 1198000, lat: 43.662, lng: -79.762},
    {area: "Bram East", city: "Brampton",          type: "Detached home",     side: "Bought", price: 1540000, lat: 43.775, lng: -79.655},
    {area: "Bowmanville", city: "Clarington",      type: "Detached home",     side: "Sold",   price: 1205000, lat: 43.913, lng: -78.688}, // east of the map: listed without a light
    {area: "Central Park", city: "Brampton",       type: "Detached home",     side: "Sold",   price: 850000, lat: 43.735, lng: -79.722},
    {area: "Concord", city: "Vaughan",             type: "2-bed condo",       side: "Sold",   price: 720000, lat: 43.797, lng: -79.500},
    {area: "Northwest Brampton", city: "Brampton", type: "Townhouse",         side: "Bought", price: 746000, lat: 43.699, lng: -79.852},
    {area: "York University Heights", city: "Toronto", type: "3-bed condo",   side: "Sold",   price: 560000, lat: 43.762, lng: -79.489},
    {area: "Northwest Brampton", city: "Brampton", type: "Townhouse",         side: "Bought", price: 850000, lat: 43.676, lng: -79.836},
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
  const items = SOLD.map((s, i) => {
    const deal = s.price ? `${s.side} $${s.price.toLocaleString("en-CA")}` : s.side;
    const onMap = s.lng > west && s.lng < east && s.lat > south && s.lat < north;
    const pin = !onMap ? null : el("g", {class: "pin", tabindex: 0, role: "img", "aria-label": `${deal} · ${s.type} · ${s.area}, ${s.city}`});
    if (pin) {
      const cx = x(s.lng), cy = y(s.lat);
      el("circle", {class: "glow", cx, cy, r: 58, style: `--d:${(i * .55).toFixed(2)}s`}, pin);
      el("circle", {class: "dot", cx, cy, r: 6}, pin);
      const label = el("text", {class: "label", x: cx, y: cy - 18, "text-anchor": cx > W - 160 ? "end" : cx < 160 ? "start" : "middle"}, pin);
      label.textContent = `${s.area} · ${deal}`;
    }
    let li = null;
    if (list) {
      li = document.createElement("li");
      const b = document.createElement("b"); b.textContent = s.area.includes(s.city) ? s.area : `${s.area}, ${s.city}`;
      const sp = document.createElement("span"); sp.textContent = `${s.type} · ${deal}`;
      const mid = document.createElement("div"); mid.append(b);
      li.append(mid, sp); list.appendChild(li);
    }
    return {pin, li};
  });
  const on = (i, v) => [items[i].pin, items[i].li].forEach(n => n && n.classList.toggle("on", v));
  items.forEach(({pin, li}, i) => {
    [pin, li].filter(Boolean).forEach(n => {
      n.addEventListener("mouseenter", () => on(i, true)); n.addEventListener("mouseleave", () => on(i, false));
      n.addEventListener("focus", () => on(i, true)); n.addEventListener("blur", () => on(i, false));
    });
    if (pin) pin.addEventListener("click", () => { const v = !pin.classList.contains("on"); items.forEach((_, j) => on(j, false)); on(i, v); });
  });
})();
