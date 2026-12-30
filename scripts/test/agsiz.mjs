// Loaded before every test (NODE_OPTIONS in hepsi.mjs). No test may reach the real network: an attempt is refused and makes the test fail,
// even when the tested code takes the refusal for an ordinary network error. After thirty attempts it ends at once: code that waits and tries again
// would otherwise go on until the time limit (26 Dec: the past-data test of the basket asked the exchange for minute candles on every day of its data).
import cp from 'node:child_process';
import dns from 'node:dns';
import { writeSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import net from 'node:net';
import { basename } from 'node:path';
let n = 0; const tried = new Set(), no = what => { tried.add(what); if (++n >= 30) process.exit(1); throw new Error('testte yasak: ' + what); };
net.Socket.prototype.connect = function (...a) { const o = [a[0]].flat(2)[0]; no('gerçek ağ, ' + (typeof o === 'object' ? o.host || o.path || o.port : String(o))); };
dns.lookup = host => no('gerçek ağ, ' + host); dns.promises.lookup = async host => no('gerçek ağ, ' + host);
// Nor may a test start a program of the machine: only Node and Python, for our own code. The storage library would ask `vercel` for a real login (depolama.mjs).
const ours = file => { const n = basename(String(file)); if (file !== process.execPath && !/^(node|python3(\.\d+)?)$/.test(n)) no('program, ' + n); };
const start = cp.ChildProcess.prototype.spawn; cp.ChildProcess.prototype.spawn = function (o) { ours(o.file); return start.call(this, o); };
for (const f of ['spawnSync', 'execFileSync', 'execSync']) { const real = cp[f]; cp[f] = (file, ...a) => { ours(file); return real(file, ...a); }; } syncBuiltinESMExports();
process.on('exit', () => { if (tried.size) { writeSync(2, 'testte yasak: ' + [...tried].join(', ') + '\n'); process.exitCode = 1; } });
