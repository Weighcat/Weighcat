const $ = id => document.getElementById(id);
let assets = [], turn = 0, timer, shown = "";

let tiltTurn = 0;
const still = () => calm() || document.documentElement.classList.contains("still");
function tilt(first, second) {
  // pans stay in alphabetical order, so only the tilt changes
  const [l, r] = second ? [first, second].sort((a, b) => a.issuer.localeCompare(b.issuer)) : [first, null];
  const gap = r ? (l.shares - r.shares) / second.shares * 100 : 0;
  const deg = gap ? -Math.sign(gap) * Math.min(11, 3 + Math.abs(gap) * 5) : 0, rad = deg * Math.PI / 180, mine = ++tiltTurn;
  const apply = () => {
    if (mine !== tiltTurn) return;                   // a newer choice replaced this one
    $("lengan").style.transform = `rotate(${deg}deg)`;
    for (const [id, q, side] of [["kiri", l, -1], ["kanan", r, 1]]) {
      $(id).style.transform = `translate(${side * 210 * (Math.cos(rad) - 1)}px, ${side * 210 * Math.sin(rad)}px)`;
      $(id).querySelector("text").textContent = q?.issuerName ?? "";
    }
  };
  apply();
}
function find(text) {
  const t = text.trim().toLowerCase(); if (!t) return null;
  return assets.find(a => a.ticker.toLowerCase() === t.split(",")[0]) || assets.find(a => a.name.toLowerCase().startsWith(t)) || assets.find(a => a.name.toLowerCase().includes(t));
}
async function weigh() {
  const mine = ++turn, say = (...x) => $("hasil").replaceChildren(...x), asset = find($("aset").value);
  if (!asset) return say("No stock matches that. Try a ticker such as AAPL or a company name.");
  if (!$("uang").checkValidity()) return say("Enter an amount between $10 and $1,000,000.");
  try {
    const d = await api(`compare?ticker=${encodeURIComponent(asset.ticker)}&amount=${+$("uang").value}`);
    if (mine !== turn) return;                       // a newer choice is already loading
    const ok = d.quotes.filter(q => q.shares), [a, b] = ok;
    if (!a) say(`No issuer of ${d.name} has a usable price right now.`);
    else say(el("strong", { textContent: `${a.issuerName} gets you ${qty(d, a.shares)}` }), b ? `, ${num(d.leadPercent, 2)}% more than ${b.issuerName}.` : ". No other issuer can be compared right now.");
    const key = d.ticker + d.amount, fresh = key !== shown;   // animate a new choice, not the quiet live refresh
    shown = key; tilt(a ?? { issuer: "", shares: 0 }, b);
    if (fresh) enter($("hasil"));
  } catch (e) { if (mine === turn) say(e.message); }
}
const soon = () => { clearTimeout(timer); timer = setTimeout(weigh, 250); };
$("aset").addEventListener("input", soon); $("uang").addEventListener("input", soon);
$("aset").addEventListener("focus", e => e.target.select());

