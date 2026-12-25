// Do the past-data tests look into the future? Every number they read is compared with the simulated clock (casus.mjs), and the same tests are run once
// more with everything after some moment replaced by random numbers: up to that moment not a single trade may change. All data is made up here.
// The rules of the bot were chosen with these four scripts, so a look into the future in one of them would make every rule look better than it is.
// The last part puts such mistakes in on purpose, one at a time: each of them has to be noticed.
// usage: node scripts/test/saat.mjs [part of a name] · V=1 prints the results of the runs
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { CORE, DAY, HOUR, MIN, Market, rng, run } from './piyasa.mjs';
import { MARKETS } from '../../lib/stocks/config.js';

const ROOT = join(import.meta.dirname, '../..'), W = mkdtempSync(join(tmpdir(), 'saat-')), T0 = Date.UTC(2026, 9, 1), WARM = 26, DAYS = 3;
process.on('exit', () => rmSync(W, { recursive: true, force: true }));
for (const d of ['a/mum', 'a/gun', 'a/alici', 'a/hisse', 'b/mum', 'b/gun', 'b/alici', 'kopya/scripts']) mkdirSync(join(W, d), { recursive: true });

// Every file is written twice: a = the past as it was, b = the same with random numbers in place of everything that was not known yet at the cut.
const R = rng(11), Z = rng(12), R5 = rng(13), f = () => Math.exp((Z() - 0.5) * 1.6), put = (d, file, x) => writeFileSync(join(W, d, file), JSON.stringify(x));
const CUT = T0 + 1.6 * DAY + 5 * MIN, CUTDAY = T0 - 20 * DAY;
const candle = (k, cut, len) => { if (k.t + len <= cut) return k; const o = k.t >= cut ? k.o * f() : k.o, c = k.c * f(); return { t: k.t, o, h: Math.max(o, c) * (1 + Z() * 0.1), l: Math.min(o, c) * (1 - Z() * 0.1), c, v: k.v * f() }; };
const late = (k, known, cut, ...keys) => { if (known <= cut) return k; const x = Array.isArray(k) ? [...k] : { ...k }; for (const q of keys) x[q] *= f(); return x; };
const save = (file, x, change) => { put('a', file, x); if (change) put('b', file, change(x)); };

