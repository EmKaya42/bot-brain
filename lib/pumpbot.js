// The pump.fun paper bot round the clock. The bot itself is Python (pumpbot/) behind /api/pump, which keeps nothing: it gets the record and gives it back one
// look later. This file keeps the record and makes the looks happen:
//   · after every check of the main bot (api/cron.js), so every 15 minutes, with the page, the phone and the PC switched off. What happened to the open
//     positions in between is played back minute by minute (pumpbot/exit.py), with the prices of those minutes.
//   · about every 30 seconds while somebody has the page open (api/pumpbot.js).
// Everything here lives on what the main bot leaves over of the free plan: a look costs ~40 ms of processor and 3–8 seconds of waiting; the open page may make
// 12,000 looks a month (100 hours); Blob (2,000 writes a month for all records together) gets the record every 8 hours, the cache gets every look.
import { gzipSync } from 'node:zlib';
import { jsonStore } from './jsonstore.js';

const MIN = 6e4, num = Number.isFinite;
export const PUMP = {
  pageGap: 25e3, pageTurns: 12_000,         // looks for the open page: not closer together than this, not more than this a month
  checkGap: 15e3, again: 20e3,              // after the main check: a second look this much later when a busy source left something out
  limit: 120e3,                             // both looks together
  timeout: 55e3,                            // one look (/api/pump is cut off after 60 seconds)
  lasting: 8 * 60 * MIN,
  stale: 40 * MIN,                          // the last complete look is older: something is wrong
};
const address = () => process.env.PUMP_URL || `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL || 'bot-brain-ruby.vercel.app'}/api/pump`;
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Broken numbers of a record { t, st, view, page, fail }: such a one is never saved and never used.
export function broken(d) {
  const st = d?.st; if (!st) return ['st'];
  const bad = [], want = (x, what, min = -Infinity) => { if (!(num(x) && x >= min)) bad.push(what); };
  want(d.t, 't', 1); want(st.cash, 'cash', -1e-6); want(st.start, 'start', 1); want(st.ticks, 'ticks', 0); want(st.started, 'started', 1); want(st.acc?.n, 'acc.n', 1); want(st.acc?.before, 'acc.before'); want(st.tot?.n, 'tot.n', 0); want(st.tot?.pnl, 'tot.pnl');
  for (const k of ['positions', 'closed', 'log', 'curve', 'old']) if (!Array.isArray(st[k])) return [...bad, k];
  for (const p of st.positions) for (const [k, min] of [['id', 1], ['opened', 1], ['looked', 1], ['entry', 1e-18], ['tokens', 1e-9], ['cost', 1e-6], ['got', 0], ['last_px', 1e-18]]) want(p?.[k], `positions ${p?.id}.${k}`, min);
  for (const c of st.closed) for (const [k, min] of [['closed', 1], ['cost', 1e-6], ['got', 0], ['pnl', -Infinity], ['mult', 0]]) want(c?.[k], `closed ${c?.id}.${k}`, min);
  return bad;
}

const store = jsonStore({
  name: 'pump', key: 'botbrain:pump:v1', path: 'botbrain/pump-v1.json', file: process.env.LOCAL_PUMP_FILE || '/tmp/botbrain-pump.json',
  time: d => d.t || 0, check: broken, trustMs: 35 * MIN,
});
export const pumpSource = store.source;

async function ask(state, ms) {
  const r = await fetch(address(), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: gzipSync(JSON.stringify({ state })), signal: AbortSignal.timeout(ms) });
  const text = await r.text(); let d = null; try { d = JSON.parse(text); } catch { /* an error page */ }
  if (!r.ok || !d) throw new Error(`HTTP ${r.status}${d?.error ? ': ' + d.error : r.ok ? ', okunamayan cevap' : ''}`);
  return d;
}
// Why an answer is not the next state of our record ('' = it is). The page shows these texts.
function refused(old, d) {
  const failed = (d.view?.errors || []).find(e => String(e).startsWith('tur hatası')); if (failed) return failed;
  if (!d.state || !d.view) return 'boş cevap';
  if (d.state.ticks !== (old?.ticks || 0) + 1 || (old && d.state.started !== old.started)) return `kaydın devamı değil (tur ${old?.ticks ?? 0} → ${d.state.ticks})`;
  const bad = broken({ t: 1, st: d.state }); return bad.length ? `bozuk sayı: ${bad.slice(0, 5).join(', ')}` : '';
}

async function look({ page = false, timeout = PUMP.timeout } = {}) {
  const d = await store.load({ writer: true }) || { t: 0 }, now = Date.now(), m = new Date(now).toISOString().slice(0, 7), used = d.page?.m === m ? d.page.n : 0;
  if (now - d.t < (page ? PUMP.pageGap : PUMP.checkGap) || (page && used >= PUMP.pageTurns)) return d;
  const next = { ...d, t: now, page: { m, n: used + (page ? 1 : 0) } }; delete next.fail;
  let a, why;
  try { a = await ask(d.st || null, timeout); why = refused(d.st, a); } catch (e) { why = e.name === 'TimeoutError' ? `${Math.round(timeout / 1000)} saniyede cevap gelmedi` : e.message; }
  if (why) {                                // the record stays as it was, the next look does what this one could not
    console.log(`[pump] look failed: ${why}`);
    next.fail = { n: (d.fail?.n || 0) + 1, t: d.fail?.t || now, why: why.slice(0, 200) };
    if (!d.st) return next;                 // not even a first look: nothing to keep
  } else {
    next.st = a.state;
    next.view = a.view.stats ? a.view : { ...d.view, errors: a.view.errors, again: a.view.again };      // a look without prices has no results: the last ones stay
    if (Math.abs(a.view.stats?.gap || 0) > 0.01 + 1e-4 * a.state.tot.n) console.log(`[pump] the money does not add up: ${a.view.stats.gap} $`);
  }
  return (await store.save(next, { lasting: !d.persistedAt || now - d.persistedAt >= PUMP.lasting })).doc;
}

// One look at a time in this process: whoever comes while one is under way gets its result. (Between processes the storage drops the later one.)
let under = null;
export function pumpLook(opt) { return under || (under = look(opt).finally(() => { under = null; })); }

// After the main bot's check: one look, and a second one when a busy source left something out.
export async function pumpCheck({ limit = PUMP.limit } = {}) {
  const end = Date.now() + limit, left = () => Math.min(PUMP.timeout, end - Date.now());
  let d = await pumpLook({ timeout: left() });
  if (d.view?.again && !d.fail && left() > PUMP.again + 10e3) { await sleep(PUMP.again); d = await pumpLook({ timeout: left() }); }
  return d;
}

// What the page gets: the record without what only the bot needs. whole: with the rows of the watch book (pumpbot/watch.py), for the research (NOTLAR.md, pump.fun)
export const pumpAnswer = (d, whole = false) => ({
  now: Date.now(), t: d?.t || null, view: d?.view || null, fail: d?.fail || null, st: d?.st ? { ...d.st, seen: undefined, obs: whole ? d.st.obs : undefined } : null,
  page: { m: d?.page?.m || null, n: d?.page?.n || 0, most: PUMP.pageTurns }, writes: d?.writes || null, persistedAt: d?.persistedAt || null,
});
export const readPump = () => store.load();
