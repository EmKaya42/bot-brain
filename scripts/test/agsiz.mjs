// Loaded before every test (NODE_OPTIONS in hepsi.mjs). No test may reach the real network: an attempt is refused and makes the test fail,
// even when the tested code takes the refusal for an ordinary network error. After thirty attempts it ends at once: code that waits and tries again
// would otherwise go on until the time limit (26 Dec: the past-data test of the basket asked the exchange for minute candles on every day of its data).
import cp from 'node:child_process';
import dns from 'node:dns';
import { writeSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import net from 'node:net';
import { basename } from 'node:path';
// SAAT: what the machine's own clock says, as a day ("2028-02-29") or as an offset in ms. Every job of hepsi.mjs has a fixed one: on 1 Jan 2027 a test that had been green for
// days was red, because the tested code asked the machine for the month and not the test clock. Nothing could have been published any more.
if (process.env.SAAT) {
  const Real = Date, off = Number.isFinite(+process.env.SAAT) ? +process.env.SAAT : Real.parse(process.env.SAAT) - Real.now(), now = Real.now.bind(Real); process.env.SAAT = String(off);   // the programs a test starts get the same clock
  globalThis.Date = class Date extends Real { constructor(...a) { if (a.length) super(...a); else super(now() + off); } static now() { return now() + off; } };
}
let n = 0; const tried = new Set(), no = what => { tried.add(what); if (++n >= 30) process.exit(1); throw new Error('testte yasak: ' + what); };
net.Socket.prototype.connect = function (...a) { const o = [a[0]].flat(2)[0]; no('gerçek ağ, ' + (typeof o === 'object' ? o.host || o.path || o.port : String(o))); };
dns.lookup = host => no('gerçek ağ, ' + host); dns.promises.lookup = async host => no('gerçek ağ, ' + host);
// Nor may a test start a program of the machine: only Node and Python, for our own code. The storage library would ask `vercel` for a real login (depolama.mjs).
const ours = file => { const n = basename(String(file)); if (file !== process.execPath && !/^(node|python3(\.\d+)?)$/.test(n)) no('program, ' + n); };
const start = cp.ChildProcess.prototype.spawn; cp.ChildProcess.prototype.spawn = function (o) { ours(o.file); return start.call(this, o); };
for (const f of ['spawnSync', 'execFileSync', 'execSync']) { const real = cp[f]; cp[f] = (file, ...a) => { ours(file); return real(file, ...a); }; } syncBuiltinESMExports();
process.on('exit', () => { if (tried.size) { writeSync(2, 'testte yasak: ' + [...tried].join(', ') + '\n'); process.exitCode = 1; } });
