// The long trial on made-up markets that nobody has seen yet: after every change of the engine, the basket or the lab, before it is published.
// npm test always runs the same few seeds, and a seed that was fixed once can never show anything new: on 26 Dec 2026 sixty new ones found two small
// mistakes of the bot and two of its tests.
//   node scripts/uzun.mjs <first seed> <how many> [days = 3]        every seed three times: plain · SINIR (limits so low that they bind) · DEPO (servers that forget, storage that fails)
//   TEST=defter node scripts/uzun.mjs <first seed> <how many> [45]  the option books · TEST=hisse … [130]  the stock panel (always from a Monday)
// PAR=<processes, at most 4>. Half of the runs start on the last day of a month, so that every turn of a month and a year comes by; the rest on any day of three years.
// Exit code 1 when a rule was broken; runs in which too little happened to judge anything are only counted. Take seeds you never used (NOTLAR.md, 26 Dec: up to 1100).
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const TEST = process.env.TEST || 'motor', least = { motor: 3, defter: 45, hisse: 130 }[TEST];
const [first, count, days = least] = process.argv.slice(2).map(Number), PAR = Math.max(1, Math.min(4, +process.env.PAR || 4)), ROOT = join(import.meta.dirname, '..');
if (!least || !(first > 0 && count > 0 && days > 0)) { console.error('kullanım: [TEST=motor|defter|hisse] node scripts/uzun.mjs <ilk tohum> <kaç tohum> [gün]'); process.exit(2); }
const WAYS = TEST === 'motor' ? { düz: {}, sınırda: { SINIR: '1' }, depo: { DEPO: '1' } } : { düz: {} }, names = Object.keys(WAYS);
const start = n => new Date(TEST === 'hisse' ? Date.UTC(2027, 0, 4 + n * 37 % 150 * 7) : n % 2 ? Date.UTC(2027, (n >> 1) * 7 % 36, 0) : Date.UTC(2026, 11, 20 + n * 797 % 1000)).toISOString().slice(0, 10);
const todo = Array.from({ length: count * names.length }, (_, i) => { const seed = first + Math.floor(i / names.length), way = names[i % names.length]; return { seed, way, bas: start(seed * names.length + i % names.length) }; });
const DIR = mkdtempSync(join(tmpdir(), 'bot-uzun-')), t0 = performance.now(), n = { temiz: 0, 'az olay': 0, uyuşmazlık: 0 };

function run({ seed, way, bas }) {
  const own = join(DIR, `${seed}-${way}`); mkdirSync(own);
  const env = { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: own, TZ: 'UTC', NODE_OPTIONS: '--import=' + pathToFileURL(join(ROOT, 'scripts/test/agsiz.mjs')).href, BAS: bas, ...WAYS[way] };
  const p = spawn(process.execPath, [`scripts/test/${TEST}.mjs`, String(days), String(seed)], { cwd: ROOT, env }); let text = '';
  for (const s of [p.stdout, p.stderr]) s.setEncoding('utf8').on('data', x => { text += x; });
  return new Promise(ok => p.on('close', code => {
    const wrong = text.split('\n').flatMap((l, i, all) => (/^\s*HATA /.test(l) ? [l, all[i + 1] || ''] : [])), what = text.match(/AssertionError[^:]*: (.*)|^\w*Error: (.*)/m), few = code !== 0 && !wrong.length && /denenmedi|denemedi|limit emirleri: |hiç yaşan/.test(what?.[0] || '');
    const kind = code === 0 ? 'temiz' : few ? 'az olay' : 'uyuşmazlık'; n[kind]++;
    if (kind !== 'temiz') console.log(`${kind} · ${TEST} ${days} ${seed} · ${way} · BAS=${bas}\n${(wrong.length ? wrong : ['  ' + (what?.[1] || what?.[2] || text.trim().split('\n').at(-1))]).map(x => x.slice(0, 330)).join('\n')}`);
    if (kind === 'uyuşmazlık') writeFileSync(join(DIR, `${seed}-${way}.txt`), text); rmSync(own, { recursive: true, force: true }); ok();
  }));
}
await Promise.all(Array.from({ length: PAR }, async () => { while (todo.length) await run(todo.shift()); }));
console.log(`uzun deneme: ${Object.entries(n).map(([k, x]) => `${x} ${k}`).join(' · ')} · ${((performance.now() - t0) / 60e3).toFixed(1)} dk${n.uyuşmazlık ? ' · çıktılar ' + DIR : ''}`);
if (!n.uyuşmazlık) rmSync(DIR, { recursive: true, force: true });
process.exit(n.uyuşmazlık ? 1 : 0);
