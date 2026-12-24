// The options books' state (lib/optbook.js): one JSON document of its own, kept by lib/jsonstore.js.
// Every check goes to the cache; Blob gets it when a position opens or closes and otherwise every 6 hours.
import { jsonStore } from './jsonstore.js';

const num = Number.isFinite;
const broken = s => Object.entries(s.books || { '?': {} }).flatMap(([id, b]) => [
  ...(num(b.eq) ? [] : [`${id}.eq`]),
  ...(b.open || []).filter(p => !(num(p.q) && num(p.fees) && num(p.ex) && p.legs?.every(l => num(l.open) && num(l.k)))).map(p => `${id} ${p.id}`),
]);
const store = jsonStore({
  name: 'opt', key: 'botbrain:opt:v1', path: 'botbrain/opt-v1.json', file: process.env.LOCAL_OPT_FILE || '/tmp/botbrain-opt.json',
  time: s => s.lastRun || 0, check: broken, trustMs: 35 * 6e4,
});
export const loadOpt = store.load, saveOpt = store.save;
