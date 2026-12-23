const $ = id => document.getElementById(id), STEP = 40;
let watch; try { watch = new Set(JSON.parse(localStorage.getItem("watch")) || []); } catch { watch = new Set(); }
let assets = [], shown = STEP, turn = 0, active = (new URLSearchParams(location.search).get("t") || "").toUpperCase();
const EXPLORER = { ethereum: "https://etherscan.io/token/" };
const SHADE = { robinhood: "#e9b44c", ondo: "#fff", xstocks: "#f3bcb8", paxos: "#e9b44c", tether: "#f3bcb8", reference: "#fff" };

/** Recorded price per share, one line per issuer, labelled at its end. */
function chart(points) {
  const NS = "http://www.w3.org/2000/svg", s = (t, a, txt) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); if (txt) e.textContent = txt; return e; };
  const xs = points.map(p => p.at), ys = points.map(p => p.price), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  if (points.length < 2 || x1 === x0) return el("p", { textContent: "Price history appears here once a few updates are recorded." });
  const X = t => 4 + (t - x0) / (x1 - x0) * 226, Y = p => y1 === y0 ? 65 : 120 - (p - y0) / (y1 - y0) * 105;
  const svg = s("svg", { viewBox: "0 0 320 150", role: "img", "aria-label": `Price per share, from ${usd(y0)} to ${usd(y1)}` });
  const lines = Object.entries(Object.groupBy(points, p => p.issuer)).map(([id, r]) => ({ id, r, y: Y(r.at(-1).price) })).sort((a, b) => a.y - b.y);
  let last = -20;
  for (const { id, r, y } of lines) {
    svg.append(s("polyline", { points: r.map(p => `${X(p.at).toFixed(1)},${Y(p.price).toFixed(1)}`).join(" "), fill: "none", stroke: SHADE[id], "stroke-width": 2, "stroke-linejoin": "round", ...(id === "reference" ? { "stroke-dasharray": "5 4", opacity: .8 } : {}) }));
    last = Math.max(y + 4, last + 15); svg.append(s("text", { x: 238, y: last, fill: SHADE[id], "font-size": 13 }, NAMES[id] ?? id));
  }
  svg.append(s("text", { x: 4, y: 146, fill: "#fff", "font-size": 12 }, new Date(x0 * 1000).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric" }) + " to now"));
  return svg;
}
async function detail() {
  const mine = ++turn, box = $("rinci"), T = encodeURIComponent(active);
  try {
    const [d, h, ac] = await Promise.all([api(`compare?ticker=${T}&amount=1000`), api(`history?ticker=${T}&days=7`), api(`actions?ticker=${T}`)]);
    if (mine !== turn) return;
    const unit = d.unit === "oz" ? "oz" : "shares", one = d.unit === "oz" ? "ounce" : "share", day = t => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric" });
    const notes = [...ac.scheduled.map(x => `${x.issuerName} will change ${unit} per token from ${num(x.from, 4)} to ${num(x.to, 4)}${x.at ? " on " + day(x.at) : ""}.`),
      ...ac.changes.slice(-3).map(x => `${NAMES[x.issuer] ?? x.issuer} changed ${unit} per token from ${num(x.from, 4)} to ${num(x.to, 4)} on ${day(x.at)}.`)];
    box.replaceChildren(el("h2", { textContent: d.ticker }), el("p", { textContent: `${d.name}. What $1,000 gets you, before fees.` }),
      ...notes.map(t => el("p", { className: "aviso", textContent: t })), chart(h.points),
      ...(d.reference ? [el("p", { className: "catatan", textContent: `Dashed line: ${d.reference.source}, ${usd(d.reference.price)}.` })] : []),
      el("ol", {}, ...d.quotes.map(q => el("li", {}, el("b", { textContent: q.shares ? `${num(q.shares, 4)} ${unit}` : "Not ranked" }), el("strong", {}, who(q.issuer, q.issuerName)),
        el("span", { textContent: q.unavailable ?? `${usd(q.pricePerShare)} per ${one}` }),
        ...(q.premiumPercent === null ? [] : [el("span", { textContent: `${q.premiumPercent >= 0 ? "+" : ""}${num(q.premiumPercent, 2)}% against the reference price` })]),
        el("span", { textContent: `${short(q.volume24h)} traded in 24 hours${q.thin ? ", so your price may differ a lot" : ""}` }),
        ...(q.paused === null ? [] : [el("span", { textContent: q.paused ? "Paused by the issuer" : "Not paused" })]),
        ...(q.networks?.length ? [el("span", { textContent: "Networks: " + q.networks.join(", ") })] : []),
        ...(q.minOrder ? [el("span", { textContent: `Issuer minimum order: ${usd(q.minOrder)}` })] : []),
        ...(q.address ? [el("span", {}, "Contract ", EXPLORER[q.chain] ? el("a", { href: EXPLORER[q.chain] + q.address, target: "_blank", rel: "noopener", textContent: q.address }) : q.address)] : [])))));
    if (!calm()) {
      enter(box, 0, 10);
      box.querySelectorAll("polyline").forEach((l, i) => {      // lines draw themselves in, the reference fades in
        if (l.hasAttribute("stroke-dasharray")) return void l.animate([{ opacity: 0 }, { opacity: .8 }], { duration: 900, delay: 500, easing: EASE, fill: "backwards" });
        const len = l.getTotalLength(); l.style.strokeDasharray = len;
        l.animate([{ strokeDashoffset: len }, { strokeDashoffset: 0 }], { duration: 1200, delay: 120 * i, easing: EASE, fill: "backwards" });
      });
    }
  } catch (e) { if (mine === turn) box.replaceChildren(el("p", { textContent: e.message })); }
}
function list() {
  const c = $("cari").value.trim().toLowerCase(), who = $("penerbit").value, view = $("lihat").value;
  const r = assets.filter(a => `${a.ticker} ${a.name}`.toLowerCase().includes(c) && (!who || a.issuers.includes(who)) && (view === "watch" ? watch.has(a.ticker) : view === "all" || c || a.comparable > 1));
  $("daftar").replaceChildren(...r.slice(0, shown).map(a => {
    const open = el("button", { className: "pilih", type: "button", onclick() { active = a.ticker; history.replaceState(null, "", "?t=" + encodeURIComponent(a.ticker)); list(); detail(); if (innerWidth <= 860) $("rinci").scrollIntoView(); } }, el("b", { textContent: a.ticker }), a.name);
    const on = watch.has(a.ticker);
    const star = el("button", { className: "bintang", type: "button", textContent: on ? "★" : "☆", ariaLabel: "Watch " + a.ticker, ariaPressed: String(on), onclick() {
      on ? watch.delete(a.ticker) : watch.add(a.ticker);
      try { localStorage.setItem("watch", JSON.stringify([...watch])); } catch {}
      list(); document.querySelector(`[aria-label="Watch ${CSS.escape(a.ticker)}"]`)?.focus();
    } });
    const tr = el("tr", {}, el("th", { scope: "row" }, open), el("td", { textContent: a.issuers.length }), el("td", { textContent: a.lowest ? usd(a.lowest) : "Unknown" }), el("td", {}, star));
    if (a.ticker === active) { tr.setAttribute("aria-selected", "true"); open.setAttribute("aria-current", "true"); }
    return tr;
  }));
  $("lagi").hidden = r.length <= shown; $("kosong").hidden = r.length > 0;
  $("kosong").textContent = view === "watch" && !watch.size ? "Your watchlist is empty. Press the star next to an asset to save it." : "No assets match. Try another name or change the filters.";
}
["cari", "penerbit", "lihat"].forEach(i => $(i).addEventListener("input", () => { shown = STEP; list(); }));
$("lagi").addEventListener("click", () => { shown += STEP; list(); });
const load = async () => { assets = await loadAssets(() => { $("kosong").textContent = "Collecting the first prices. This takes about a minute."; }); if (!assets.some(a => a.ticker === active)) active = assets.find(a => a.comparable > 1)?.ticker ?? assets[0].ticker; list(); detail(); };
load().catch(e => { $("kosong").hidden = false; $("kosong").textContent = e.message; });
setInterval(() => load().catch(() => {}), 5 * 60e3);
