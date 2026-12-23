// Model Context Protocol over HTTP: lets AI agents read the same data as the site. Read-only.
const TICKER = { type: "string", description: "Stock or ETF ticker, for example AAPL" };
const TOOLS = [
  { name: "search_assets", description: "Find tokenized stocks and ETFs by ticker or company name.", inputSchema: { type: "object", properties: { query: { type: "string" } }, required: ["query"] } },
  { name: "compare_issuers", description: "Rank issuers of one stock by how many shares an amount of US dollars gets. Market prices, before fees and slippage.", inputSchema: { type: "object", properties: { ticker: TICKER, amount: { type: "number", minimum: 1, maximum: 1000000, default: 1000 } }, required: ["ticker"] } },
  { name: "corporate_actions", description: "Scheduled and recent changes to how many shares one token represents (splits, reverse splits, large adjustments).", inputSchema: { type: "object", properties: { ticker: TICKER }, required: ["ticker"] } },
  { name: "price_history", description: "Recorded price per share for each issuer.", inputSchema: { type: "object", properties: { ticker: TICKER, days: { type: "number", minimum: 1, maximum: 90, default: 7 } }, required: ["ticker"] } },
].map(t => ({ ...t, annotations: { readOnlyHint: true } }));

function run(market, name, a = {}) {
  const need = (ok, m) => { if (!ok) throw new Error(m); };
  if (name === "search_assets") { need(typeof a.query === "string", "query must be text"); const q = a.query.toLowerCase(); return market.list().filter(x => `${x.ticker} ${x.name}`.toLowerCase().includes(q)).slice(0, 20); }
  need(typeof a.ticker === "string" && market.assets.has(a.ticker.toUpperCase()), "Unknown ticker. Use search_assets first.");
  if (name === "compare_issuers") { const n = a.amount ?? 1000; need(typeof n === "number" && n >= 1 && n <= 1e6, "amount must be from 1 to 1000000"); return market.compare(a.ticker, n); }
  if (name === "corporate_actions") return market.actions(a.ticker);
  const d = a.days ?? 7; need(typeof d === "number" && d > 0 && d <= 90, "days must be from 1 to 90"); return market.history(a.ticker, d);
}
export function handleMcp(market, m) {
  const err = (code, message) => ({ jsonrpc: "2.0", id: m?.id ?? null, error: { code, message } });
  if (!m || Array.isArray(m) || m.jsonrpc !== "2.0" || typeof m.method !== "string") return err(-32600, "Invalid request");
  if (m.id === undefined) return null;
  const ok = result => ({ jsonrpc: "2.0", id: m.id, result });
  switch (m.method) {
    case "initialize": return ok({ protocolVersion: ["2025-03-26", "2025-06-18"].includes(m.params?.protocolVersion) ? m.params.protocolVersion : "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "weighcat", version: "1.0.0" } });
    case "ping": return ok({});
    case "tools/list": return ok({ tools: TOOLS });
    case "tools/call": {
      if (!TOOLS.some(t => t.name === m.params?.name)) return err(-32602, "Unknown tool");
      try { return ok({ content: [{ type: "text", text: JSON.stringify(run(market, m.params.name, m.params.arguments)) }] }); }
      catch (e) { return ok({ content: [{ type: "text", text: e.message }], isError: true }); }
    }
  }
  return err(-32601, "Unknown method");
}
