import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { Admin, readToken, readLinks } from "./admin.js"; import { createServer, clientIp } from "./server.js"; import { Market } from "./market.js";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "wc-admin-"));
const EVM = "0x1234567890abcdef1234567890ABCDEF12345678", SOL = "So11111111111111111111111111111111111111112";

test("token input is validated per chain", () => {
  assert.equal(readToken({ chain: "robinhood", address: EVM, symbol: "$wcat" }).symbol, "WCAT");
  assert.equal(readToken({ chain: "solana", address: SOL }).gmgn, `https://gmgn.ai/sol/token/${SOL}`);
  for (const bad of [{ chain: "robinhood", address: SOL }, { chain: "solana", address: EVM }, { chain: "robinhood", address: "0x" + "0".repeat(40) },
    { chain: "nope", address: EVM }, { chain: "base", address: EVM + "00" }, { chain: "base", address: EVM, symbol: "bad symbol!" }])
    assert.throws(() => readToken(bad));
});
test("social links must be https links on x.com or github.com", () => {
  assert.deepEqual(readLinks({ x: "https://x.com/weighcat/", github: "https://github.com/me/weighcat" }), { x: "https://x.com/weighcat", github: "https://github.com/me/weighcat" });
  assert.deepEqual(readLinks({ x: "", github: "" }), { x: null, github: null });
  for (const bad of [{ x: "http://x.com/a" }, { x: "https://evil.com/x.com/a" }, { x: "https://x.com.evil.com/a" }, { github: "https://x.com/a" }, { x: "javascript:alert(1)" }, { github: "https://user:pw@github.com/a" }, { x: "https://x.com/" }, { x: "weighcat" }])
    assert.throws(() => readLinks(bad));
});
test("first start makes a random password, stores only its hash", () => {
  const dir = tmp(), a = new Admin(dir), file = fs.readFileSync(path.join(dir, "ADMIN-PASSWORD.txt"), "utf8"), pw = file.trim().split("\n")[1];
  assert.ok(pw.length >= 28); assert.ok(!fs.readFileSync(path.join(dir, "admin.json"), "utf8").includes(pw));
  assert.ok(a.valid(a.login(pw, "1.1.1.1")));
  assert.notEqual(new Admin(tmp()).reset(false), pw);
});
test("wrong passwords lock the address out after five tries, a right one does not get around it", () => {
  const dir = tmp(), a = new Admin(dir), pw = fs.readFileSync(path.join(dir, "ADMIN-PASSWORD.txt"), "utf8").trim().split("\n")[1];
  for (let i = 0; i < 5; i++) assert.throws(() => a.login("wrong", "2.2.2.2"), { status: 401 });
  assert.throws(() => a.login(pw, "2.2.2.2"), { status: 429 });
  assert.ok(a.login(pw, "3.3.3.3"));
  assert.ok(a.login(pw, "2.2.2.2", Date.now() + 11 * 60e3));      // window passed
});
test("sessions expire", () => {
  const dir = tmp(), a = new Admin(dir, { sessionMs: 1000 }), pw = fs.readFileSync(path.join(dir, "ADMIN-PASSWORD.txt"), "utf8").trim().split("\n")[1];
  const id = a.login(pw, "4.4.4.4", 0); assert.ok(a.valid(id, 500)); assert.ok(!a.valid(id, 1500)); assert.ok(!a.valid("nope"));
});
test("admin api: sign in, set and clear the CA; public sees it; others cannot", async t => {
  const dir = tmp(), admin = new Admin(dir), pw = fs.readFileSync(path.join(dir, "ADMIN-PASSWORD.txt"), "utf8").trim().split("\n")[1];
  const s = createServer(new Market(path.join(dir, "m.db")), admin); await new Promise(r => s.listen(0, "127.0.0.1", r)); t.after(() => s.close());
  const base = `http://127.0.0.1:${s.address().port}`, J = { "content-type": "application/json" };
  const call = (p, o = {}, cookie) => fetch(base + p, { ...o, headers: { ...(o.body ? J : {}), ...(cookie ? { cookie } : {}), ...o.headers } });
  assert.equal((await call("/api/token")).status, 200); assert.equal(await (await call("/api/token")).json(), null);
  assert.equal((await call("/api/admin/me")).status, 401);
  assert.equal((await call("/api/admin/token", { method: "PUT", body: JSON.stringify({ chain: "robinhood", address: EVM }) })).status, 401);
  assert.equal((await call("/api/admin/login", { method: "POST", body: JSON.stringify({ password: "nope" }) })).status, 401);
  assert.equal((await call("/api/admin/login", { method: "POST", body: "password=x", headers: { "content-type": "text/plain" } })).status, 415);
  assert.equal((await call("/api/admin/login", { method: "POST", body: JSON.stringify({ password: pw }), headers: { origin: "http://evil.example" } })).status, 403);
  const ok = await call("/api/admin/login", { method: "POST", body: JSON.stringify({ password: pw }) }), set = ok.headers.get("set-cookie");
  assert.equal(ok.status, 200); assert.match(set, /HttpOnly/); assert.match(set, /SameSite=Strict/);
  const cookie = set.split(";")[0];
  assert.equal((await call("/api/admin/token", { method: "PUT", body: JSON.stringify({ chain: "robinhood", address: "bad" }) }, cookie)).status, 400);
  const put = await call("/api/admin/token", { method: "PUT", body: JSON.stringify({ chain: "robinhood", address: EVM, symbol: "wcat" }) }, cookie);
  assert.equal(put.status, 200);
  const pub = await (await call("/api/token")).json(); assert.equal(pub.address, EVM); assert.equal(pub.symbol, "WCAT");
  assert.equal((await call("/api/admin/token", { method: "DELETE", headers: J }, cookie)).status, 200); assert.equal(await (await call("/api/token")).json(), null);
  assert.deepEqual(await (await call("/api/links")).json(), { x: null, github: null });
  assert.equal((await call("/api/admin/links", { method: "PUT", body: JSON.stringify({ x: "http://x.com/a" }) }, cookie)).status, 400);
  assert.equal((await call("/api/admin/links", { method: "PUT", body: JSON.stringify({ x: "https://x.com/weighcat", github: "" }) }, cookie)).status, 200);
  assert.equal((await (await call("/api/links")).json()).x, "https://x.com/weighcat");
  const fresh = await (await call("/api/admin/password", { method: "POST", body: "{}" }, cookie)).json();
  assert.ok(fresh.password.length >= 28); assert.equal((await call("/api/admin/me", {}, cookie)).status, 401);   // sessions end with a new password
  assert.ok(admin.login(fresh.password, "9.9.9.9"));
  const page = await call("/admin"); assert.equal(page.status, 200); assert.match(page.headers.get("x-robots-tag"), /noindex/);
});

test("without TRUST_PROXY the client is the socket address, whatever X-Forwarded-For says", () => {
  assert.equal(clientIp({ socket: { remoteAddress: "127.0.0.1" }, headers: { "x-forwarded-for": "6.6.6.6" } }), "127.0.0.1");
});
