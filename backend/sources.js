// Reads public market data and turns it into one price per share for each issuer.
const UA = { "user-agent": "weighcat/1.0", accept: "application/json" };
const CG_KEY = process.env.COINGECKO_API_KEY;      // optional free "Demo" key; lifts the shared rate limit
const keyFor = url => CG_KEY && url.startsWith("https://api.coingecko.com/") ? { "x-cg-demo-api-key": CG_KEY } : {};
const CG = "https://api.coingecko.com/api/v3";
const XS = "https://api.xstocks.fi/api/v2/public/assets";
const RPC = { robinhood: "https://rpc.mainnet.chain.robinhood.com", ethereum: "https://ethereum-rpc.publicnode.com", bsc: "https://bsc-rpc.publicnode.com", solana: "https://api.mainnet-beta.solana.com" };
// docs.ondo.finance/addresses, SyntheticSharesOracle. The Ethereum one covers few tokens; the BNB Chain one covers most.
const ONDO_ORACLE = { ethereum: "0x9BC39DB6fbB44B91a48b8D5A6C208B82B1741bE6", bsc: "0xF4Fd8a1B412633e10527454137A29Db7Aa35F15e" };
const SEL = { uiMultiplier: "0xa60bf13d", getSValue: "0x0a562827", paused: "0x5c975abb" };

