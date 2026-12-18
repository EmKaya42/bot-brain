// Private scheduled check (Vercel Schedules, every 15 min on Hobby) — keeps the bot running 24/7
// when nobody has the dashboard open. Stops and targets hit in between are found from 1m candles.
// One log line per delivery, so a gap in checks can be traced to "not delivered", "delivered late" or "ran".
import { handleSchedule } from '@vercel/schedules';
import { runTick } from '../lib/engine.js';

export const POST = handleSchedule(async (meta) => {
  const late = Math.round((Date.now() - meta.scheduledAt.getTime()) / 1000);
  if (late > 20 * 60) { console.log(`[cron] skip stale run ${meta.executionId} · ${late}s late`); return; } // stale replays after an outage
  const st = await runTick({ source: 'schedule' });
  console.log(`[cron] run ${meta.executionId} · ${late}s late · ${st ? 'checked' : 'busy (another check running)'}`);
});
