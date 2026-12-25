// Private scheduled check (Vercel Schedules, every 15 min on Hobby) — keeps the bot running 24/7
// when nobody has the dashboard open. Stops and targets hit in between are found from 1m candles.
// The free plan delivers every run late, this one always by the same 612 seconds (all runs from 18 to 25 Dec 2026): the minutes 6, 21, 36 and 51 in vercel.json therefore
// come about 70 seconds after a quarter of an hour, when the exchange has closed its candles (Research 86). Another lateness in the log: move the minutes.
// One log line per delivery, so a gap in checks can be traced to "not delivered", "delivered late" or "ran".
import { handleSchedule } from '@vercel/schedules';
import { runTick } from '../lib/engine.js';
import { runOptions } from '../lib/optbook.js';
import { stateSource } from '../lib/store.js';

const cpu = () => { const { user, system } = process.cpuUsage(); return (user + system) / 1e6; };

export const POST = handleSchedule(async (meta) => {
  const late = Math.round((Date.now() - meta.scheduledAt.getTime()) / 1000);
  if (late > 20 * 60) { console.log(`[cron] skip stale run ${meta.executionId} · ${late}s late`); return; } // stale replays after an outage
  const st = await runTick({ source: 'schedule', cpu });
  console.log(`[cron] run ${meta.executionId} · ${late}s late · ${st ? `checked · ${process.env.VERCEL_REGION || 'local'} · went on from ${stateSource() || 'nothing'}${st.persistedAt >= st.lastTick ? ' · lasting write' : ''} · ${cpu().toFixed(1)}s processor` : 'busy (another check running)'}`);
  // Paper options books (türev paneli → Defter). Separate state; a failure here never affects the main bot.
  try {
    const main = st ? st.positions.map(p => ({ id: p.id, coin: p.coin, dir: p.dir, openedAt: p.openedAt })) : null;
    const o = await runOptions({ main });
    const errs = Object.entries(o.errors || {});
    if (errs.length) console.log(`[opt] data errors: ${errs.map(([k, v]) => `${k} ${v}`).join(' · ')}`);
  } catch (e) { console.log(`[opt] failed: ${e.message}`); }
});