// ── the made-up past: candles of all lengths, funding, volume, buyers and sellers, long/short ratios …
{
  const COINS = CORE.slice(0, 8), M = new Market({ t0: T0, coins: 10, days: DAYS, warm: WARM, seed: 23 }), n = (WARM + DAYS) * 1440, t0 = M.start, end = t0 + n * MIN;
  const rows = (c, m) => { const a = M.tf(c, m); return Array.from({ length: n / m }, (_, j) => ({ t: t0 + j * m * MIN, o: a.o[j], h: a.h[j], l: a.l[j], c: a.c[j], v: a.v[j] / a.c[j] })); };
  for (const c of COINS) {
    for (const [f, m, d] of [['5m', 5, 5], ['15m', 15, 12], ['1h', 60, WARM], ['4h', 240, WARM]]) save(`mum/${c}_${f}.json`, rows(c, m).filter(k => k.t >= T0 - d * DAY), x => x.map(k => candle(k, CUT, m * MIN)));   // d days before the test begins
    const h1 = rows(c, 60), times = (from, step) => Array.from({ length: Math.ceil((end - from) / step) }, (_, i) => from + i * step);
    save(`mum/${c}_funding.json`, times(t0, 8 * HOUR).map(t => ({ t, f: (R() - 0.45) * 0.0012 })), x => x.map(k => (k.t <= CUT ? k : { t: k.t, f: (Z() - 0.5) * 0.004 })));
    save(`mum/${c}_fre.json`, { t0: T0 - DAY, step: 5 * MIN, f: times(T0 - DAY, 5 * MIN).map(() => Math.round((R5() - 0.45) * 12000)) }, x => ({ ...x, f: x.f.map((v, i) => (x.t0 + i * x.step <= CUT ? v : Math.round((R5() - 0.5) * 40000))) }));
    save(`mum/${c}_ovol.json`, h1.map(k => ({ t: k.t, c: k.c, v: k.v * k.c })), x => x.map(k => late(k, k.t + HOUR, CUT, 'c', 'v')));
    save(`mum/${c}_met.json`, h1.map(k => [k.t + HOUR, 1 + R(), 1e6 * (1 + R()), 1 + R(), (R() - 0.5) * 0.6]), x => x.map(k => late(k, k[0], CUT, 1, 2, 3, 4)));
    save(`mum/${c}_flow.json`, { taker: h1.map(k => ({ t: k.t, buy: 1e6 * (0.7 + 0.6 * R()), sell: 1e6 * (0.7 + 0.6 * R()) })), ...(c === COINS[1] ? {} : { tk15: rows(c, 15).map(k => ({ t: k.t, buy: 3e5 * (0.6 + 0.8 * R()), sell: 3e5 * (0.6 + 0.8 * R()) })) }), oi: h1.map(k => ({ t: k.t, oi: 1e8 * (1 + 0.02 * R()) })), bin: rows(c, 15).map(k => ({ t: k.t, o: k.o, c: k.c, v: k.v, b: k.v * (0.35 + 0.3 * R()) })),
      tk5: times(T0 - DAY, 5 * MIN).map(t => ({ t, buy: 1e5 * (0.6 + 0.8 * R5()), sell: 1e5 * (0.6 + 0.8 * R5()) })), oi5: times(T0 - DAY, 5 * MIN).map(t => ({ t, oi: 1e8 * (1 + 0.02 * R5()) })) },
      x => ({ taker: x.taker.map(k => late(k, k.t + HOUR, CUT, 'buy', 'sell')), ...(x.tk15 ? { tk15: x.tk15.map(k => late(k, k.t + 15 * MIN, CUT, 'buy', 'sell')) } : {}), oi: x.oi.map(k => late(k, k.t, CUT, 'oi')), bin: x.bin.map(k => late(k, k.t + 15 * MIN, CUT, ...(k.t >= CUT ? ['o'] : []), 'c', 'v', 'b')),
        tk5: x.tk5.map(k => late(k, k.t + 5 * MIN, CUT, 'buy', 'sell')), oi5: x.oi5.map(k => late(k, k.t + 5 * MIN, CUT, 'oi')) }));
  }
  save('fng.json', Array.from({ length: WARM + DAYS + 1 }, (_, i) => ({ t: t0 + i * DAY, v: Math.round(15 + 70 * R()) })), x => x.map(k => (k.t <= CUT ? k : { t: k.t, v: Math.round(100 * Z()) })));
}
// … days of 64 coins for the basket, and four years of eight American stocks
const path = (n, vol, x = 100 * Math.exp(4 * R())) => Array.from({ length: n }, () => { const o = x; x *= Math.exp((R() - 0.5) * vol); return [o, Math.max(o, x) * (1 + R() * vol / 3), Math.min(o, x) * (1 - R() * vol / 3), x]; });
{
  const n = 130, t0 = T0 - n * DAY;
  for (const c of ['BTC', ...Array.from({ length: 63 }, (_, i) => 'K' + i)]) {
    const usd = 1e7 * Math.exp(3 * R()), k = path(n, 0.12).map((x, i) => [t0 + i * DAY, ...x, usd * (0.5 + R()), 1]); save(`gun/${c}.json`, k, x => x.map(r => late(r, r[0] + DAY, CUTDAY, 1, 2, 3, 4, 5)));
    save(`alici/${c}.json`, k.map(x => { const s = 0.4 + 0.2 * R(); return [x[0], x[5] * (1 - s), x[5] * s]; }), x => x.map(r => late(r, r[0] + DAY, CUTDAY, 1, 2)));
  }
  const t1 = T0 - 1200 * DAY + 14.5 * HOUR, week = Array.from({ length: 1200 }, (_, i) => t1 + i * DAY).filter(t => new Date(t).getUTCDay() % 6);
  for (const s of [MARKETS.us.index, ...MARKETS.us.universe.slice(0, 8)]) save(`hisse/${s.replace(/[^A-Za-z0-9.-]/g, '_')}.json`, path(week.length, 0.05).map(([o, h, l, c], i) => ({ t: week[i], o, h, l, c, v: 1e6 * (0.5 + R()) })));
}