// Stock picker: our own list instead of the browser's datalist, so it shows ticker, name and issuer count.
let hits = [], mark = -1, typed = false;
const box = $("pilihan"), field = $("aset");
function close() { box.hidden = true; field.setAttribute("aria-expanded", "false"); field.removeAttribute("aria-activedescendant"); mark = -1; }
function option(a, i) {
  const li = el("li", { id: "p" + i }, el("b", { textContent: a.ticker }), el("span", { textContent: a.name }), el("em", { textContent: `${a.comparable} issuers` }));
  li.setAttribute("role", "option"); li.setAttribute("aria-selected", String(i === 0)); return li;
}
function paint() {
  const q = typed ? field.value.trim().toLowerCase() : "", pool = assets.filter(a => a.comparable > 1);
  const rank = a => { const t = a.ticker.toLowerCase(), n = a.name.toLowerCase(); return t === q ? 0 : t.startsWith(q) ? 1 : n.startsWith(q) ? 2 : 3; };
  hits = (q ? pool.filter(a => a.ticker.toLowerCase().startsWith(q) || (q.length > 1 && a.name.toLowerCase().includes(q))) : pool)
    .sort((a, b) => (q ? rank(a) - rank(b) : 0) || a.ticker.localeCompare(b.ticker)).slice(0, 8);
  mark = hits.length ? 0 : -1;
  box.replaceChildren(...(hits.length ? hits.map(option) : [el("li", { className: "kosong", textContent: "No stock matches that." })]));
  box.hidden = false; field.setAttribute("aria-expanded", "true");
  if (mark >= 0) field.setAttribute("aria-activedescendant", "p0");
}
function move(to) {
  if (!hits.length) return; mark = (to + hits.length) % hits.length;
  [...box.children].forEach((li, i) => li.setAttribute("aria-selected", String(i === mark)));
  field.setAttribute("aria-activedescendant", "p" + mark); box.children[mark].scrollIntoView({ block: "nearest" });
}
function choose(i) { if (hits[i]) { field.value = hits[i].ticker; typed = false; close(); weigh(); } }
field.addEventListener("input", () => { typed = true; paint(); });
field.addEventListener("focus", () => { typed = false; if (assets.length) paint(); });
field.addEventListener("blur", close);
field.addEventListener("keydown", e => {
  if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (box.hidden) paint(); else move(mark + (e.key === "ArrowDown" ? 1 : -1)); }
  else if (e.key === "Enter" && !box.hidden && hits.length && typed) { e.preventDefault(); choose(mark); }
  else if (e.key === "Escape" && !box.hidden) { e.preventDefault(); close(); }
});
box.addEventListener("mousedown", e => { e.preventDefault(); const li = e.target.closest("li[role=option]"); if (li) choose([...box.children].indexOf(li)); });
$("form").addEventListener("submit", e => { e.preventDefault(); weigh(); });
loadAssets(() => { $("hasil").textContent = "Collecting the first prices. This takes about a minute."; }).then(list => {
  assets = list;
  $("lainnya").append(...list.filter(a => a.comparable > 1 && !TABS.includes(a.ticker)).map(a => el("option", { value: a.ticker, textContent: `${a.ticker}, ${a.name}` })));
  weigh(); example(current); setInterval(() => { if (!document.hidden) weigh(); }, 15e3);
}).catch(e => { $("hasil").textContent = e.message; });

$("balik").addEventListener("click", e => {
  e.preventDefault(); scrollTo({ top: 0, behavior: calm() ? "auto" : "smooth" });
  setTimeout(() => $("aset").focus({ preventScroll: true }), calm() ? 0 : 500);
});

