// GET /api/state — dashboard data. Read-only: only the scheduled check writes the state (see lib/store.js). In the local preview (LOCAL_STORE=1) it
// also runs a check when the last one is over a minute old.
import { runTick, publicState } from '../lib/engine.js';
import { loadState, stateSource, SHARED } from '../lib/store.js';
import { CONFIG } from '../lib/config.js';

export const config = { maxDuration: 300 };

export async function GET(request) {
  try {
    const url = new URL(request.url);
    let st = await loadState();
    if (SHARED && url.searchParams.get('tick') !== '0' && (!st || Date.now() - st.lastTick > CONFIG.MIN_TICK_MS)) {
      st = (await runTick({ source: 'dashboard' })) || (await loadState());
    }
    // which server answered and which copy it used (the runtime cache is one per region: the check and the panel must run in the same one)
    return Response.json(publicState(st), { headers: { 'Cache-Control': 'no-store', 'X-Kayit': `${process.env.VERCEL_REGION || 'local'} ${stateSource() || '-'}` } });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500, headers: { 'Cache-Control': 'no-store' } });
  }
}
