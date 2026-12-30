// Local preview: serves public/, /api/state, /api/stocks, /api/turev and /api/pumpbot (file store, live market data).
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { GET } from '../api/state.js';
import { GET as STOCKS } from '../api/stocks.js';
import { GET as TUREV } from '../api/turev.js';
import { GET as PUMPBOT } from '../api/pumpbot.js';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/api/state') {
    const r = await GET(new Request(url));
    res.writeHead(r.status, { 'Content-Type': 'application/json' }); return res.end(await r.text());
  }
  if (url.pathname === '/api/turev') {
    const r = await TUREV(new Request(url));
    res.writeHead(r.status, { 'Content-Type': 'application/json' }); return res.end(await r.text());
  }
  if (url.pathname === '/api/pumpbot') {
    const r = await PUMPBOT(new Request(url));
    res.writeHead(r.status, { 'Content-Type': 'application/json' }); return res.end(await r.text());
  }
  if (url.pathname === '/api/stocks') {
    const r = await STOCKS(new Request(url));
    res.writeHead(r.status, { 'Content-Type': 'application/json' }); return res.end(await r.text());
  }
  try {
    const p = join('public', url.pathname === '/' ? 'index.html' : url.pathname);
    res.writeHead(200, { 'Content-Type': TYPES[extname(p)] || 'application/octet-stream' }); res.end(await readFile(p));
  } catch { res.writeHead(404); res.end(); }
}).listen(process.env.PORT || 8790, () => console.log('preview on http://localhost:' + (process.env.PORT || 8790)));
