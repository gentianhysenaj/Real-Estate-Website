/* Small shared behaviour for every page: the mobile menu, the Sell and Buy menus, the current page in the menu,
   the year in the footer and soft scroll reveals. */
(() => {
  document.documentElement.classList.add("js");

  // mobile menu
  const btn = document.querySelector(".menu-btn");
  if (btn) {
    const close = () => { document.body.classList.remove("menu-open"); btn.setAttribute("aria-expanded", "false"); };
    btn.addEventListener("click", () => {
      const open = document.body.classList.toggle("menu-open");
      btn.setAttribute("aria-expanded", String(open));
    });
    document.querySelectorAll("nav.main a").forEach(a => a.addEventListener("click", close));
    addEventListener("keydown", e => { if (e.key === "Escape") close(); });
  }

  // Sell and Buy menus: open on click or tap (and on hover with a mouse, in CSS); Escape or a click elsewhere closes them
  const dds = [...document.querySelectorAll(".dd")];
  const shut = except => dds.forEach(d => { if (d !== except) { d.classList.remove("open"); d.querySelector(".dd-btn").setAttribute("aria-expanded", "false"); } });
  dds.forEach(d => {
    const b = d.querySelector(".dd-btn");
    b.addEventListener("click", e => { e.stopPropagation(); const o = d.classList.toggle("open"); b.setAttribute("aria-expanded", String(o)); shut(d); });
    d.addEventListener("focusout", e => { if (!d.contains(e.relatedTarget)) shut(); });
  });
  document.addEventListener("click", () => shut());
  addEventListener("keydown", e => { if (e.key === "Escape") shut(); });

  // mark the page you're on in the menu
  const here = location.pathname.replace(/index\.html$/, "");
  document.querySelectorAll(".site-top nav.main a").forEach(a => {
    const p = new URL(a.href, location.href);
    if (!p.hash && !p.search && p.pathname === here && here !== "/") {
      a.setAttribute("aria-current", "page");
      const dd = a.closest(".dd"); if (dd) dd.querySelector(".dd-btn").classList.add("current");
    }
  });
  if (here.startsWith("/blog/")) document.querySelectorAll('.site-top nav.main>a[href="/blog/"]').forEach(a => a.setAttribute("aria-current", "page"));

  // the home page header is clear over the hero until the page scrolls
  if (document.body.classList.contains("home")) {
    const top = () => document.body.classList.toggle("scrolled", scrollY > 24);
    addEventListener("scroll", top, {passive: true}); top();
  }

  document.querySelectorAll(".yr").forEach(e => { e.textContent = new Date().getFullYear(); });

  // reveal: children of [data-reveal] rise into place, one after another, when they come into view
  const els = document.querySelectorAll("[data-reveal]");
  els.forEach(el => [...el.children].forEach((c, i) => c.style.setProperty("--i", i)));
  if (!("IntersectionObserver" in window)) { els.forEach(el => el.classList.add("in")); return; }
  const io = new IntersectionObserver(entries => entries.forEach(e => {
    if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
  }), {rootMargin: "0px 0px -12% 0px", threshold: .08});
  els.forEach(el => io.observe(el));
})();
