// Private scheduled check (Vercel Schedules, every 15 min on Hobby) — keeps the bot running 24/7
// when nobody has the dashboard open. Stops and targets hit in between are found from 1m candles.
import { handleSchedule } from '@vercel/schedules';
import { runTick } from '../lib/engine.js';

export const POST = handleSchedule(async (meta) => {
  if (Date.now() - meta.scheduledAt.getTime() > 20 * 60_000) return; // skip stale replays after an outage
  await runTick({ source: 'schedule' });
});
