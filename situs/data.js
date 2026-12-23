// Change the project name here; every page updates.
const NAMA = "Weighcat";

const num = (x, d) => x.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const usd = x => "$" + num(x, 2);
const short = x => "$" + x.toLocaleString("en-US", { notation: "compact", maximumFractionDigits: 1 });
function el(tag, props = {}, ...kids) { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; }

async function api(path) {
  let r;
  try { r = await fetch("/api/" + path); } catch { throw new Error("Can’t reach the price server. Start it, then reload this page."); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "The price server had a problem. Try again shortly.");
  return d;
}
/** Asset list; waits while the server collects its first prices. */
async function loadAssets(onWait) {
  for (;;) {
    const d = await api("assets");
    if (d.updatedAt) {
      document.querySelectorAll("[data-updated]").forEach(e => { e.textContent = `Market prices from CoinGecko, collected ${new Date(d.updatedAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}. Not an offer to trade.`; });
      return d.assets;
    }
    onWait(); await new Promise(r => setTimeout(r, 3000));
  }
}
document.title = document.title.replace("Weighcat", NAMA);
document.querySelectorAll("[data-nama]").forEach(e => { e.textContent = NAMA; });

// Shared motion helpers: one easing curve everywhere.
const EASE = "cubic-bezier(.2,.6,.3,1)";
// Set to true to hide movement for visitors whose system asks for reduced motion. It is off so the animation shows for everyone;
// the "Pause motion" button stops all of it at any time.
const FOLLOW_SYSTEM_MOTION = false;
const calm = () => FOLLOW_SYSTEM_MOTION && matchMedia("(prefers-reduced-motion: reduce)").matches;
if (calm()) document.documentElement.classList.add("calm");
/** A short, soft entrance for content that just changed. */
function enter(node, delay = 0, rise = 8) { if (!calm()) node.animate([{ opacity: 0, transform: `translateY(${rise}px)` }, { opacity: 1, transform: "none" }], { duration: 650, delay, easing: EASE, fill: "backwards" }); }
const NAMES = { robinhood: "Robinhood", ondo: "Ondo", xstocks: "xStocks", paxos: "Paxos Gold", tether: "Tether Gold", reference: "Reference" };
const LOGOS = { robinhood: "img/logo-robinhood.webp", ondo: "img/logo-ondo.webp", xstocks: "img/logo-xstocks.webp", paxos: "img/logo-paxos.webp", tether: "img/logo-tether.webp" };
/** An issuer's name with its mark, so it can be told apart at a glance. */
const who = (id, name) => el("span", { className: "siapa" }, ...(LOGOS[id] ? [el("img", { src: LOGOS[id], alt: "", width: 22, height: 22 })] : []), name);
const qty = (d, n) => d.unit === "oz" ? `${num(n, 4)} oz of ${d.name}` : `${num(n, 4)} ${d.name} shares`;
