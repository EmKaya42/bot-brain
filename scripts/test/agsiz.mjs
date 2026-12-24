// Loaded before every test (NODE_OPTIONS in hepsi.mjs). No test may reach the real network: an attempt is refused and makes the test fail,
// even when the tested code takes the refusal for an ordinary network error.
import net from 'node:net';
import dns from 'node:dns';
const tried = new Set(), no = what => { tried.add(what); throw new Error('testte gerçek ağa istek: ' + what); };
net.Socket.prototype.connect = function (...a) { const o = [a[0]].flat(2)[0]; no(typeof o === 'object' ? o.host || o.path || o.port : String(o)); };
dns.lookup = host => no(host); dns.promises.lookup = async host => no(host);
process.on('exit', () => { if (tried.size) { console.error('gerçek ağa istek: ' + [...tried].join(', ')); process.exitCode = 1; } });
