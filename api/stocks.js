// GET /api/stocks — stock panel data (read-only). The very first request, before any scheduled check
// has run, builds the first snapshot (charts, money flow, financials, news; no trades while markets are closed).
import { runStocks, publicStocks } from '../lib/stocks/engine.js';
import { loadStocks } from '../lib/stocks/store.js';

export const config = { maxDuration: 300 };

export async function GET() {
  try {
    let S = await loadStocks();
    if (!S) S = await runStocks({ source: 'init' });
    return Response.json(publicStocks(S), { headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' } });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500, headers: { 'Cache-Control': 'no-store' } });
  }
}
