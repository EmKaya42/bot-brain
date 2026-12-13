// Stock panel state: one JSON document, separate from the crypto bot's state.
// Same backends as lib/store.js: Upstash Redis if connected, else Vercel Blob (private), else a local file (LOCAL_STORE=1).
import { readFile, writeFile } from 'node:fs/promises';
const KEY = 'botbrain:stocks:v1', PATH = 'botbrain/stocks-v1.json';
const LOCAL = process.env.LOCAL_STORE === '1';
const FILE = process.env.LOCAL_STOCKS_FILE || '/tmp/botbrain-stocks.json';
const REDIS_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const REDIS_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const HAS_BLOB = !!(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
const BACKEND = LOCAL ? 'local' : REDIS_URL && REDIS_TOKEN ? 'redis' : HAS_BLOB ? 'blob' : 'none';
const READ_TTL_MS = 3 * 60_000;
let mem = null, memAt = 0;

async function redis() {
  const { Redis } = await import('@upstash/redis');
  return new Redis({ url: REDIS_URL, token: REDIS_TOKEN });
}
export async function loadStocks({ fresh = false } = {}) {
  if (mem && !fresh && Date.now() - memAt < READ_TTL_MS) return structuredClone(mem);
  let s = null;
  if (BACKEND === 'local') { try { s = JSON.parse(await readFile(FILE, 'utf8')); } catch {} }
  else if (BACKEND === 'redis') s = await (await redis()).get(KEY);
  else if (BACKEND === 'blob') {
    const { get } = await import('@vercel/blob');
    const res = await get(PATH, { access: 'private', useCache: false }).catch(e => { if (e?.name === 'BlobNotFoundError') return null; throw e; });
    s = res && res.statusCode === 200 ? JSON.parse(await new Response(res.stream).text()) : null;
  } else throw new Error('storage not connected');
  if (s) { mem = s; memAt = Date.now(); }
  return s ? structuredClone(s) : null;
}
export async function saveStocks(s) {
  mem = structuredClone(s); memAt = Date.now();
  if (BACKEND === 'local') await writeFile(FILE, JSON.stringify(s));
  else if (BACKEND === 'redis') await (await redis()).set(KEY, s);
  else if (BACKEND === 'blob') {
    const { put } = await import('@vercel/blob');
    await put(PATH, JSON.stringify(s), { access: 'private', allowOverwrite: true, addRandomSuffix: false, contentType: 'application/json', cacheControlMaxAge: 60 });
  } else throw new Error('storage not connected');
}
