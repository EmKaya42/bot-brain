// GET /api/pumpbot — the record of the pump.fun paper bot, for /pump.html. The bot runs without the page (api/cron.js, every 15 minutes).
//   ?tur=1   the page is open: have a look now if the last one is more than 25 seconds ago (lib/pumpbot.js keeps the page's share of the month)
// Nothing can be sent in: no orders (there are none), no other record, no reset. The page is public.
import { pumpAnswer, pumpLook, readPump } from '../lib/pumpbot.js';

export const config = { maxDuration: 60 };

export async function GET(req) {
  try {
    const d = new URL(req.url).searchParams.has('tur') ? await pumpLook({ page: true }) : await readPump();
    return Response.json(pumpAnswer(d), { headers: { 'Cache-Control': 'public, s-maxage=20' } });
  } catch (e) { return Response.json({ error: e.message }, { status: 502, headers: { 'Cache-Control': 'no-store' } }); }
}
