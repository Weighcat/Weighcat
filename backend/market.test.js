import test from "node:test"; import assert from "node:assert/strict";
import { Market } from "./market.js"; import { keepConfirmed, scaled } from "./sources.js"; import { createServer } from "./server.js";
const now = Date.now(), at = new Date(now).toISOString();
const row = (issuer, token, o = {}) => ({ issuer, ticker: "NFLX", name: "Netflix", symbol: "n", token, volume: 1e6, at, address: "0x1", chain: "ethereum", ...o });
const known = rows => Object.fromEntries(rows.filter(r => r.issuer !== "ondo").map(r => [`${r.issuer}:${r.ticker}`, { shares: 1, paused: false }]));
const make = (rows, term) => { const m = new Market(":memory:"); m.load(rows, { ...known(rows), ...term }, now); return m; };

test("a quote without confirmed shares per token is never ranked", () => {
  const r = make([row("xstocks", 63), row("robinhood", 64)], { "xstocks:NFLX": { shares: null, paused: false } }).compare("NFLX", 100), q = r.quotes.find(q => q.issuer === "xstocks");
  assert.equal(q.shares, null); assert.match(q.unavailable, /could not be confirmed/); assert.equal(r.quotes[0].issuer, "robinhood"); assert.equal(r.leadPercent, null);
});
test("a failed read keeps the last confirmed shares per token for a day, no longer", () => {
  const old = { "xstocks:A": { shares: 10, checkedAt: new Date(now - 3600e3).toISOString() }, "xstocks:B": { shares: 5, checkedAt: new Date(now - 25 * 3600e3).toISOString() }, "xstocks:C": { shares: 2, checkedAt: at } };
  const t = keepConfirmed({ "xstocks:A": { shares: null, paused: true }, "xstocks:C": { shares: 4, checkedAt: at } }, old, now);
  assert.deepEqual([t["xstocks:A"].shares, t["xstocks:A"].paused, t["xstocks:A"].checkedAt], [10, true, old["xstocks:A"].checkedAt]);
  assert.equal(t["xstocks:B"]?.shares, undefined); assert.equal(t["xstocks:C"].shares, 4);
});
test("Solana multiplier: a scheduled change applies only once it is due", () => {
  const s = { multiplier: "1", newMultiplier: "10", newMultiplierEffectiveTimestamp: now / 1000 + 60 };
  assert.equal(scaled(s, now), 1); assert.equal(scaled(s, now + 120e3), 10); assert.equal(scaled(undefined, now), null);
});

test("only Ondo prices are divided by shares per token", () => {
  const r = make([row("xstocks", 63), row("ondo", 640)], { "xstocks:NFLX": { shares: 10, paused: false }, "ondo:NFLX": { shares: 10, paused: false } }).compare("nflx", 640);
  assert.deepEqual(r.quotes.map(q => [q.issuer, q.pricePerShare]), [["xstocks", 63], ["ondo", 64]]);
  assert.equal(r.quotes[1].shares, 10);
});
test("unknown, paused, stale and far-off quotes are not ranked", () => {
  const cases = [[row("ondo", 640), {}], [row("robinhood", 64), { "robinhood:NFLX": { shares: 1, paused: true } }], [row("robinhood", 64, { at: new Date(now - 2 * 3600e3).toISOString() }), {}], [row("robinhood", 90, { volume: 5 }), {}]];
  for (const [bad, term] of cases) {
    const r = make([row("xstocks", 63), bad], term).compare("NFLX", 100), q = r.quotes.find(q => q.issuer === bad.issuer);
    assert.equal(q.shares, null); assert.ok(q.unavailable); assert.equal(r.quotes[0].issuer, "xstocks"); assert.equal(r.leadPercent, null);
  }
});
test("an issuer whose feed fails keeps its last quote", () => {
  const m = make([row("xstocks", 63), row("robinhood", 64)], {}); m.load([row("xstocks", 62)], {}, now + 1000);
  assert.equal(m.compare("NFLX", 1).quotes.length, 2);
});
test("HTTP and MCP", async t => {
  const s = createServer(make([row("xstocks", 63), row("robinhood", 64)], {})); await new Promise(r => s.listen(0, "127.0.0.1", r)); t.after(() => s.close());
  const b = `http://127.0.0.1:${s.address().port}`, code = async (p, o) => (await fetch(b + p, o)).status;
  assert.equal(await code("/api/compare?ticker=NFLX&amount=100"), 200);
  for (const p of ["/api/compare?ticker=NFLX&amount=-5", "/api/compare?ticker=NFLX&amount=abc", "/api/compare", "/%zz"]) assert.equal(await code(p), 400, p);
  for (const p of ["/api/compare?ticker=NOPE", "/..%2fbackend%2fmarket.js", "/..%5cbackend%5cmarket.js", "/api/x"]) assert.equal(await code(p), 404, p);
  assert.equal(await code("/"), 200);
  const mcp = async (m, h = {}) => fetch(b + "/mcp", { method: "POST", headers: h, body: JSON.stringify({ jsonrpc: "2.0", ...m }) });
  assert.equal((await (await mcp({ id: 1, method: "tools/list" })).json()).result.tools.length, 4);
  const r = await (await mcp({ id: 2, method: "tools/call", params: { name: "compare_issuers", arguments: { ticker: "NFLX" } } })).json();
  assert.equal(JSON.parse(r.result.content[0].text).quotes[0].issuer, "xstocks");
  assert.equal((await mcp({ method: "notifications/initialized" })).status, 202);
  assert.equal((await mcp({ id: 3, method: "ping" }, { origin: "https://evil.example" })).status, 403);
});

