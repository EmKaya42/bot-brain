// All tests, before every publication: the build on Vercel runs them (vercel.json, buildCommand). When one fails the build stops and the site stays
// at its last good version. By hand: npm test · npm test -- <part of a name> · V=1 also prints what the passing tests have to say.
// Nothing here reaches the network or a real account: every test brings its own made-up exchange, storage, browser and clock, gets none of the
// secrets of the surroundings, and fails when it tries to connect to anything or to start a foreign program (agsiz.mjs).
import { spawn, spawnSync } from 'node:child_process';
import { availableParallelism, tmpdir } from 'node:os';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, openSync, closeSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = join(import.meta.dirname, '../..'), DIR = mkdtempSync(join(tmpdir(), 'bot-test-')), KAYIT = join(DIR, 'kayit'); mkdirSync(KAYIT);
const LIMIT = 10 * 60e3, SLOTS = Math.max(1, Math.min(4, availableParallelism())), only = process.argv[2] || '';
const python = ['python3', 'python3.14', 'python3.13', 'python3.12', 'python3.11'].find(p => spawnSync(p, ['-c', 'import sys; sys.exit(sys.version_info < (3, 10))']).status === 0);
const js = (file, args = '', env = {}, more = {}) => ({ file, cmd: process.execPath, args: [`scripts/test/${file}.mjs`, ...args.split(' ').filter(Boolean)], env, ...more });
const py = (args, more = {}) => ({ cmd: python, args: ['-B', '-m', ...args.split(' ')], env: {}, ...more });

// BAS: some runs start on another day, so that the bot also lives through the turn of a year and of a month.
// The first five leave samples behind, in KAYIT: what the panels would get to see. The page test opens every page with them, saglik checks them.
const samples = ['motor 3 1', 'hisse 130 1', 'opsiyon', 'turev', 'pump örnekleri'], P = 3;
const JOBS = {
  'hisse 130 1': js('hisse', '130 1', { KAYIT }), 'motor 3 1': js('motor', '3 1', { KAYIT }), opsiyon: js('opsiyon', '', { KAYIT }), turev: js('turev', '', { KAYIT }), 'pump örnekleri': py('pumpbot.tests.ornek', { out: join(KAYIT, 'pump.jsonl') }),
  ...Object.fromEntries(Array.from({ length: P }, (_, i) => [`sayfa ${i + 1}/${P}`, js('sayfa', '', { KAYIT, PART: `${i + 1}/${P}` }, { needs: samples })])),
  saglik: js('saglik', '', { KAYIT }, { needs: samples }),
  ...Object.fromEntries(Array.from({ length: P }, (_, i) => [`saat ${i + 1}/${P}`, js('saat', '', { PART: `${i + 1}/${P}` })])),
  ...Object.fromEntries(Array.from({ length: 4 }, (_, i) => [`eslik ${i + 1}/4`, js('eslik', '', { PART: `${i + 1}/4` })])),
  'donusum 1/2': js('donusum', '', { PART: '1/2' }), 'donusum 2/2': js('donusum', '', { PART: '2/2' }),
  'hisse 130 4': js('hisse', '130 4'), 'hisse 130 5 (yılbaşı)': js('hisse', '130 5', { BAS: '2026-10-05' }), 'motor 3 6 (sınırda)': js('motor', '3 6', { SINIR: '1' }), 'motor 3 3 (sınırda)': js('motor', '3 3', { SINIR: '1' }), 'motor 3 2 (kayıtla, yılbaşı)': js('motor', '3 2', { DEPO: '1', BAS: '2026-12-30' }), 'motor 3 2 (ay sonu)': js('motor', '3 2', { BAS: '2027-02-26' }),
  'defter 9': js('defter', '45 9'), 'defter 28 (yılbaşı)': js('defter', '45 28', { BAS: '2026-12-10' }), 'defter 35': js('defter', '45 35'),
  denetim: js('denetim'), depo: js('depo'), sahne: js('sahne'), birim: js('birim'), veri: js('veri'), haber: js('haber'), pump: py('pumpbot.tests'), 'pump kaydı': js('pumpbot'),
  // the same cases in another order: one that is red only here lives on what the case before it left behind
  ...Object.fromEntries(['sahne', 'birim', 'veri', 'haber', 'turev'].map(f => [`${f} (karışık)`, js(f, '', { ORDER: '7' })])),
};
// What the machine's own clock says (agsiz.mjs): a fixed day for every job, none of them in December 2026, where most made-up markets begin. The result of a run must not
// depend on the day of the publication, and code that asks the machine for the date must be seen today, not on the day it starts to matter. SAAT=<day> npm test: one day for all.
const DAYS = ['2027-12-31T23:50', '2028-02-29T12:00', '2027-06-30T06:00', '2027-01-31T20:00', '2029-03-01T00:03'];
Object.values(JOBS).forEach((j, k) => { j.env.SAAT = process.env.SAAT || DAYS[k % DAYS.length]; });
// a new test file must not be forgotten here
const HELPERS = ['agsiz', 'casus', 'depolama', 'dom', 'hepsi', 'kurallar', 'okunus', 'piyasa'], missing = readdirSync(import.meta.dirname).filter(f => f.endsWith('.mjs')).map(f => f.slice(0, -4)).filter(f => !HELPERS.includes(f) && !Object.values(JOBS).some(j => j.file === f));
if (missing.length) { console.error('hepsi.mjs listesinde olmayan test: ' + missing.join(', ')); process.exit(1); }

