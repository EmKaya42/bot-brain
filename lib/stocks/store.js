// The stock panel's state (lib/stocks/engine.js): one JSON document of its own, kept by lib/jsonstore.js. About 8 checks on a weekday, each saved.
import { jsonStore } from '../jsonstore.js';

const num = Number.isFinite;
const broken = S => Object.entries(S.markets || { '?': {} }).flatMap(([id, m]) => [
  ...(num(m.cash) ? [] : [`${id}.cash`]),
  ...(m.positions || []).filter(p => !(num(p.qty) && num(p.entry) && num(p.cost))).map(p => `${id} ${p.b || p.s}`),
]);
const store = jsonStore({
  name: 'stocks', key: 'botbrain:stocks:v1', path: 'botbrain/stocks-v1.json', file: process.env.LOCAL_STOCKS_FILE || '/tmp/botbrain-stocks.json',
  time: S => S.lastRun || S.createdAt || 0, check: broken, freshMs: 150 * 6e4,
});
export const loadStocks = store.load, saveStocks = store.save;
