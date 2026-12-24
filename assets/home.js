/* Shared section behaviour (home, selling and calculator pages): before/after slider, selling-plan tabs,
   net proceeds calculator, reviews carousel, and links that pre-pick a reason on the contact form. */
(() => {
  const $ = id => document.getElementById(id);

  // old links to home page sections that now have their own pages
  const moved = {"#selling": "/selling/", "#approach": "/selling/", "#process": "/selling/#process", "#prep": "/selling/#prep",
    "#proceeds": "/calculators/#proceeds", "#buying": "/buying/", "#journal": "/blog/"};
  if ((location.pathname === "/" || location.pathname.endsWith("/index.html")) && moved[location.hash] && !$(location.hash.slice(1))) {
    location.replace(moved[location.hash]); return;
  }

  // hero walk-through video: loads only after the page has finished loading, never with reduced motion or data saver.
  // Near the end it fades back to the opening photo, which is its first frame, so the loop has no jump.
  const vid = document.querySelector(".hero-video");
  if (vid) {
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches || (navigator.connection && navigator.connection.saveData);
    const btn = document.querySelector(".hero-pause");
    const start = () => {
      vid.src = matchMedia("(max-width: 860px)").matches ? vid.dataset.srcPhone : vid.dataset.src;
      vid.addEventListener("timeupdate", () => {
        const end = vid.duration && vid.currentTime > vid.duration - .9;
        vid.classList.toggle("on", !end && vid.currentTime > .05);
      });
      vid.play().then(() => { if (btn) btn.hidden = false; }).catch(() => {});
    };
    if (!calm) document.readyState === "complete" ? setTimeout(start, 300) : addEventListener("load", () => setTimeout(start, 300));
    if (btn) btn.addEventListener("click", () => {
      const p = !vid.paused; p ? vid.pause() : vid.play();
      btn.classList.toggle("paused", p);
      btn.setAttribute("aria-label", p ? "Play the background video" : "Pause the background video");
    });
  }

  // links like "What's my home worth?" pre-select the matching option on the contact form
  document.querySelectorAll("[data-reason]").forEach(a => a.addEventListener("click", () => {
    const r = document.querySelector(`#contact input[name="reason"][value="${a.dataset.reason}"]`);
    if (r) r.checked = true;
    // "Ask about this home" also starts the message, unless the visitor has typed their own
    const m = $("c-msg");
    if (a.dataset.message && m && (!m.value.trim() || m.value === m.dataset.filled)) m.value = m.dataset.filled = a.dataset.message;
  }));

  // before / after slider
  const frame = $("compare");
  if (frame) {
    const range = frame.querySelector("input");
    const set = v => frame.style.setProperty("--pos", v + "%");
    range.addEventListener("input", () => set(range.value));
    set(range.value);
  }

  // selling plan: busy / slower market tabs
  const tabs = [...document.querySelectorAll('#selling [role="tab"]')];
  const pick = t => tabs.forEach(b => {
    const on = b === t;
    b.setAttribute("aria-selected", on); b.tabIndex = on ? 0 : -1;
    $(b.getAttribute("aria-controls")).hidden = !on;
  });
  tabs.forEach((t, i) => {
    t.addEventListener("click", () => pick(t));
    t.addEventListener("keydown", e => {
      const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (d) { const n = tabs[(i + d + tabs.length) % tabs.length]; pick(n); n.focus(); }
    });
  });

  // net proceeds calculator
  if ($("calc")) {
    const money = new Intl.NumberFormat("en-CA", {style: "currency", currency: "CAD", maximumFractionDigits: 0});
    const num = id => parseFloat($(id).value.replace(/[^\d.]/g, "")) || 0;
    const ids = ["k-price", "k-mort", "k-pen", "k-legal", "k-other"];
    const out = (id, v, neg) => { $(id).textContent = (neg && v ? "−" : "") + money.format(Math.abs(v)); };
    const calc = () => {
      const price = num("k-price"), mort = num("k-mort"), rate = Math.min(num("k-rate"), 100), pen = num("k-pen"),
            legal = num("k-legal"), other = num("k-other");
      const comm = price * rate / 100, hst = comm * .13, net = price - mort - comm - hst - pen - legal - other;
      $("k-net").textContent = (net < 0 ? "−" : "") + money.format(Math.abs(net));
      out("k-o-price", price); out("k-o-mort", mort, 1); out("k-o-comm", comm, 1); out("k-o-hst", hst, 1);
      out("k-o-pen", pen, 1); out("k-o-legal", legal, 1); out("k-o-other", other, 1);
      $("k-o-rate").textContent = (+rate.toFixed(2)) + "%";
      $("k-nudge").textContent = `Every extra $10,000 in sale price puts about ${money.format(10000 * (1 - rate / 100 * 1.13))} more in your pocket.`;
    };
    ids.forEach(id => {
      const el = $(id);
      el.addEventListener("input", calc);
      el.addEventListener("blur", () => { const v = num(id); el.value = v ? Math.round(v).toLocaleString("en-CA") : "0"; });
    });
    $("k-rate").addEventListener("input", calc);
    calc();
  }

  // reviews carousel arrows
  const track = $("rev-track");
  if (track) document.querySelectorAll("#reviews .arrow").forEach(b => b.addEventListener("click", () => {
    const card = track.querySelector(".review");
    const step = card ? card.getBoundingClientRect().width + 16 : track.clientWidth * .8;
    track.scrollBy({left: step * +b.dataset.dir, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"});
  }));
})();
