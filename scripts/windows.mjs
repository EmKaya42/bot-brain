// Research 23: run backtest variants over several shifted windows and compare each with the first (base) variant.
// Run from the folder that holds the data sets and fng.json (scratchpad bt/). Usage: node windows.mjs <set> <days> <offsets comma list> <variant ...>   variant "7:r7t15" = MAXOPEN 7
// Example: node /home/user/bot-brain/scripts/windows.mjs w/w1 24 0.125,2.125,4.125 r7t15 r7n30 3:r7t15
import { spawn } from 'child_process';
import fs from 'fs';
const [set, days, offs, ...vars] = process.argv.slice(2);
const offsets = offs.split(',').map(Number), PAR = +process.env.PAR || 3;
const jobs = [];
for (const off of offsets) {
  const groups = {};
  for (const v of vars) { const [mo, name] = v.includes(':') ? v.split(':') : ['', v]; (groups[mo] ||= []).push(name); }
  for (const [mo, names] of Object.entries(groups)) jobs.push({ off, mo, names });
}
const res = {};   // res[off][label] = { pnl, dd, n }
function runJob(j) {
  return new Promise(ok => {
    const env = { ...process.env, FNG: process.env.FNG || 'fng.json', DAYS: days, OFFSET: String(j.off), NOHALF: '1' };
    if (j.mo) env.MAXOPEN = j.mo;
    const p = spawn('node', [new URL('./backtest.mjs', import.meta.url).pathname, set, ...j.names], { env });
    let out = ''; p.stdout.on('data', d => out += d); p.stderr.on('data', d => out += d);
    p.on('close', () => {
      for (const line of out.split('\n')) {
        const m = line.trim().split(/\s+/);
        if (j.names.includes(m[0])) {
          const label = (j.mo ? j.mo + ':' : '') + m[0];
          ((res[j.off] ||= {}))[label] = { n: +m[1], pnl: +m[3], dd: +m[4] };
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
console.log(`set ${set} · ${days} gün · pencereler (OFFSET) ${offsets.join(' ')} · taban ${base}`);
console.log('varyant'.padEnd(14), offsets.map(o => String(o).padStart(7)).join(''), ' | geçti  ort.fark  en kötü  ort.maxDD');
for (const v of vars) {
  const row = offsets.map(o => res[o]?.[v]?.pnl), d = offsets.map(o => (res[o]?.[v]?.pnl ?? NaN) - (res[o]?.[base]?.pnl ?? NaN));
  const ok = d.filter(x => !isNaN(x)), wins = ok.filter(x => x > 0).length, avg = ok.reduce((a, x) => a + x, 0) / (ok.length || 1);
  const dd = offsets.map(o => res[o]?.[v]?.dd).filter(x => x != null), add = dd.reduce((a, x) => a + x, 0) / (dd.length || 1);
  console.log(v.padEnd(14), row.map(x => String(x ?? '-').padStart(7)).join(''), ' |', v === base ? '   -       -        -   ' : `${wins}/${ok.length}`.padStart(5) + avg.toFixed(1).padStart(9) + Math.min(...ok).toFixed(1).padStart(9), add.toFixed(1).padStart(9));
}
