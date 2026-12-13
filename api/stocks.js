// GET /api/stocks — stock panel data (read-only). The very first request, before any scheduled check
// has run, builds the first snapshot (charts, money flow, financials, news; no trades while markets are closed).
import { runStocks, publicStocks, RULE_V } from '../lib/stocks/engine.js';
import { loadStocks } from '../lib/stocks/store.js';

export const config = { maxDuration: 300 };

export async function GET() {
  try {
    let S = await loadStocks();
    // first request ever, or the first after a rule change: build a fresh snapshot once (no trades while markets are closed)
    if (!S || Object.values(S.markets).some(m => m.ruleV !== RULE_V)) S = (await runStocks({ source: 'init' })) || S;
    return Response.json(publicStocks(S), { headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' } });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500, headers: { 'Cache-Control': 'no-store' } });
  }
}
