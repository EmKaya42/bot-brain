// GET /api/candles?coin=BTC&tf=1H — OKX perpetual candles for the main panel's position chart.
// The panel reads OKX directly first; this is the fallback when the phone cannot reach OKX itself. Read-only market data.
import { okxCandles } from '../lib/sources.js';

export const config = { maxDuration: 20 };
const TFS = new Set(['15m', '1H', '4H']);

export async function GET(req) {
  const p = new URL(req.url).searchParams, coin = (p.get('coin') || '').toUpperCase(), tf = TFS.has(p.get('tf')) ? p.get('tf') : '1H';
  if (!/^[A-Z0-9]{1,20}$/.test(coin)) return Response.json({ error: 'coin?' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
  try {
    const data = (await okxCandles(coin, tf, 300)).map(({ t, o, h, l, c }) => ({ t, o, h, l, c }));
    return Response.json({ coin, tf, data }, { headers: { 'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=60' } });
  } catch (err) {
    return Response.json({ coin, tf, error: err.message }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }
}
