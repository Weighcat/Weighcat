// Live candles of one issuer's price per share. Used on Home and Markets.
// The server reads the newest price about every 15 seconds while someone is looking; this asks for it every 10.
const STEPS = { 5: "5m", 15: "15m", 60: "1h", 240: "4h" };
function candleChart({ lines = null, onTick = null } = {}) {
  const NS = "http://www.w3.org/2000/svg", s = (t, a, txt) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); if (txt) e.textContent = txt; return e; };
  let ticker = "", issuer = "", minutes = 15, data = null, timer = 0, turn = 0, pick = null, seen = false, choice = null, geo = null;
  const pills = label => el("div", { className: "lilin-pil", role: "group", ariaLabel: label });
  const people = pills("Issuer"), spans = pills("Candle length"), read = el("p", { className: "lilin-baca" }), live = el("p", { className: "lilin-live" }), stage = el("div", { className: "lilin-gambar" });
  const key = el("p", { className: "lilin-kunci" }, el("i", { className: "naik" }), "Price rose", el("i", { className: "turun" }), "Price fell");
  const host = el("div", { className: "lilin", ariaLive: "off" }, people, spans, read, stage, el("div", { className: "lilin-kaki" }, key, live));
  const time = (t, long) => new Date(t * 1000).toLocaleString("en-US", long ? { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" } : { hour: "numeric", minute: "2-digit" });
  for (const m in STEPS) spans.append(el("button", { type: "button", textContent: STEPS[m], ariaLabel: `${m >= 60 ? m / 60 + " hour" : m + " minute"} candles`, ariaPressed: String(+m === minutes), onclick() { minutes = +m; press(spans, this); pull(true); } }));
  const press = (g, b) => [...g.children].forEach(x => x.setAttribute("aria-pressed", String(x === b)));

  function say() {
    const list = geo?.list, k = list?.[pick ?? list.length - 1]; if (!k) return read.replaceChildren();
    read.replaceChildren(el("b", { textContent: time(k.at, true) }), ...[["Open", k.o], ["High", k.h], ["Low", k.l], ["Close", k.c]].map(([n, v]) => el("span", { textContent: `${n} ${usd(v)}` })));
  }
  function draw(fresh) {
    if (issuer === "all") return;
    const W = Math.round(stage.clientWidth), H = W < 560 ? 230 : 320, R = 62, B = 26, T = 10; if (!W || !data) return;
    const step = data.minutes * 60, all = data.candles;
    if (all.length < 2) { geo = null; read.replaceChildren(); return stage.replaceChildren(el("p", { textContent: "Candles appear here once a few prices are recorded." })); }
    const end = all.at(-1).at, room = Math.floor((W - R) / 11), first = Math.max(all[0].at, end - (room - 1) * step), list = all.filter(k => k.at >= first), n = (end - list[0].at) / step + 1, w = Math.min((W - R) / n, 64), body = Math.max(3, Math.min(w * .64, 26));
    let lo = Math.min(...list.map(k => k.l)), hi = Math.max(...list.map(k => k.h)); const pad = (hi - lo || hi * .002) * .08; lo -= pad; hi += pad;
    const X = k => (k.at - list[0].at) / step * w + w / 2, Y = p => T + (hi - p) / (hi - lo) * (H - T - B), up = data.candles.at(-1).c >= data.candles.at(-1).o;
    const svg = s("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: "img", tabindex: 0, "aria-label": `${NAMES[issuer]} ${ticker}, ${STEPS[minutes]} candles. Last price ${usd(data.price)}. Use the arrow keys to read each candle.` });
    const raw = (hi - lo) / 4, p10 = 10 ** Math.floor(Math.log10(raw)), nice = [1, 2, 5, 10].find(m => m * p10 >= raw) * p10, last = Y(data.price);
    for (let v = Math.ceil(lo / nice) * nice; v < hi; v += nice) { const y = Y(v); svg.append(s("line", { x1: 0, x2: W - R, y1: y, y2: y, class: "kisi" })); if (Math.abs(y - last) > 15) svg.append(s("text", { x: W, y: y + 4, "text-anchor": "end" }, usd(v))); }
    let free = -1; for (const k of list) { const x = X(k); if (x - 34 > free && x + 34 < W - R && k.at % (step * 4) === 0) { svg.append(s("text", { x, y: H - 6, "text-anchor": "middle" }, n * step > 2 * 86400 ? new Date(k.at * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : time(k.at))); free = x + 34; } }
    list.forEach((k, i) => {
      const x = X(k), a = Y(Math.max(k.o, k.c)), h = Math.max(2, Y(Math.min(k.o, k.c)) - a), g = s("g", { class: (k.c >= k.o ? "naik" : "turun") + (i === pick ? " pilihan-lilin" : "") });
      g.append(s("line", { x1: x, x2: x, y1: Y(k.h), y2: Y(k.l) }), s("rect", { x: x - body / 2, y: a, width: body, height: h, rx: Math.min(2.5, h / 2) })); svg.append(g);
      if (fresh && !calm()) g.animate([{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: 420, delay: Math.min(i * 9, 500), easing: EASE, fill: "backwards" });
    });
    svg.append(s("line", { x1: 0, x2: W - R, y1: last, y2: last, class: "kini" }), s("rect", { x: W - R + 2, y: last - 11, width: R - 2, height: 22, rx: 6, class: "kini-label " + (up ? "naik" : "turun") }), s("text", { x: W - 5, y: last + 4, "text-anchor": "end", class: "kini-teks " + (up ? "naik" : "turun") }, usd(data.price)));
    const at = e => { const x = e.clientX - svg.getBoundingClientRect().left; let b = 0; list.forEach((k, i) => { if (Math.abs(X(k) - x) < Math.abs(X(list[b]) - x)) b = i; }); mark(b); };
    const mark = i => { pick = i; svg.querySelectorAll("g").forEach((g, j) => g.classList.toggle("pilihan-lilin", j === i)); say(); };
    svg.addEventListener("pointermove", at); svg.addEventListener("pointerdown", at); svg.addEventListener("pointerleave", () => mark(null));
    svg.addEventListener("blur", () => mark(null));
    svg.addEventListener("keydown", e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!d) return; e.preventDefault(); mark(Math.min(list.length - 1, Math.max(0, (pick ?? list.length - 1) + d))); });
    if (pick !== null && pick >= list.length) pick = null;
    const focus = stage.contains(document.activeElement); geo = { list }; const kept = pick; stage.replaceChildren(svg); pick = kept; if (focus) svg.focus({ preventScroll: true }); pick = kept; say();
  }
  /** Say how old the price is, and never call it live when it is not. */
  function age() {
    if (!data?.updatedAt || issuer === "all") return;
    const t = Date.parse(data.updatedAt), old = Date.now() - t > 150e3; live.classList.toggle("lama", old);
    live.textContent = `${old ? "Delayed" : "Live"}, price from ${new Date(t).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit" })}`;
  }
  async function pull(fresh = false) {
    clearTimeout(timer); const mine = ++turn;
    try {
      if (issuer === "all") { if (fresh) stage.replaceChildren(lines()); }
      else if (issuer) { const d = await api(`candles?ticker=${encodeURIComponent(ticker)}&issuer=${issuer}&minutes=${minutes}`); if (mine !== turn) return; data = d; if (fresh) pick = null; draw(fresh); age(); }
      if (!fresh) onTick?.();
    } catch (e) { if (mine !== turn) return; if (fresh) { data = null; geo = null; read.replaceChildren(); live.textContent = ""; stage.replaceChildren(el("p", { textContent: e.message })); } else age(); }
    if (mine === turn && seen && !document.hidden) timer = setTimeout(pull, 10e3);
  }
  const wake = () => { if (seen && !document.hidden && ticker) pull(); else clearTimeout(timer); };
  new IntersectionObserver(es => { seen = es.at(-1).isIntersecting; wake(); }).observe(host);
  document.addEventListener("visibilitychange", wake);
  new ResizeObserver(() => { if (geo && stage.firstChild?.clientWidth !== stage.clientWidth) draw(); }).observe(stage);
  return { host,
    /** Show a stock: `d` is an answer from /api/compare. Keeps the chosen issuer when that issuer has this stock too. */
    show(d) {
      const ids = d.quotes.filter(q => q.pricePerShare).map(q => q.issuer), had = choice; ticker = d.ticker;
      issuer = had === "all" && lines ? "all" : ids.includes(had) ? had : ids[0] ?? "";
      const pickOne = id => function () { issuer = choice = id; host.classList.toggle("garis", id === "all"); press(people, this); pull(true); };
      people.replaceChildren(...ids.map(id => el("button", { type: "button", ariaPressed: String(id === issuer), onclick: pickOne(id) }, who(id, NAMES[id]))),
        ...(lines && ids.length > 1 ? [el("button", { type: "button", textContent: "Compare all", ariaPressed: String(issuer === "all"), onclick: pickOne("all") })] : []));
      host.classList.toggle("garis", issuer === "all"); host.hidden = !issuer; if (issuer) pull(true);
    } };
}
