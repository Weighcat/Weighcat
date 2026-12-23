import { DatabaseSync } from "node:sqlite";
import { ISSUERS, contracts, prices, terms, references, perShare, keepConfirmed } from "./sources.js";

const MIN = 60e3, KEEP_DAYS = 90, THIN_VOLUME = 10000, MAX_GAP = .1, ACTION_JUMP = .02;
export class Market {
  assets = new Map(); updated = null; errors = []; busy = false;
  constructor(file) {
    this.db = new DatabaseSync(file);
    this.db.exec(`PRAGMA journal_mode=WAL;
      CREATE TABLE IF NOT EXISTS cache(k TEXT PRIMARY KEY, v TEXT NOT NULL, at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS history(at INTEGER, ticker TEXT, issuer TEXT, price REAL, PRIMARY KEY(ticker, issuer, at)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS multipliers(at INTEGER, ticker TEXT, issuer TEXT, shares REAL, PRIMARY KEY(ticker, issuer, at)) WITHOUT ROWID;`);
  }
  async cached(k, ttl, load) {
    const row = this.db.prepare("SELECT v, at FROM cache WHERE k=?").get(k);
    if (row && Date.now() - row.at < ttl) return JSON.parse(row.v);
    try {
      const v = await load(row && JSON.parse(row.v));
      this.db.prepare("INSERT OR REPLACE INTO cache VALUES(?,?,?)").run(k, JSON.stringify(v), Date.now());
      return v;
    } catch (e) { if (row) return JSON.parse(row.v); throw e; }
  }
  async refresh() {
    if (this.busy) return; this.busy = true;
    try {
      const platforms = await this.cached("contracts", 1440 * MIN, contracts);
      const { rows, errors } = await prices(platforms);
      this.errors = errors;
      if (!rows.length) return;
      const term = await this.cached("terms2", 60 * MIN, async old => keepConfirmed(await terms(rows), old));
      const count = new Map(); for (const r of rows) count.set(r.ticker, (count.get(r.ticker) || 0) + 1);
      const refs = await references(rows.filter(r => r.issuer === "xstocks" && count.get(r.ticker) > 1).map(r => r.ticker)).catch(() => ({}));
      this.load(rows, term, Date.now(), refs);
    } catch (e) { this.errors = [e.message]; } finally { this.busy = false; if (this.errors.length) console.warn("refresh:", this.errors.join("; ")); }
  }
  /** Build the comparison table. An issuer whose feed failed keeps its last quotes, which then read as stale. */
  load(rows, term, now, refs = {}) {
    const seen = new Set(rows.map(r => r.issuer)), next = new Map(), stamp = Math.round(now / 1000);
    const add = q => { if (!next.has(q.ticker)) next.set(q.ticker, { ticker: q.ticker, name: q.name, quotes: [] }); next.get(q.ticker).quotes.push(q); };
    for (const a of this.assets.values()) for (const q of a.quotes) if (!seen.has(q.issuer)) add(q);
    const save = this.db.prepare("INSERT OR IGNORE INTO history VALUES(?,?,?,?)");
    const lastMult = this.db.prepare("SELECT shares FROM multipliers WHERE ticker=? AND issuer=? ORDER BY at DESC LIMIT 1");
    const saveMult = this.db.prepare("INSERT OR IGNORE INTO multipliers VALUES(?,?,?,?)");
    this.db.exec("BEGIN");
    for (const r of rows) {
      const t = term[`${r.issuer}:${r.ticker}`] ?? {}, price = perShare(r, t);
      add({ ...r, issuerName: ISSUERS[r.issuer].name, unit: ISSUERS[r.issuer].unit ?? "share", price, sharesPerToken: t.shares ?? null, sharesSource: t.shares ? t.source ?? null : null, sharesCheckedAt: t.shares ? t.checkedAt ?? null : null, paused: t.paused ?? null, pending: t.pending ?? null,
        networks: t.networks ?? r.networks ?? [], operations: t.operations ?? null, hours: t.hours ?? null, minOrder: t.minOrder ?? null });
      if (price) save.run(stamp, r.ticker, r.issuer, price);
      if (t.shares) { const l = lastMult.get(r.ticker, r.issuer); if (!l || Math.abs(t.shares / l.shares - 1) > 1e-6) saveMult.run(stamp, r.ticker, r.issuer, t.shares); }
    }
    for (const [ticker, price] of Object.entries(refs)) {
      if (!next.has(ticker)) continue;
      next.get(ticker).reference = { price, at: new Date(now).toISOString() }; save.run(stamp, ticker, "reference", price);
    }
    this.db.prepare("DELETE FROM history WHERE at < ?").run(stamp - KEEP_DAYS * 86400);
    this.db.prepare("DELETE FROM multipliers WHERE at < ?").run(stamp - 400 * 86400);
    this.db.exec("COMMIT");
    this.assets = next; this.updated = new Date(now).toISOString();
  }
  /** Rank issuers for an amount. Quotes that cannot be trusted are listed with a reason, never ranked. */
  compare(ticker, amount, now = Date.now()) {
    const a = this.assets.get(String(ticker).toUpperCase());
    if (!a) return null;
    // Most traded quote is the yardstick for spotting broken prices.
    const ref = a.quotes.filter(q => q.price).sort((x, y) => y.volume - x.volume)[0]?.price, refPrice = a.reference?.price ?? null;
    const quotes = a.quotes.map(q => {
      const reason = !q.price || !q.sharesPerToken ? "Shares per token could not be confirmed" : q.paused ? "Paused by the issuer" : now - Date.parse(q.at) > 60 * MIN ? "Price is over an hour old"
        : Math.abs(q.price / ref - 1) > MAX_GAP ? "Price is more than 10% away from the most traded token" : null;
      return { issuer: q.issuer, issuerName: q.issuerName, symbol: q.symbol, chain: q.chain, address: q.address, pricePerShare: q.price, sharesPerToken: q.sharesPerToken, sharesSource: q.sharesSource, sharesCheckedAt: q.sharesCheckedAt, paused: q.paused,
        premiumPercent: refPrice && q.price ? (q.price / refPrice - 1) * 100 : null, networks: q.networks, operations: q.operations, hours: q.hours, minOrder: q.minOrder, pending: q.pending,
        volume24h: q.volume, thin: q.volume < THIN_VOLUME, updatedAt: q.at, shares: reason ? null : amount / q.price, unavailable: reason };
    }).sort((x, y) => (y.shares ?? -1) - (x.shares ?? -1));
    const ok = quotes.filter(q => q.shares);
    return { ticker: a.ticker, name: a.name, unit: a.quotes[0]?.unit ?? "share", amount, leadPercent: ok.length > 1 ? (ok[0].shares / ok[1].shares - 1) * 100 : null, quotes,
      reference: a.reference ? { price: a.reference.price, source: "xStocks reference quote", at: a.reference.at } : null, note: "Market prices, not executable quotes. Fees and slippage are not included." };
  }
  /** Scheduled changes and recent jumps of more than 2% in shares per token (splits, reverse splits). Small dividend drift is left out. */
  actions(ticker) {
    const t = String(ticker).toUpperCase(), a = this.assets.get(t);
    if (!a) return null;
    const scheduled = a.quotes.filter(q => q.pending && q.sharesPerToken && Math.abs(q.pending.shares / q.sharesPerToken - 1) > ACTION_JUMP).map(q => ({ issuer: q.issuer, issuerName: q.issuerName, from: q.sharesPerToken, to: q.pending.shares, at: q.pending.at, reason: q.pending.reason }));
    const rows = this.db.prepare("SELECT at, issuer, shares FROM multipliers WHERE ticker=? AND at>? ORDER BY issuer, at").all(t, Math.round(Date.now() / 1000) - 365 * 86400);
    const changes = []; let prev = null;
    for (const r of rows) {
      if (prev?.issuer === r.issuer && Math.abs(r.shares / prev.shares - 1) > ACTION_JUMP) changes.push({ issuer: r.issuer, at: new Date(r.at * 1000).toISOString(), from: prev.shares, to: r.shares });
      prev = r;
    }
    return { ticker: t, scheduled, changes: changes.sort((x, y) => x.at.localeCompare(y.at)) };
  }
  list() {
    return [...this.assets.values()].map(a => {
      const ok = this.compare(a.ticker, 1).quotes.filter(q => q.shares);
      return { ticker: a.ticker, name: a.name, unit: a.quotes[0]?.unit ?? "share", issuers: a.quotes.map(q => q.issuerName).sort(), comparable: ok.length, lowest: ok[0]?.pricePerShare ?? null, volume24h: a.quotes.reduce((s, q) => s + q.volume, 0) };
    }).sort((x, y) => y.volume24h - x.volume24h);
  }
  history(ticker, days) {
    return this.db.prepare("SELECT at, issuer, price FROM history WHERE ticker=? AND at>? ORDER BY at").all(ticker.toUpperCase(), Math.round(Date.now() / 1000) - days * 86400);
  }
}