// ── one run of a script, with the watcher or without it
function go([script, args, env], watcher = true) {
  const r = spawnSync(process.execPath, [...(watcher ? ['--import', pathToFileURL(join(import.meta.dirname, 'casus.mjs')).href] : []), script, ...args], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, ...env } });
  const out = r.stdout + r.stderr, m = out.match(/okunan: (\d+) · erken: (\d+)/); if (process.env.V) console.log(out.slice(0, 6000));
  if (r.status !== 0) throw new Error(`${script} ${args.slice(0, 3).join(' ')}: çalışmadı\n${out.slice(-1500)}`);
  return { out, reads: m ? +m[1] : null, early: m ? +m[2] : null, where: m ? out.slice(m.index).split('\n').slice(1, 6).join('\n') : '' };
}
const TESTS = {   // name → [script, arguments, environment]; p = the folder of the data: a or b
  sinyal: (v, p) => ['scripts/backtest.mjs', [join(W, p, 'mum'), ...v], { FNG: join(W, p, 'fng.json'), DAYS: String(DAYS), NOHALF: '1', LATE: '10' }],
  trend: (v, p) => ['scripts/trend-backtest.mjs', [join(W, p, 'mum'), String(DAYS), '0', ...v], {}],
  hisse: (v, p) => ['scripts/stock-backtest.mjs', [join(W, p, 'hisse'), 'us', ...v], { YEARS: '2' }],
  sepet: (v, p) => ['scripts/basket-test.mjs', [join(W, p, 'gun'), '', new Date(T0 - 45 * DAY).toISOString().slice(0, 10)], { TAKER: join(W, p, 'alici') }],
};
const clean = (name, v = [], least = 1e5) => { const r = go(TESTS[name](v, 'a')); if (r.early) throw new Error(`${r.early} sayı zamanından önce okundu:\n${r.where}`); if (r.early == null || r.reads < least) throw new Error(`denetçi ${r.reads} sayı gördü, en az ${least} olmalıydı: bir şey okunmadı`); return r; };
const trades = (out, name) => +(out.split('\n').find(l => l.startsWith(name + ' '))?.trim().split(/\s+/)[1] ?? NaN);

// the rules that are run: today's two (the bot's and the lab's), then as few others as possible until every option that was ever tried has had its turn
const ALL = JSON.parse(spawnSync(process.execPath, [join(ROOT, 'scripts/backtest.mjs'), join(W, 'a/mum'), '--list'], { encoding: 'utf8', maxBuffer: 1 << 28 }).stdout.split('\n')[0]);
const optsOf = s => Object.entries(s).flatMap(([k, v]) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).map(x => `${k}.${x}`) : v === false || v === 0 ? [] : [k]));
const PICK = ['Pqs20gs', 'PqD0'], withOpt = o => Object.keys(ALL).find(n => optsOf(ALL[n]).some(x => x.startsWith(o)));
{
  const left = new Map(Object.entries(ALL).map(([n, s]) => [n, new Set(optsOf(s))])), take = n => { const have = [...left.get(n)]; left.delete(n); for (const x of left.values()) for (const o of have) x.delete(o); };
  PICK.forEach(take);
  for (;;) { const [n, s] = [...left].reduce((a, b) => (b[1].size > a[1].size ? b : a)); if (!s.size) break; PICK.push(n); take(n); }
}
const TREND = ['m42', 'dc60', 'ens75', 'D', 'Dg3', 'Dp3', 'Dd2', 'Dv24', 'Ds24x2', 'Dl', 'Dw', 'lmx', 'ldx', 'Dm', 'Dd', 'm42d3'], STOCK = ['u5rs', 'b8rs', 'b8rsr', 'current', 'pullFlow', 'trend', 'sma50', 'rot5s', 'u5flow', 'u5yr', 'ew'];

