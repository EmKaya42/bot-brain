// The main bot's state: one JSON document, kept by lib/jsonstore.js (Vercel Blob + Runtime Cache; a local file with LOCAL_STORE=1).
// Only the scheduled check (api/cron) writes it; the dashboard (api/state) reads.
import { jsonStore, BACKEND } from './jsonstore.js';

const num = Number.isFinite;
// The numbers the account stands on. A state in which one of them is not a real number is never saved and never used.
export function brokenNumbers(s) {
  const bad = [], need = (o, ks, name) => { for (const k of ks) if (!num(o?.[k])) bad.push(`${name}.${k}`); };
  if (!(num(s.balance) && s.balance > 0)) bad.push('balance');
  if (!Array.isArray(s.positions)) bad.push('positions');
  else for (const p of s.positions) need(p, ['entry', 'qty', 'sl', 'r', 'lastCheck'], p.coin);
  if (s.basket) { need(s.basket, ['net'], 'basket'); for (const [c, x] of Object.entries(s.basket.pos || {})) need(x, ['q', 'e', 'm'], `basket ${c}`); }
  for (const [id, b] of Object.entries(s.lab?.books || {})) { need(b, ['balance'], `lab ${id}`); for (const p of b.positions || []) need(p, ['entry', 'qty', 'sl', 'lastCheck'], `lab ${id} ${p.coin}`); }
  return bad;
}
const store = jsonStore({
  name: 'state', key: 'botbrain:state:v1', path: 'botbrain/state-v1.json', file: process.env.LOCAL_STORE_FILE || '/tmp/botbrain-state.json',
  time: s => s.lastTick || 0, check: brokenNumbers, backup: { every: 864e5, n: 7 },
});
export { BACKEND };
export const SHARED = BACKEND === 'local';    // true: the dashboard may run checks, too (local preview)
export const loadState = store.load;          // ({ writer }) writer: the caller runs a check and saves it
export const saveState = store.save;          // (state, { lasting }) → { ok, lasting, doc }
export const stateSource = store.source;      // where the last loaded copy came from: mem, cache, blob, backup

let running = false;
// One check at a time in this instance; checks of two instances at the same time are found when saving (lib/jsonstore.js).
export async function withLock(fn) {
  if (running) return null;
  running = true;
  try { return await fn(); } finally { running = false; }
}
