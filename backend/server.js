import http from "node:http"; import fs from "node:fs"; import { readFile } from "node:fs/promises"; import path from "node:path"; import { fileURLToPath } from "node:url";
import { Market, STEPS } from "./market.js"; import { handleMcp } from "./mcp.js"; import { Admin, CHAINS, cookieOf } from "./admin.js";

const HERE = path.dirname(fileURLToPath(import.meta.url)), SITE = path.resolve(HERE, "../situs");
const PORT = +(process.env.PORT || 4173), HOST = process.env.HOST || "127.0.0.1";
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".webp": "image/webp", ".png": "image/png", ".webm": "video/webm", ".svg": "image/svg+xml" };
export class Bad extends Error { constructor(m, status = 400) { super(m); this.status = status; } }

export function readAmount(v) {
  const n = Number(v ?? 1000);
  if (!Number.isFinite(n) || n < 1 || n > 1e6) throw new Bad("amount must be a number from 1 to 1000000");
  return n;
}
export function readTicker(v) {
  if (!/^[\w.\-]{1,15}$/.test(v ?? "")) throw new Bad("ticker is required, for example AAPL");
  return v.toUpperCase();
}
// Behind Caddy every request comes from 127.0.0.1, so with TRUST_PROXY=1 the client is the address Caddy put last in X-Forwarded-For.
const TRUST_PROXY = process.env.TRUST_PROXY === "1", LOOPBACK = /^(::1|127\.0\.0\.1|::ffff:127\.0\.0\.1)$/;
export function clientIp(req) {
  const own = req.socket.remoteAddress;
  if (TRUST_PROXY && LOOPBACK.test(own)) { const last = String(req.headers["x-forwarded-for"] ?? "").split(",").pop().trim(); if (last) return last; }
  return own;
}
const hits = new Map(); setInterval(() => hits.clear(), 60e3).unref();
function limit(req) {
  const ip = clientIp(req), n = (hits.get(ip) || 0) + 1; hits.set(ip, n);
  if (n > 240) throw new Bad("Too many requests. Try again in a minute.", 429);
}
async function body(req) {
  let s = ""; for await (const c of req) { s += c; if (s.length > 65536) throw new Bad("Request too large", 413); }
  try { return JSON.parse(s); } catch { throw new Bad("Body must be JSON"); }
}
export function api(market, url) {
  const q = url.searchParams;
  switch (url.pathname) {
    case "/api/status": return { ready: !!market.updated, updatedAt: market.updated, assets: market.assets.size, errors: market.errors };
    case "/api/assets": return { updatedAt: market.updated, assets: market.list() };
    case "/api/candles": {
      const t = readTicker(q.get("ticker")), m = Number(q.get("minutes") ?? 15); if (!STEPS.includes(m)) throw new Bad(`minutes must be one of ${STEPS.join(", ")}`);
      market.live(t); const r = market.candles(t, q.get("issuer") ?? "", m); if (!r) throw new Bad("Unknown ticker or issuer", 404); return r;
    }
    case "/api/compare": { const t = readTicker(q.get("ticker")), n = readAmount(q.get("amount")); market.live(t); const r = market.compare(t, n); if (!r) throw new Bad("Unknown ticker", 404); return r; }
    case "/api/actions": { const r = market.actions(readTicker(q.get("ticker"))); if (!r) throw new Bad("Unknown ticker", 404); return r; }
    case "/api/history": { const d = Number(q.get("days") ?? 7); if (!(d > 0 && d <= 90)) throw new Bad("days must be from 1 to 90"); return { points: market.history(readTicker(q.get("ticker")), d) }; }
  }
  throw new Bad("Not found", 404);
}
const COOKIE = "wc_admin";
async function adminApi(admin, req, res, url, send) {
  const route = url.pathname.slice("/api/admin/".length), write = req.method !== "GET";
  if (write) {
    if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) throw new Bad("Origin not allowed", 403);
    if (!/^application\/json/.test(req.headers["content-type"] ?? "")) throw new Bad("Send JSON", 415);
  }
  const secure = req.socket.encrypted || req.headers["x-forwarded-proto"] === "https" ? "; Secure" : "";
  const setCookie = (v, age) => res.setHeader("set-cookie", `${COOKIE}=${v}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${secure}`);
  if (route === "login") {
    if (req.method !== "POST") throw new Bad("Use POST", 405);
    setCookie(admin.login((await body(req)).password, clientIp(req)), 12 * 3600); return send(200, { ok: true });
  }
  if (!admin.valid(cookieOf(req, COOKIE))) throw new Bad("Sign in first.", 401);
  if (route === "me" && !write) return send(200, { ok: true, token: admin.token(), links: admin.links(), chains: Object.fromEntries(Object.entries(CHAINS).map(([k, v]) => [k, v.name])) });
  if (route === "logout" && write) { admin.logout(cookieOf(req, COOKIE)); setCookie("", 0); return send(200, { ok: true }); }
  if (route === "token" && req.method === "PUT") return send(200, admin.setToken(await body(req)));
  if (route === "links" && req.method === "PUT") return send(200, admin.setLinks(await body(req)));
  if (route === "token" && req.method === "DELETE") { admin.clearToken(); return send(200, { ok: true }); }
  if (route === "password" && req.method === "POST") { const pw = admin.reset(false); setCookie("", 0); return send(200, { password: pw }); }
  throw new Bad("Not found", 404);
}
export function createServer(market, admin = null) {
  return http.createServer(async (req, res) => {
    const send = (status, data) => { res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" }); res.end(data === undefined ? "" : JSON.stringify(data)); };
    try {
      const url = new URL(req.url, "http://local");
      if (url.pathname === "/mcp" || url.pathname.startsWith("/api/")) limit(req);
      if (url.pathname === "/mcp") {
        if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) throw new Bad("Origin not allowed", 403);
        if (req.method !== "POST") { res.setHeader("allow", "POST"); throw new Bad("Use POST", 405); }
        const out = handleMcp(market, await body(req)); return send(out ? 200 : 202, out ?? undefined);
      }
      if (url.pathname.startsWith("/api/admin/")) { if (!admin) throw new Bad("Not found", 404); return await adminApi(admin, req, res, url, send); }
      if (req.method !== "GET" && req.method !== "HEAD") throw new Bad("Method not allowed", 405);
      if (url.pathname === "/api/links") return send(200, admin?.links() ?? { x: null, github: null });
      if (url.pathname === "/api/token") return send(200, admin?.token() ?? null);
      if (url.pathname.startsWith("/api/")) return send(200, api(market, url));
      const page = url.pathname === "/" ? "/index.html" : url.pathname === "/admin" ? "/admin.html" : decodeURIComponent(url.pathname);
      const file = path.resolve(SITE, "." + page);
      if (!file.startsWith(SITE + path.sep) || !TYPES[path.extname(file)]) throw new Bad("Not found", 404);
      const data = await readFile(file).catch(() => { throw new Bad("Not found", 404); });
      const head = { "content-type": TYPES[path.extname(file)], "x-content-type-options": "nosniff", "cache-control": "no-cache", "accept-ranges": "bytes" };
      if (page === "/admin.html") Object.assign(head, { "cache-control": "no-store", "x-robots-tag": "noindex, nofollow", "x-frame-options": "DENY", "referrer-policy": "no-referrer" });
      const r = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "");     // browsers ask for slices of a video, and need them to loop it
      if (r && (r[1] || r[2])) {
        const start = r[1] === "" ? Math.max(0, data.length - +r[2]) : +r[1], end = r[1] === "" || r[2] === "" ? data.length - 1 : Math.min(+r[2], data.length - 1);
        if (start > end || start >= data.length) { res.writeHead(416, { "content-range": `bytes */${data.length}` }); return res.end(); }
        res.writeHead(206, { ...head, "content-range": `bytes ${start}-${end}/${data.length}`, "content-length": end - start + 1 }); return res.end(req.method === "HEAD" ? undefined : data.subarray(start, end + 1));
      }
      res.writeHead(200, head); res.end(req.method === "HEAD" ? undefined : data);
    } catch (e) { const bad = e instanceof URIError || e.code === "ERR_INVALID_URL"; if (!e.status && !bad) console.error(e); send(e.status || (bad ? 400 : 500), { error: e.status ? e.message : "Something went wrong" }); }
  });
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const DATA = process.env.DATA_DIR || HERE; fs.mkdirSync(DATA, { recursive: true });
  const market = new Market(path.join(DATA, "market.db"));
  const firstRun = !fs.existsSync(path.join(DATA, "admin.json")), admin = new Admin(DATA);
  if (process.argv.includes("--reset-admin")) { admin.reset(); console.log(`New admin password written to ${path.join(DATA, "ADMIN-PASSWORD.txt")}`); }
  else if (firstRun) console.log(`Admin password written to ${path.join(DATA, "ADMIN-PASSWORD.txt")}. Open /admin, sign in, then delete that file.`);
  createServer(market, admin).listen(PORT, HOST, () => console.log(`Open http://localhost:${PORT}`));
  const loop = async () => { await market.refresh(); if (market.updated) console.log(market.updated, market.assets.size, "assets"); setTimeout(loop, market.updated ? 5 * 60e3 : 60e3); };
  loop();
}