// ── the same run with a changed future: the account of every hour (or day) up to the cut must be the same
function future(name, v, script = null) {
  const cut = name === 'sepet' ? CUTDAY - DAY : CUT, files = name === 'sepet' ? [''] : v.map(n => (name === 'trend' ? `_0_${n}.json` : `_${n}.json`)), out = ['a', 'b'].map(p => {
    const [f, args, env] = TESTS[name](v, p), o = join(W, p, 'sonuc'); go([script || f, args, { ...env, ...(name === 'sepet' ? { OUT: o } : { EQOUT: o }) }], false);
    return files.map(x => JSON.parse(readFileSync(o + x, 'utf8')));
  });
  let same = 0, after = 0; const bad = [];
  for (const [i, a] of out[0].entries()) { const b = new Map(out[1][i]); for (const [t, x] of a) if (t <= cut) { if (Math.abs(x - b.get(t)) < 1e-6) same++; else bad.push(`${v[i] || name} ${new Date(t).toISOString().slice(0, 16)}: ${x} ↔ ${b.get(t)}`); } else if (Math.abs(x - b.get(t)) > 0.01) after++; }
  return { same, after, bad };
}
const steady = (name, v = [], least = 20) => { const r = future(name, v); if (r.bad.length) throw new Error(`gelecek değişince geçmiş de değişti (${r.bad.length} yerde): ${r.bad.slice(0, 3).join(' · ')}`); if (r.same < least || !r.after) throw new Error(`karşılaştırma boş: önce ${r.same} aynı değer, sonra ${r.after} farklı`); return `${r.same} aynı değer`; };

// ── mistakes put in on purpose: [script, what is replaced, by what, which runs]
const copy = (file, from, to) => {
  const s = readFileSync(join(ROOT, 'scripts', file), 'utf8'); if (s.split(from).length !== 2) throw new Error(`${file}: bozulacak satır bulunamadı (${from.slice(0, 50)})`);
  const f = join(W, 'kopya/scripts', `${file.slice(0, -4)}_${rng(from.length * 31 + to.length)()}.mjs`); writeFileSync(f, s.replace(from, () => to)); return f;
};
symlinkSync(join(ROOT, 'lib'), join(W, 'kopya/lib'));
const caught = (name, v, file, from, to, how = 'okuma') => () => {
  const f = copy(file, from, to), [, args, env] = TESTS[name](v, 'a');
  if (how === 'okuma') { const r = go([f, args, env]); if (!r.early) throw new Error('denetçi bu hatayı görmedi'); }
  else if (!future(name, v, f).bad.length) throw new Error('gelecek değişince sonuç aynı kaldı: bu hata görülmedi');
};
const MISTAKES = {
  'kapanmamış mumu okuyan slice': ['sinyal', ['PqD0'], 'backtest.mjs', 'if (k[mid].t + m <= T) lo = mid + 1', 'if (k[mid].t <= T) lo = mid + 1'],
  'kapanmamış mumla grafik oyu': ['sinyal', ['PqD0'], 'backtest.mjs', 'n = firstAfter(k, T - TFMS[tf] + 1)', 'n = firstAfter(k, T + 1)'],
  'sonraki fonlama oranı': ['sinyal', ['PqD0'], 'backtest.mjs', 'for (const x of fund[coin]) { if (x.t > T) break; v = x.f; }', 'for (const x of fund[coin]) { v = x.f; if (x.t > T) break; }'],
  'bitmemiş saatin hacmi': ['sinyal', [withOpt('vol.')], 'backtest.mjs', 'if (k[mid].t + 3.6e6 <= T) lo = mid + 1', 'if (k[mid].t <= T) lo = mid + 1'],
  'bitmemiş saatin para akışı': ['sinyal', ['Pqs20gsm60'], 'backtest.mjs', 'lastBefore(F.taker, T, 3.6e6);', 'lastBefore(F.taker, T, 0);'],
  'bitmemiş çeyrek saatin para akışı': ['sinyal', ['PqD0'], 'backtest.mjs', 'lastBefore(F.tk15, T, 9e5)', 'lastBefore(F.tk15, T, 0)'],
  'henüz ilan edilmemiş fonlama oranı': ['sinyal', ['Pqs20gsfrL'], 'backtest.mjs', 'i = Math.floor((T - e.t0) / e.step);', 'i = Math.floor((T - e.t0) / e.step) + 1;'],
  'bitmemiş beş dakikanın para akışı': ['sinyal', ['canliL5'], 'backtest.mjs', 'lastBefore(F.tk5, T, 3e5)', 'lastBefore(F.tk5, T, 0)'],
  'bitmemiş beş dakikanın açık pozisyonu': ['sinyal', ['canliL5'], 'backtest.mjs', 'lastBefore(F.oi5, T, 3e5)', 'lastBefore(F.oi5, T, 0)'],
  'yarınki korku endeksi': ['sinyal', [withOpt('fear')], 'backtest.mjs', 'const fngAt = T => { let v = null; for (const x of FNG) { if (x.t > T) break; v = x.v; } return v; };', 'const fngAt = T => fund.BTC.find(x => x.t > T)?.f ?? null;'],
  'coinleri dönem sonundaki sonuca göre seçmek': ['sinyal', ['PqD0'], 'backtest.mjs', "  for (let T0 = Math.ceil((from - GRID) / step) * step + GRID; T0 + late <= to; T0 += step) {\n", "  const ret = c => data[c + '5m'].at(-1).c / data[c + '5m'].at(-800).c; COINS.sort((a, b) => ret(a) - ret(b)); COINS.length = 4;\n  for (let T0 = Math.ceil((from - GRID) / step) * step + GRID; T0 + late <= to; T0 += step) {\n", 'gelecek'],
  'trend testinde kapanmamış 4 saatlik mum': ['trend', ['D'], 'trend-backtest.mjs', 'const sg = sigs[c] || signal(V, k, end);', 'const sg = sigs[c] || signal(V, k, Math.min(end + 1, k.length));'],
  'hisse seçiminde yarının mumu': ['hisse', ['u5rs'], 'stock-backtest.mjs', 'const a = analyze(data[s], idx, i + 1); if (!a) continue;', 'const a = analyze(data[s], idx, Math.min(i + 2, data[s].length)); if (!a) continue;'],
  'sepette yarının günü': ['sepet', [], 'basket-test.mjs', 'KS[c].slice(Math.max(0, i - 99), i + 1)', 'KS[c].slice(Math.max(0, i - 98), i + 2)'],
  'sepette bir gün kaymış alıcı verisi': ['sepet', [], 'basket-test.mjs', 'V[c] = [...M.values()];', 'V[c] = [...M.values()].map((x, i, a) => { const y = a[i + 1] || x, v = (x.b + x.s) / (y.b + y.s); return { t: x.t, b: y.b * v, s: y.s * v }; });', 'gelecek'],
};

