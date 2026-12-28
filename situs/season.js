// Christmas look: on from 20 to 25 December by the visitor's clock, then the usual look returns by itself. Add ?season=christmas or ?season=none to preview.
(() => {
  const now = new Date(), ask = new URLSearchParams(location.search).get("season");
  if (ask === "none" || (ask !== "christmas" && !(now.getMonth() === 11 && now.getDate() >= 20 && now.getDate() <= 25))) return;
  document.documentElement.classList.add("natal");
  const swap = () => {   // runs while the page is still being read, so the usual pictures do not flash first
    for (const i of document.querySelectorAll('img[src="img/logo-3d.webp"]')) i.src = "img/logo-xmas.webp";
    const cat = document.querySelector('#cat[href="img/cat-front.webp"]');
    if (cat) for (const [k, v] of Object.entries({ href: "img/cat-xmas.webp", x: 155.24, y: -41.14, width: 312.35, height: 412.90 })) cat.setAttribute(k, v);
    for (const i of document.querySelectorAll('link[href="img/icon.png"]')) i.href = "img/icon-xmas.png";
    const side = document.querySelector('img[src="img/cat-side.webp"]'); if (side) { side.height = 1111; side.src = "img/cat-side-xmas.webp"; }
    const film = document.querySelector('source[src="img/cat-loop.webm"]'); if (film) { film.src = "img/cat-loop-xmas.webm"; film.parentNode.load(); }
  };
  const watch = new MutationObserver(swap); watch.observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener("DOMContentLoaded", () => { watch.disconnect(); swap(); });
})();