const wait = ms => new Promise(r => setTimeout(r, ms));
async function json(url, body, tries = 3) {
  for (let n = 1; ; n++) {
    try {
      const r = await fetch(url, { method: body ? "POST" : "GET", headers: { ...UA, ...keyFor(url), ...(body && { "content-type": "application/json" }) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(20000) });
      if (!r.ok) throw Object.assign(new Error(`${new URL(url).host} answered ${r.status}`), { status: r.status });
      return await r.json();
    } catch (e) {
      if (n >= tries || e.status === 404) throw e;
      await wait(e.status === 429 ? 20000 : 800 * n);
    }
  }
}

/** eth_call in small batches; returns results in input order, null where a call failed. */
async function calls(chain, list) {
  const out = Array(list.length).fill(null);
  const parts = []; for (let i = 0; i < list.length; i += 10) parts.push(i);
  const work = async () => {
    for (let i; (i = parts.shift()) !== undefined;) {
      try {
        const res = await json(RPC[chain], list.slice(i, i + 10).map(([to, data], id) => ({ jsonrpc: "2.0", id, method: "eth_call", params: [{ to, data }, "latest"] })));
        for (const x of [].concat(res)) if (x.result && x.result.length >= 66) out[i + x.id] = x.result;
      } catch (e) { console.warn(`[${chain}] ${e.message}`); }
    }
  };
  await Promise.all([work(), work(), work(), work()]);
  return out;
}
/** Shares per token held in a Solana token's own scaled-amount setting. A scheduled value counts once its time has come. */
export function scaled(s, now = Date.now()) {
  const v = Number(s && (s.newMultiplierEffectiveTimestamp * 1000 <= now ? s.newMultiplier : s.multiplier));
  return v > 0 ? v : null;
}
async function solana(mints) {
  const out = Array(mints.length).fill(null);
  for (let i = 0; i < mints.length; i += 100) {
    try {
      const r = await json(RPC.solana, { jsonrpc: "2.0", id: 1, method: "getMultipleAccounts", params: [mints.slice(i, i + 100), { encoding: "jsonParsed" }] });
      if (!r.result) throw new Error(r.error?.message ?? "no result");
      r.result.value.forEach((a, k) => { out[i + k] = scaled(a?.data?.parsed?.info?.extensions?.find(x => x.extension === "scaledUiAmountConfig")?.state); });
    } catch (e) { console.warn(`[solana] ${e.message}`); }
  }
  return out;
}
/** Where a read failed, carry over the last confirmed shares per token, for up to a day. */
export function keepConfirmed(fresh, old = {}, now = Date.now()) {
  const out = { ...fresh };
  for (const [k, o] of Object.entries(old)) if (o.shares && !out[k]?.shares && now - Date.parse(o.checkedAt) < 864e5) out[k] = { ...o, ...out[k], shares: o.shares, source: o.source, checkedAt: o.checkedAt };
  return out;
}
const word = (hex, n) => hex ? BigInt("0x" + hex.slice(2 + n * 64, 66 + n * 64)) : null;
const wad = v => v === null ? null : Number(v) / 1e18;

export const ISSUERS = {
  robinhood: { name: "Robinhood", category: "robinhood-chain-stocks-ecosystem", chain: "robinhood", ticker: s => s.toUpperCase() },
  ondo: { name: "Ondo", category: "ondo-tokenized-assets", chain: "ethereum", ticker: s => /on$/i.test(s) ? s.slice(0, -2).toUpperCase() : null },
  xstocks: { name: "xStocks", category: "xstocks-ecosystem", chain: "ethereum", ticker: s => /x$/i.test(s) ? s.slice(0, -1).toUpperCase() : null },
  // One token of each is one troy ounce of gold, so these are compared per ounce.
  paxos: { name: "Paxos Gold", ids: "pax-gold", chain: "ethereum", ticker: () => "XAU", unit: "oz" },
  tether: { name: "Tether Gold", ids: "tether-gold", chain: "ethereum", ticker: () => "XAU", unit: "oz" },
};
const CHAINS = { ethereum: "Ethereum", robinhood: "Robinhood Chain", "binance-smart-chain": "BNB Chain", hyperevm: "HyperEVM", solana: "Solana", base: "Base", arbitrum: "Arbitrum", "arbitrum-one": "Arbitrum", "polygon-pos": "Polygon", mantle: "Mantle", sui: "Sui", tron: "TRON" };
const chains = p => Object.keys(p ?? {}).filter(Boolean).map(k => CHAINS[k] ?? k[0].toUpperCase() + k.slice(1));
const when = t => typeof t === "number" && t > 0 ? new Date(t > 1e12 ? t : t * 1000).toISOString() : null;
const cleanName = n => n.replace(/\s*(•.*|\(Ondo.*\)|xStocks?|Robinhood Token.*)$/i, "").trim();

/** Contract addresses; a large list that rarely changes, so callers cache it for a day. */
export async function contracts() {
  const out = {};
  for (const x of await json(`${CG}/coins/list?include_platform=true`)) if (/robinhood|ondo|xstock|^pax-gold$|^tether-gold$/.test(x.id)) out[x.id] = x.platforms;
  return out;
}

export async function prices(platforms) {
  const rows = [], errors = []; let gold = null;   // both gold issuers come from one request, to stay under the rate limit
  for (const [issuer, cfg] of Object.entries(ISSUERS)) {
    try {
      for (let page = 1; page <= 4; page++) {
        const list = cfg.ids ? (gold ??= await json(`${CG}/coins/markets?vs_currency=usd&ids=pax-gold,tether-gold`)) : await json( `${CG}/coins/markets?vs_currency=usd&category=${cfg.category}&per_page=250&page=${page}`);
        for (const x of list) {
          const ticker = cfg.ticker(x.symbol);
          if (!ticker || !(x.current_price > 0) || !(cfg.ids ? x.id === cfg.ids : /robinhood|ondo|xstock/.test(x.id))) continue;
          rows.push({ issuer, id: x.id, ticker, name: cfg.ids ? "Gold" : cleanName(x.name), networks: chains(platforms[x.id]), symbol: x.symbol, token: x.current_price, volume: x.total_volume ?? 0, at: x.last_updated, address: platforms[x.id]?.[cfg.chain] ?? null, chain: cfg.chain, bsc: platforms[x.id]?.["binance-smart-chain"] || null, solana: platforms[x.id]?.solana || null });
        }
        if (list.length < 250) break;
        await wait(1500);
      }
    } catch (e) { errors.push(`${cfg.name}: ${e.message}`); }
    await wait(1500);
  }
  // one token per issuer and ticker: keep the most traded
  const best = new Map();
  for (const r of rows) { const k = r.issuer + r.ticker, o = best.get(k); if (!o || r.volume > o.volume) best.set(k, r); }
  return { rows: [...best.values()], errors };
}

/** The newest price of a few tokens, seconds old. One request covers them all; no key, so a Demo key's monthly allowance is not spent here. */
export async function livePrices(ids) {
  const r = await fetch(`${CG}/simple/price?ids=${ids.map(encodeURIComponent).join(",")}&vs_currencies=usd&include_last_updated_at=true`, { headers: UA, signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error(`api.coingecko.com answered ${r.status}`);
  return await r.json();
}

/** Shares per token and pause state, read from each issuer. Keyed by issuer:ticker. */
export async function terms(rows) {
  const out = {};
  for (const r of rows) if (r.ticker === "XAU") out[`${r.issuer}:XAU`] = { shares: 1, paused: null, source: "One token is one ounce" };
  const rh = rows.filter(r => r.issuer === "robinhood" && r.address), on = rows.filter(r => r.issuer === "ondo");
  const oracle = async chain => { const key = chain === "bsc" ? "bsc" : "address", list = on.filter(r => r[key]), res = await calls(chain, list.map(r => [ONDO_ORACLE[chain], SEL.getSValue + r[key].slice(2).padStart(64, "0")])); return new Map(list.map((r, i) => [r, res[i]])); };
  const mints = on.filter(r => r.solana);
  const [m, p, eth, bsc, sol] = await Promise.all([
    calls("robinhood", rh.map(r => [r.address, SEL.uiMultiplier])),
    calls("robinhood", rh.map(r => [r.address, SEL.paused])),
    oracle("ethereum"), oracle("bsc"), solana(mints.map(r => r.solana)),
  ]);
  rh.forEach((r, i) => { if (m[i]) out["robinhood:" + r.ticker] = { shares: wad(word(m[i], 0)), paused: p[i] ? word(p[i], 0) !== 0n : null, source: "Token contract on Robinhood Chain" }; });
  for (const [i, r] of mints.entries()) if (sol[i]) out["ondo:" + r.ticker] = { shares: sol[i], paused: null, source: "Ondo token on Solana" };
  for (const [found, source] of [[bsc, "Ondo oracle on BNB Chain"], [eth, "Ondo oracle on Ethereum"]])   // the documented oracles win over the Solana reading
    for (const [r, x] of found) if (x && word(x, 0) > 0n) out["ondo:" + r.ticker] = { shares: wad(word(x, 0)), paused: word(x, 1) !== 0n, source };
  const queue = rows.filter(r => r.issuer === "xstocks");
  const work = async () => {
    for (let r; (r = queue.shift());) {
      const get = p => json(`${XS}/${encodeURIComponent(r.ticker)}x${p}`).catch(() => null);
      const [info, mult] = await Promise.all([get(""), get("/multiplier?network=Ethereum")]);
      if (info || mult) out["xstocks:" + r.ticker] = {
        shares: mult?.currentMultiplier || null, source: "xStocks API", paused: info ? !!info.isTradingHalted : null,
        pending: mult?.newMultiplier > 0 ? { shares: mult.newMultiplier, at: when(mult.activationDateTime), reason: mult.reason ?? null } : null,
        networks: info?.deployments?.map(d => d.network) ?? null, operations: info?.allowedOperations ?? null,
        hours: info?.trading?.tradingHoursMode ?? null, minOrder: info?.trading?.limitsPerPeriod?.market?.minOrderFiatValue ?? null };
    }
  };
  await Promise.all(Array.from({ length: 5 }, work));
  const checkedAt = new Date().toISOString(); for (const t of Object.values(out)) if (t.shares) t.checkedAt = checkedAt;
  return out;
}

/** The underlying share's quote, as published by xStocks. Used only to show how far each token sits from it. */
export async function references(tickers) {
  const out = {}, queue = [...new Set(tickers)];
  const work = async () => {
    for (let t; (t = queue.shift());) try { const d = await json(`${XS}/${encodeURIComponent(t)}x/price-data`, null, 1); if (d.quote > 0) out[t] = d.quote; } catch { /* no reference for this one */ }
  };
  await Promise.all(Array.from({ length: 5 }, work));
  return out;
}

/**
 * Price per share. The market feed already quotes Robinhood and xStocks per share
 * (their tokens rescale balances), while Ondo is quoted per whole token.
 */
export function perShare(row, term) {
  if (row.issuer !== "ondo") return row.token;
  return term?.shares ? row.token / term.shares : null;
}