const cases = {
  'sinyal testi: hiçbir ayar geleceği okumuyor': () => {
    if (PICK.length < 20) throw new Error(`sadece ${PICK.length} kural seçildi: ayar listesi okunamadı`);
    const r = clean('sinyal', PICK, 1e6), n = trades(r.out, 'PqD0'), s = trades(r.out, 'Pqs20gs'); if (!(n >= 5 && s >= 5)) throw new Error(`az işlem: PqD0 ${n}, Pqs20gs ${s}`);
  },
  'trend testi: hiçbir ayar geleceği okumuyor': () => clean('trend', TREND),
  'hisse testi: hiçbir ayar geleceği okumuyor': () => clean('hisse', STOCK),
  'sepet testi: gün bitmeden okunmuyor': () => { const r = clean('sepet'); if (!/işlem [1-9]/.test(r.out)) throw new Error('sepet hiç işlem yapmadı:\n' + r.out.slice(0, 800)); if (!/atlanan gün: 0\b/.test(r.out)) throw new Error('sepet her gün ayarlanmadı:\n' + r.out.slice(-600)); },
  'sinyal testi: gelecek değişince geçmiş aynı': () => steady('sinyal', PICK, 30 * PICK.length),
  'trend testi: gelecek değişince geçmiş aynı': () => steady('trend', TREND, 30 * TREND.length),
  'sepet testi: gelecek değişince geçmiş aynı': () => steady('sepet'),
  ...Object.fromEntries(Object.entries(MISTAKES).map(([n, x]) => ['yakalanıyor: ' + n, caught(...x)])),
};
await run('geçmiş testleri geleceği görmüyor', cases);
