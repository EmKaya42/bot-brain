// GET /api/state — dashboard data. Read-only: only the scheduled check writes the state (see lib/store.js). In the local preview (LOCAL_STORE=1) it
// also runs a check when the last one is over a minute old.
import { runTick, publicState } from '../lib/engine.js';
import { loadState, stateSource, SHARED } from '../lib/store.js';
import { CONFIG } from '../lib/config.js';

export const config = { maxDuration: 300 };

// Seconds Vercel's CDN may hand out this answer again: until the next check is due (nothing can change before), then 15 at a time. Until 25 Dec 2026
// every open page had it made anew every 20 seconds. One panel left open used more of the free plan (4 processor hours, 10 GB, a million cache units a
// month) than the bot itself, and a plan used up stops the bot for 30 days.
const keep = st => Math.round(Math.min(CONFIG.EVERY_MS, Math.max(15_000, (st?.lastTick || 0) + CONFIG.EVERY_MS - Date.now())) / 1000);

export async function GET(request) {
  try {
    const url = new URL(request.url);
    let st = await loadState();
    if (SHARED && url.searchParams.get('tick') !== '0' && (!st || Date.now() - st.lastTick > CONFIG.MIN_TICK_MS)) {
      st = (await runTick({ source: 'dashboard' })) || (await loadState());
    }
    // which server answered and which copy it used (the runtime cache is one per region: the check and the panel must run in the same one)
    return Response.json(publicState(st), { headers: { 'Cache-Control': `public, max-age=0, s-maxage=${keep(st)}`, 'X-Kayit': `${process.env.VERCEL_REGION || 'local'} ${stateSource() || '-'}` } });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500, headers: { 'Cache-Control': 'no-store' } });
  }
}
