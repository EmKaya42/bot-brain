// Private scheduled stock check (Vercel Schedules): every 2 hours on weekdays, 07:40-21:40 UTC,
// which covers Borsa İstanbul (07:00-15:00 UTC) and New York (14:30-21:00 UTC in winter).
import { handleSchedule } from '@vercel/schedules';
import { runStocks } from '../lib/stocks/engine.js';

export const POST = handleSchedule(async (meta) => {
  if (Date.now() - meta.scheduledAt.getTime() > 60 * 60_000) return; // skip stale replays after an outage
  await runStocks({ source: 'schedule' });
});