test("premium against the reference price", () => {
  const m = new Market(":memory:"); m.load([row("xstocks", 63), row("robinhood", 64)], known([row("xstocks"), row("robinhood")]), now, { NFLX: 62 });
  const r = m.compare("NFLX", 100), q = Object.fromEntries(r.quotes.map(q => [q.issuer, q.premiumPercent]));
  assert.ok(Math.abs(q.xstocks - 1.6129) < 1e-3 && Math.abs(q.robinhood - 3.2258) < 1e-3);
  assert.equal(r.reference.price, 62); assert.equal(make([row("xstocks", 63)], {}).compare("NFLX", 1).quotes[0].premiumPercent, null);
});
test("gold is compared per ounce", () => {
  const g = (issuer, token) => row(issuer, token, { ticker: "XAU", name: "Gold" });
  const m = make([g("paxos", 4300), g("tether", 4310)], { "paxos:XAU": { shares: 1, paused: null }, "tether:XAU": { shares: 1, paused: null } });
  const r = m.compare("XAU", 4300); assert.equal(r.unit, "oz"); assert.deepEqual(r.quotes.map(q => q.issuer), ["paxos", "tether"]); assert.equal(r.quotes[0].shares, 1);
});
test("corporate actions: big jumps and scheduled changes, not daily drift", () => {
  const t = s => ({ "ondo:NFLX": { shares: s, paused: false } }), m = new Market(":memory:"), r = row("ondo", 640);
  m.load([r], t(1), now); m.load([r], t(1.0003), now + 1000); m.load([r], t(10), now + 2000);
  const a = m.actions("nflx"); assert.equal(a.changes.length, 1); assert.deepEqual([a.changes[0].from, a.changes[0].to], [1.0003, 10]);
  m.load([r], { "ondo:NFLX": { shares: 10, paused: false, pending: { shares: 20, at: "2027-01-05T00:00:00.000Z", reason: "split" } } }, now + 3000);
  assert.deepEqual(m.actions("NFLX").scheduled.map(s => [s.from, s.to, s.at]), [[10, 20, "2027-01-05T00:00:00.000Z"]]); assert.equal(m.actions("NOPE"), null);
});
test("actions endpoint and tool", async t => {
  const s = createServer(make([row("xstocks", 63)], { "xstocks:NFLX": { shares: 10, paused: false } })); await new Promise(r => s.listen(0, "127.0.0.1", r)); t.after(() => s.close());
  const b = `http://127.0.0.1:${s.address().port}`;
  assert.equal((await fetch(b + "/api/actions?ticker=NFLX")).status, 200); assert.equal((await fetch(b + "/api/actions?ticker=NOPE")).status, 404);
  const r = await (await fetch(b + "/mcp", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "corporate_actions", arguments: { ticker: "NFLX" } } }) })).json();
  assert.equal(JSON.parse(r.result.content[0].text).ticker, "NFLX");
});

