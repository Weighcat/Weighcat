import crypto from "node:crypto"; import fs from "node:fs"; import path from "node:path";

// Admin for the one thing the site lets its owner change: the token's contract address (CA).
// The password is random, only a scrypt hash of it is stored, and the plain text is written once to a file the owner deletes.
export const CHAINS = {
  robinhood: { name: "Robinhood Chain", kind: "evm", gmgn: "robinhood" },
  ethereum: { name: "Ethereum", kind: "evm", gmgn: "eth" },
  base: { name: "Base", kind: "evm", gmgn: "base" },
  bsc: { name: "BNB Chain", kind: "evm", gmgn: "bsc" },
  solana: { name: "Solana", kind: "sol", gmgn: "sol" },
};
const SHAPE = { evm: /^0x[0-9a-fA-F]{40}$/, sol: /^[1-9A-HJ-NP-Za-km-z]{32,44}$/ };

export class Reject extends Error { constructor(m, status = 400) { super(m); this.status = status; } }

export function readToken(v) {
  const chain = CHAINS[v?.chain]; if (!chain) throw new Reject("Choose a chain from the list.");
  const address = String(v.address ?? "").trim();
  if (!SHAPE[chain.kind].test(address) || /^0x0{40}$/i.test(address)) throw new Reject(`That is not a valid ${chain.name} address.`);
  const symbol = String(v.symbol ?? "").trim().replace(/^\$/, "");
  if (symbol && !/^[A-Za-z0-9]{1,12}$/.test(symbol)) throw new Reject("Ticker can use letters and numbers only, up to 12.");
  return { chain: v.chain, chainName: chain.name, address, symbol: symbol.toUpperCase() || null, gmgn: `https://gmgn.ai/${chain.gmgn}/token/${address}` };
}

const HOSTS = { x: ["x.com", "www.x.com", "twitter.com", "www.twitter.com"], github: ["github.com", "www.github.com"] };
export function readLinks(v) {
  const out = {};
  for (const [key, hosts] of Object.entries(HOSTS)) {
    const raw = String(v?.[key] ?? "").trim(); if (!raw) { out[key] = null; continue; }
    let u; try { u = new URL(raw); } catch { throw new Reject(`${key === "x" ? "X" : "GitHub"} link must be a full address, like https://${hosts[0]}/weighcat`); }
    if (u.protocol !== "https:" || !hosts.includes(u.hostname) || u.username || u.password || u.pathname.length < 2)
      throw new Reject(`${key === "x" ? "X" : "GitHub"} link must be an https://${hosts[0]}/… address with a name in it.`);
    out[key] = `https://${u.hostname}${u.pathname.replace(/\/+$/, "")}`;
  }
  return out;
}

const hash = (pw, salt) => crypto.scryptSync(pw, salt, 32);
const newPassword = () => crypto.randomBytes(21).toString("base64url");      // 28 characters, 168 bits

export class Admin {
  constructor(dir, { sessionMs = 12 * 3600e3, tries = 5, windowMs = 10 * 60e3 } = {}) {
    this.dir = dir; this.credFile = path.join(dir, "admin.json"); this.tokenFile = path.join(dir, "token.json"); this.linksFile = path.join(dir, "links.json"); this.passwordFile = path.join(dir, "ADMIN-PASSWORD.txt");
    this.sessions = new Map(); this.fails = new Map(); this.sessionMs = sessionMs; this.tries = tries; this.windowMs = windowMs;
    if (!fs.existsSync(this.credFile)) this.reset();
  }
  /** Makes a new random password, stores only its hash, and writes the plain text once to ADMIN-PASSWORD.txt. */
  reset(writeFile = true) {
    const pw = newPassword(), salt = crypto.randomBytes(16);
    fs.writeFileSync(this.credFile, JSON.stringify({ salt: salt.toString("hex"), hash: hash(pw, salt).toString("hex") }), { mode: 0o600 });
    if (writeFile) fs.writeFileSync(this.passwordFile, `Weighcat admin password (shown once; delete this file after you save it):\n${pw}\n`, { mode: 0o600 });
    this.sessions.clear(); return pw;
  }
  login(pw, ip, now = Date.now()) {
    const f = this.fails.get(ip);
    if (f && now - f.since < this.windowMs && f.n >= this.tries) throw new Reject("Too many wrong passwords. Try again in 10 minutes.", 429);
    const c = JSON.parse(fs.readFileSync(this.credFile, "utf8")), got = hash(String(pw ?? "").slice(0, 200), Buffer.from(c.salt, "hex"));
    if (!crypto.timingSafeEqual(got, Buffer.from(c.hash, "hex"))) {
      const n = f && now - f.since < this.windowMs ? f.n + 1 : 1; this.fails.set(ip, { n, since: f && now - f.since < this.windowMs ? f.since : now });
      throw new Reject("Wrong password.", 401);
    }
    this.fails.delete(ip);
    const id = crypto.randomBytes(32).toString("hex"); this.sessions.set(id, now + this.sessionMs); return id;
  }
  valid(id, now = Date.now()) {
    const until = this.sessions.get(id); if (!until) return false;
    if (until < now) { this.sessions.delete(id); return false; } return true;
  }
  logout(id) { this.sessions.delete(id); }
  token() { try { return JSON.parse(fs.readFileSync(this.tokenFile, "utf8")); } catch { return null; } }
  setToken(v) { const t = { ...readToken(v), updatedAt: new Date().toISOString() }; fs.writeFileSync(this.tokenFile, JSON.stringify(t)); return t; }
  links() { try { return { x: null, github: null, ...JSON.parse(fs.readFileSync(this.linksFile, "utf8")) }; } catch { return { x: null, github: null }; } }
  setLinks(v) { const l = readLinks(v); fs.writeFileSync(this.linksFile, JSON.stringify(l)); return l; }
  clearToken() { fs.rmSync(this.tokenFile, { force: true }); }
}

export function cookieOf(req, name) {
  for (const part of (req.headers.cookie ?? "").split(";")) { const i = part.indexOf("="); if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim(); }
  return null;
}
