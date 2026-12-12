// GET /api/state — dashboard data. Runs a check first when the last one is over a minute old,
// so the bot checks every minute while someone has the dashboard open.
import { runTick, publicState } from '../lib/engine.js';
import { loadState } from '../lib/store.js';
import { CONFIG } from '../lib/config.js';

export const config = { maxDuration: 300 };

export async function GET(request) {
  try {
    const url = new URL(request.url);
    let st = await loadState();
    if (url.searchParams.get('tick') !== '0' && (!st || Date.now() - st.lastTick > CONFIG.MIN_TICK_MS)) {
      st = (await runTick({ source: 'dashboard' })) || (await loadState());
    }
    return Response.json(publicState(st), { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500, headers: { 'Cache-Control': 'no-store' } });
  }
}