const wanted = Object.keys(JOBS).filter(n => n.includes(only)), todo = Object.keys(JOBS).filter(n => wanted.includes(n) || (samples.includes(n) && wanted.some(w => JOBS[w].needs)));
if (!python) { console.log('  atlandı  pump.fun botunun testleri: Python 3.10 ya da yenisi yok'); for (const n of ['pump', 'pump örnekleri']) if (todo.includes(n)) todo.splice(todo.indexOf(n), 1); }
// what machine this is: a test that is red only on the build machine is imitated here with these facts
const has = x => (x ? 'var' : 'yok'); console.log(`makine: Node ${process.version}, ${availableParallelism()} işlemci, ${python || 'Python yok'}, .vercel klasörü ${has(existsSync(join(ROOT, '.vercel')))}, vercel programı ${has((process.env.PATH || '').split(delimiter).some(d => existsSync(join(d, 'vercel'))))}`);
const t0 = performance.now(), sec = t => ((performance.now() - t) / 1000).toFixed(1) + ' sn', done = new Set(), running = {}, bad = []; let n = 0, i = 0;

function start(name) {
  const j = JOBS[name], own = join(DIR, String(++i)), log = join(own, 'cikti.txt'), t = performance.now(); mkdirSync(own);
  const l = openSync(log, 'w'), o = j.out ? openSync(j.out, 'w') : l;
  const env = { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: own, TZ: process.env.TZ || 'UTC', NODE_OPTIONS: '--import=' + pathToFileURL(join(import.meta.dirname, 'agsiz.mjs')).href, ...j.env };
  const p = spawn(j.cmd, j.args, { cwd: ROOT, env, stdio: ['ignore', o, l] }), timer = setTimeout(() => p.kill('SIGKILL'), LIMIT);
  return new Promise(ok => {
    const end = code => {
      clearTimeout(timer); for (const f of new Set([l, o])) closeSync(f); done.add(name); n++;
      const text = readFileSync(log, 'utf8').trim(); if (code !== 0) bad.push(name);
      console.log(`  ${code === 0 ? 'tamam' : 'HATA '}  ${name} · ${sec(t)}${code === 0 ? '' : code == null ? ' · süre doldu' : ''}`);
      if (code !== 0 || process.env.V) console.log(text.split('\n').filter(x => !x.startsWith('[news] ')).slice(-60).map(x => '         ' + x.slice(0, 400)).join('\n')); ok();
    };
    p.on('error', e => { console.log(String(e)); end(-1); }); p.on('exit', end);
  });
}
await Promise.all(Array.from({ length: SLOTS }, async () => {
  while (todo.length) {
    const k = todo.findIndex(x => !(JOBS[x].needs || []).some(d => todo.includes(d) || (Object.hasOwn(running, d) && !done.has(d))));
    if (k < 0) { await Promise.race(Object.entries(running).filter(([x]) => !done.has(x)).map(([, p]) => p)); continue; }
    const [name] = todo.splice(k, 1); await (running[name] = start(name));
  }
}));
console.log(`testler: ${n} iş, ${bad.length} hata · ${sec(t0)}, aynı anda ${SLOTS}`);
if (!n) { console.error('Bu adla test yok: ' + only); process.exit(1); }   // a wrong name must not look like "0 errors"
if (bad.length) { console.error('GEÇMEYEN TEST: ' + bad.join(', ') + ` · ayrıntı ${DIR}`); process.exit(1); }
rmSync(DIR, { recursive: true, force: true });