test("static files: types and byte ranges", async t => {
  const s = createServer(make([row("xstocks", 63)], {})); await new Promise(r => s.listen(0, "127.0.0.1", r)); t.after(() => s.close());
  const b = `http://127.0.0.1:${s.address().port}`, full = await (await fetch(b + "/style.css")).text();
  const part = await fetch(b + "/style.css", { headers: { range: "bytes=0-9" } });
  assert.equal(part.status, 206); assert.equal(part.headers.get("content-range"), `bytes 0-9/${Buffer.byteLength(full)}`); assert.equal((await part.arrayBuffer()).byteLength, 10);
  assert.equal((await fetch(b + "/style.css", { headers: { range: "bytes=-5" } })).status, 206);
  assert.equal((await fetch(b + "/style.css", { headers: { range: "bytes=99999999-" } })).status, 416);
  assert.equal((await fetch(b + "/img/cat-loop.webm", { method: "HEAD" })).headers.get("content-type"), "video/webm");
  assert.equal((await fetch(b + "/market.js")).status, 404);
});

test("live prices: watched tickers only, one request per 15 seconds, never older than what is shown", async () => {
  const m = make([row("xstocks", 63, { id: "nx" }), row("ondo", 640, { id: "no" }), row("xstocks", 9, { id: "z", ticker: "ZZZ" })], { "ondo:NFLX": { shares: 10, paused: false } }), asked = [], sec = Math.floor(now / 1000), none = async () => ({});
  const read = v => async ids => { asked.push(ids); return v; }, price = i => m.compare("NFLX", 1, now).quotes.find(q => q.issuer === i).pricePerShare;
  await m.live("NOPE", now, read({}), none); assert.equal(asked.length, 0);
  await m.live("nflx", now, read({ nx: { usd: 65, last_updated_at: sec + 5 }, no: { usd: 660, last_updated_at: sec + 5 } }), none);
  assert.deepEqual(asked, [["nx", "no"]]); assert.equal(price("xstocks"), 65); assert.equal(price("ondo"), 66);      // Ondo is quoted per token, so it is divided
  await m.live("NFLX", now + 5e3, read({}), none); assert.equal(asked.length, 1);
  await m.live("NFLX", now + 16e3, read({ nx: { usd: 1, last_updated_at: sec - 60 } }), none); assert.equal(asked.length, 2); assert.equal(price("xstocks"), 65);
  m.load([row("xstocks", 63, { id: "nx" })], known([row("xstocks", 63)]), now + 20e3); assert.equal(price("xstocks"), 65);   // the slower list does not undo a live price
  const fail = async () => { throw new Error("429"); }; await m.live("NFLX", now + 40e3, fail, none); await m.live("NFLX", now + 60e3, read({}), none); assert.equal(asked.length, 2);
  await m.live("NFLX", now + 101e3, read({}), none); assert.equal(asked.length, 3);
});
test("candles open at the last known price, leave gaps empty and end on the newest price", () => {
  const m = make([row("xstocks", 63)], {}), t0 = (Math.floor(now / 1000 / 900) - 5) * 900, add = m.db.prepare("INSERT INTO history VALUES(?,?,?,?)");
  m.db.exec("DELETE FROM history"); for (const [s, p] of [[0, 10], [300, 14], [600, 12], [900, 13], [2700, 20]]) add.run(t0 + s, "NFLX", "xstocks", p);
  m.db.prepare("INSERT INTO bars VALUES(?,?,?,?,?,?,?)").run(t0 + 960, "NFLX", "xstocks", 13, 15, 11, 12.5);
  const c = m.candles("nflx", "xstocks", 15, now).candles.map(k => [(k.at - t0) / 900, k.o, k.h, k.l, k.c]);
  assert.deepEqual(c.slice(0, 3), [[0, 10, 14, 10, 12], [1, 12, 15, 11, 12.5], [3, 20, 20, 20, 20]]); assert.equal(c.at(-1)[4], 63);
  assert.equal(m.candles("NFLX", "ondo", 15, now), null);
});
test("candles API checks its input", async t => {
  const m = make([row("xstocks", 63)], {}); m.live = async () => {}; const s = createServer(m); await new Promise(r => s.listen(0, "127.0.0.1", r)); t.after(() => s.close());
  const code = async p => (await fetch(`http://127.0.0.1:${s.address().port}/api/candles?${p}`)).status;
  assert.equal(await code("ticker=NFLX&issuer=xstocks&minutes=5"), 200); assert.equal(await code("ticker=NFLX&issuer=xstocks&minutes=7"), 400); assert.equal(await code("issuer=xstocks"), 400);
  assert.equal(await code("ticker=NFLX&issuer=nope"), 404); assert.equal(await code("ticker=NOPE&issuer=xstocks"), 404);
});