// The example table: pick a stock, see each issuer's price for one share.
const TABS = ["AAPL", "NVDA", "TSLA", "SPY", "XAU"]; const lilin = candleChart({ onTick: () => example(current, true) }); $("lilin").append(lilin.host); let current = "AAPL", shownTable = "", tableTurn = 0;
async function example(t, quiet = false) {
  current = t; const mine = ++tableTurn;
  try {
    const d = await api(`compare?ticker=${encodeURIComponent(t)}&amount=1000`);
    if (mine !== tableTurn) return;
    const [a, b] = d.quotes.filter(q => q.shares), U = d.unit === "oz" ? ["Ounces", "ounce"] : ["Shares", "share"];
    [...$("kepalaTabel").querySelectorAll("th")].forEach((th, i) => { th.textContent = ["Issuer", `${U[0]} per token`, `Price per ${U[1]}`, "24h volume", `${U[0]} you get`][i]; });
    $("judulTabel").textContent = `${d.ticker}, ${d.name}. What $1,000 gets you.`;
    $("tabel").replaceChildren(...d.quotes.map(q => el("tr", { className: q === a && b ? "menang" : "" },
      el("th", { scope: "row" }, who(q.issuer, q.issuerName + (q === a && b ? " (most shares)" : ""))),
      ...[q.sharesPerToken ? num(q.sharesPerToken, 4) : "Unknown", q.pricePerShare ? usd(q.pricePerShare) : "Unknown", short(q.volume24h), q.shares ? num(q.shares, 4) : q.unavailable].map(x => el("td", { textContent: x })))));
    if (!quiet || shownTable !== d.ticker) { shownTable = d.ticker; lilin.show(d); [...$("tabel").children].forEach((r, i) => enter(r, 70 * i, 6)); }
  } catch (e) { if (mine === tableTurn) $("tabel").replaceChildren(el("tr", {}, el("td", { colSpan: 5, textContent: e.message }))); }
}
$("tabs").addEventListener("click", e => {
  const b = e.target.closest("button[data-t]"); if (!b) return;
  $("tabs").querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", String(x === b))); $("lainnya").value = ""; example(b.dataset.t);
});
$("lainnya").addEventListener("change", e => { if (!e.target.value) return; $("tabs").querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", "false")); example(e.target.value); });

// Roadmap: a row of stops that snap into place, with previous, next and one dot per stop.
const track = $("jalur"), stops = [...track.children], gap = () => stops[1].offsetLeft - stops[0].offsetLeft;
const at = () => track.scrollLeft + track.clientWidth >= track.scrollWidth - 4 ? stops.length - 1 : Math.round(track.scrollLeft / gap());
const go = i => track.scrollTo({ left: Math.max(0, Math.min(stops.length - 1, i)) * gap(), behavior: calm() ? "auto" : "smooth" });
stops.forEach((s, i) => $("titik").append(el("button", { type: "button", ariaLabel: `Stop ${i + 1}: ${s.querySelector("h3").textContent}`, onclick: () => go(i) })));
const syncStops = () => { const i = at(); [...$("titik").children].forEach((d, k) => k === i ? d.setAttribute("aria-current", "true") : d.removeAttribute("aria-current")); $("sebelum").disabled = i <= 0; $("sesudah").disabled = i >= stops.length - 1; };
track.addEventListener("scroll", () => requestAnimationFrame(syncStops), { passive: true });
$("sebelum").addEventListener("click", () => go(at() - 1)); $("sesudah").addEventListener("click", () => go(at() + 1)); syncStops();

// A quiet demo: until you touch the form, the hero steps through a few stocks so the scale keeps moving.
let touched = false;
["focusin", "pointerdown", "keydown"].forEach(ev => $("form").addEventListener(ev, () => { touched = true; }));
setInterval(() => {
  if (touched || still() || document.hidden || document.querySelector(".dasar").getBoundingClientRect().bottom < 120) return;
  const pool = ["AAPL", "NVDA", "TSLA", "SPY", "XAU", "MSFT", "GOOGL"].filter(t => assets.some(a => a.ticker === t && a.comparable > 1));
  if (pool.length < 2) return;
  $("aset").value = pool[(pool.indexOf(find($("aset").value)?.ticker) + 1) % pool.length]; weigh();
}, 6000);

// The cat and the coins drift a little against each other as the pointer moves, which gives the scene depth.
const hero = document.querySelector(".dasar");
if (matchMedia("(pointer: fine)").matches && !calm()) {
  let frame = 0;
  hero.addEventListener("pointermove", e => {
    if (still()) return; cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => { const r = hero.getBoundingClientRect(); hero.style.setProperty("--px", ((e.clientX - r.left) / r.width * 2 - 1).toFixed(3)); hero.style.setProperty("--py", ((e.clientY - r.top) / r.height * 2 - 1).toFixed(3)); });
  });
  hero.addEventListener("pointerleave", () => { hero.style.setProperty("--px", 0); hero.style.setProperty("--py", 0); });
}

// Scroll choreography: as the page moves past the hero, the words leave and fade, the cat and the coins lag behind, and loose coins spin down.
(() => {
  let target = 0, shownSp = 0, raf = 0;
  const read = () => { target = still() ? 0 : Math.min(1, Math.max(0, scrollY / hero.offsetHeight)); };
  const frame = () => {                                  // ease toward the scroll position so fast flicks stay smooth
    shownSp += (target - shownSp) * .14; if (Math.abs(target - shownSp) < .0005) shownSp = target;
    hero.style.setProperty("--sp", shownSp.toFixed(4)); raf = shownSp === target ? 0 : requestAnimationFrame(frame);
  };
  const go = () => { read(); if (!raf) raf = requestAnimationFrame(frame); };
  addEventListener("scroll", go, { passive: true }); addEventListener("resize", go);
  new MutationObserver(go).observe(document.documentElement, { attributes: true, attributeFilter: ["class"] }); go();
})();
