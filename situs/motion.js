// Ambient motion: looping 3D videos play only while they are on screen, and one switch pauses them all.
// Content below the fold eases in once. Nothing here is required: without it the page is complete and still.
(() => {
  const KEY = "ambient-motion", reduced = { get matches() { return calm(); } };
  let saved = null; try { saved = localStorage.getItem(KEY); } catch {}
  let on = saved ? saved === "on" : !reduced.matches;
  // Safari does not render transparent WebM, so it keeps the still image.
  const ok = !!document.createElement("video").canPlayType('video/webm; codecs="vp9"') && !/^((?!chrome|android).)*safari/i.test(navigator.userAgent);
  const videos = [...document.querySelectorAll("video[data-ambient]")], buttons = [...document.querySelectorAll("[data-motion-toggle]")], seen = new Set();

  const gone = v => { v.remove(); if (!document.querySelector("video[data-ambient]")) buttons.forEach(x => { x.hidden = true; }); };   // a video that cannot load leaves the still image
  const sync = v => { if (on && seen.has(v) && !document.hidden) v.play().catch(() => {}); else v.pause(); };
  const label = () => buttons.forEach(b => { b.hidden = !videos.length; b.textContent = on ? "Pause motion" : "Play motion"; b.setAttribute("aria-pressed", String(!on)); });
  document.documentElement.classList.toggle("still", !on);
  if (!ok) videos.forEach(v => v.remove());
  else {
    const io = new IntersectionObserver(es => es.forEach(e => { e.isIntersecting ? seen.add(e.target) : seen.delete(e.target); sync(e.target); }), { threshold: .15 });
    for (const v of videos) {
      const ready = () => v.closest(".stage")?.classList.add("has-video");
      v.readyState >= 2 ? ready() : v.addEventListener("loadeddata", ready, { once: true });
      v.querySelectorAll("source").forEach(src => src.addEventListener("error", () => gone(v)));
      io.observe(v);
    }
    addEventListener("load", () => videos.forEach(v => { if (v.isConnected && v.networkState === HTMLMediaElement.NETWORK_NO_SOURCE) gone(v); }));
    document.addEventListener("visibilitychange", () => videos.forEach(sync));
  }
  buttons.forEach(b => b.addEventListener("click", () => {
    on = !on; try { localStorage.setItem(KEY, on ? "on" : "off"); } catch {}
    document.documentElement.classList.toggle("still", !on); videos.forEach(sync); label();
  }));
  label();

  // one soft entrance per block, in reading order
  document.querySelectorAll("[data-stagger]").forEach(c => [...c.children].forEach((k, i) => { k.dataset.reveal = ""; k.style.setProperty("--d", i * 110 + "ms"); }));
  const items = [...document.querySelectorAll("[data-reveal]")];
  if (!reduced.matches && "IntersectionObserver" in window && items.length) {
    document.documentElement.classList.add("rv-on");
    const ro = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add("in"); ro.unobserve(e.target); } }), { rootMargin: "0px 0px -8% 0px", threshold: .12 });
    items.forEach(i => ro.observe(i));
  }

  // A statement whose words light up one by one as you scroll through it
  document.querySelectorAll("[data-scrub]").forEach(p => {
    const words = p.textContent.trim().split(/\s+/); p.textContent = "";
    words.forEach((w, i) => { const s = document.createElement("span"); s.className = "kata"; s.textContent = w; p.append(s, i < words.length - 1 ? " " : ""); });
    const spans = [...p.children]; let busy = 0;
    const paint = () => {
      busy = 0; const r = p.getBoundingClientRect(), vh = innerHeight;
      const prog = Math.min(1, Math.max(0, (vh * .85 - r.top) / (r.height + vh * .4)));
      spans.forEach((s, i) => { s.style.opacity = (.16 + .84 * Math.min(1, Math.max(0, prog * (spans.length + 3) - i))).toFixed(3); });
    };
    addEventListener("scroll", () => { if (!busy) busy = requestAnimationFrame(paint); }, { passive: true }); addEventListener("resize", paint); paint();
  });
})();
