// Navbar: sticks to the top, blurs once the page moves, marks the section being read, and folds into a menu on small screens.
(() => {
  const bar = document.querySelector(".bar"), menu = document.getElementById("menu"), burger = document.getElementById("burger");
  const onScroll = () => bar.classList.toggle("scrolled", scrollY > 8);
  addEventListener("scroll", onScroll, { passive: true }); onScroll();
  const open = on => { menu.classList.toggle("buka", on); burger.setAttribute("aria-expanded", String(on)); };
  burger.addEventListener("click", () => open(!menu.classList.contains("buka")));
  menu.addEventListener("click", e => { if (e.target.closest("a")) open(false); });
  addEventListener("keydown", e => { if (e.key === "Escape" && menu.classList.contains("buka")) { open(false); burger.focus(); } });
  document.addEventListener("click", e => { if (!bar.contains(e.target)) open(false); });
  // links that point at a section of this page light up while that section is in the middle of the screen
  const links = [...menu.querySelectorAll('a[href^="#"]')], map = new Map(links.map(a => [document.querySelector(a.getAttribute("href")), a]));
  map.delete(null);
  if (map.size) {
    const inView = new Set();
    const mark = () => { links.forEach(a => a.removeAttribute("aria-current")); for (const [s, a] of map) if (inView.has(s)) a.setAttribute("aria-current", "true"); };
    const io = new IntersectionObserver(es => { es.forEach(e => e.isIntersecting ? inView.add(e.target) : inView.delete(e.target)); mark(); }, { rootMargin: "-45% 0px -50% 0px" });
    map.forEach((a, s) => io.observe(s));
  }
})();
