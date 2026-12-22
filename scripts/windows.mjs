// Research 23: run backtest variants over several shifted windows and compare each with the first (base) variant.
// Run from the folder that holds the data sets and fng.json (scratchpad bt/). Usage: node windows.mjs <set> <days> <offsets comma list> <variant ...>   variant "7:r7t15" = MAXOPEN 7
// Example: node /home/user/bot-brain/scripts/windows.mjs w/w1 24 0.125,2.125,4.125 r7t15 r7n30 3:r7t15
// Research 31: SEEDS=<n> runs every window with SEED=1..n (equal signals in a different order) and shows the mean per window;
// 'geçti' then counts window×seed pairs that beat the base, 'tohum' the seeds whose average over the windows beats it.
import { spawn } from 'child_process';
import fs from 'fs';
const [set, days, offs, ...vars] = process.argv.slice(2);
const offsets = offs.split(',').map(Number), PAR = +process.env.PAR || 3, NS = +process.env.SEEDS || 0;
const seeds = NS ? Array.from({ length: NS }, (_, i) => String(i + 1)) : [''];
const jobs = [];
for (const off of offsets) {
  const groups = {};
  for (const v of vars) { const [mo, name] = v.includes(':') ? v.split(':') : ['', v]; (groups[mo] ||= []).push(name); }
  for (const [mo, names] of Object.entries(groups)) for (const seed of seeds) jobs.push({ off, mo, names, seed });
}
const res = {};   // res[off][label][seed] = { pnl, dd, n }
function runJob(j) {
  return new Promise(ok => {
    const env = { ...process.env, FNG: process.env.FNG || 'fng.json', DAYS: days, OFFSET: String(j.off), NOHALF: '1' };
    if (j.mo) env.MAXOPEN = j.mo;
    if (j.seed) env.SEED = j.seed; else delete env.SEED;
    const p = spawn('node', [new URL('./backtest.mjs', import.meta.url).pathname, set, ...j.names], { env });
    let out = ''; p.stdout.on('data', d => out += d); p.stderr.on('data', d => out += d);
    p.on('close', () => {
      for (const line of out.split('\n')) {
        const m = line.trim().split(/\s+/);
        if (j.names.includes(m[0])) {
          const label = (j.mo ? j.mo + ':' : '') + m[0];
          (((res[j.off] ||= {})[label] ||= {}))[j.seed] = { n: +m[1], pnl: +m[3], dd: +m[4], wd: m[14] != null && !isNaN(+m[14]) ? +m[14] : null };
        }
      }
      if (!out.includes('variant')) console.error('FAIL', j, out.slice(0, 300));
      ok();
    });
  });
}
const q = [...jobs];
await Promise.all(Array.from({ length: PAR }, async () => { while (q.length) await runJob(q.shift()); }));
const tag = `${set.replace(/\//g, '_')}_${days}`;
fs.writeFileSync(`win_${tag}.json`, JSON.stringify(res, null, 1));
const base = vars[0];
const mean = a => a.reduce((x, y) => x + y, 0) / (a.length || 1);
const cell = (o, v, k) => seeds.map(sd => res[o]?.[v]?.[sd]?.[k]).filter(x => x != null && !isNaN(x));
console.log(`set ${set} · ${days} gün · pencereler (OFFSET) ${offsets.join(' ')} · taban ${base}${NS ? ` · ${NS} tohum (pencere başına ortalama)` : ''}`);
console.log('varyant'.padEnd(14), offsets.map(o => String(o).padStart(7)).join(''), ' | geçti  ort.fark  en kötü  ort.maxDD' + (NS ? '  tohum' : '') + '  kötü gün ort/en');
for (const v of vars) {
  const row = offsets.map(o => { const c = cell(o, v, 'pnl'); return c.length ? +mean(c).toFixed(2) : null; });
  const d = [], bySeed = {};
  for (const o of offsets) for (const sd of seeds) {
    const a = res[o]?.[v]?.[sd]?.pnl, b = res[o]?.[base]?.[sd]?.pnl;
    if (a == null || b == null || isNaN(a) || isNaN(b)) continue;
    d.push(a - b); (bySeed[sd] ||= []).push(a - b);
  }
  const wins = d.filter(x => x > 0).length, avg = mean(d);
  const worst = offsets.map((o, i) => row[i] == null || cell(o, base, 'pnl').length === 0 ? NaN : row[i] - mean(cell(o, base, 'pnl'))).filter(x => !isNaN(x));
  const add = mean(offsets.flatMap(o => cell(o, v, 'dd')));
  const sw = Object.values(bySeed).filter(a => mean(a) > 0).length;
  const wds = offsets.flatMap(o => cell(o, v, 'wd')).filter(x => x != null), wdTxt = wds.length ? `  ${mean(wds).toFixed(1)}/${Math.min(...wds).toFixed(1)}` : '';
  console.log(v.padEnd(14), row.map(x => String(x ?? '-').padStart(7)).join(''), ' |', v === base ? '   -       -        -   ' : `${wins}/${d.length}`.padStart(5) + avg.toFixed(1).padStart(9) + Math.min(...worst).toFixed(1).padStart(9), add.toFixed(1).padStart(9) + (NS && v !== base ? `${sw}/${Object.keys(bySeed).length}`.padStart(7) : NS ? '       ' : '') + wdTxt);
}
