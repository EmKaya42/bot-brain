// Options book state: one JSON document, separate from the crypto bot and the stock panel.
// Same backends as lib/store.js: Upstash Redis if connected, else Vercel Blob (private), else a local file (LOCAL_STORE=1).
// Blob free plan: 2,000 writes and 10,000 reads a month. The book is written only when a position opens or closes
// (plus at most every 6 hours for the equity curve) and read at most once an hour per server instance.
import { readFile, writeFile } from 'node:fs/promises';
const KEY = 'botbrain:opt:v1', PATH = 'botbrain/opt-v1.json';
const LOCAL = process.env.LOCAL_STORE === '1';
const FILE = process.env.LOCAL_OPT_FILE || '/tmp/botbrain-opt.json';
const REDIS_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const REDIS_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const HAS_BLOB = !!(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
const BACKEND = LOCAL ? 'local' : REDIS_URL && REDIS_TOKEN ? 'redis' : HAS_BLOB ? 'blob' : 'none';
let mem = null, memAt = 0;

async function redis() {
  const { Redis } = await import('@upstash/redis');
  return new Redis({ url: REDIS_URL, token: REDIS_TOKEN });
}
async function read() {
  if (BACKEND === 'local') { try { return JSON.parse(await readFile(FILE, 'utf8')); } catch { return null; } }
  if (BACKEND === 'redis') return (await (await redis()).get(KEY)) || null;
  if (BACKEND === 'blob') {
    const { get } = await import('@vercel/blob');
    const res = await get(PATH, { access: 'private', useCache: false }).catch(e => { if (e?.name === 'BlobNotFoundError') return null; throw e; });
    return res && res.statusCode === 200 ? JSON.parse(await new Response(res.stream).text()) : null;
  }
  throw new Error('storage not connected');
}
// ttl: how old the in-memory copy may be before it is read again.
export async function loadOpt({ ttl = 60 * 60_000 } = {}) {
  if (mem && Date.now() - memAt < ttl) return structuredClone(mem);
  const s = await read();
  if (s) { mem = s; memAt = Date.now(); }
  return s ? structuredClone(s) : null;
}
// Writes only if nobody saved a newer copy meanwhile (rev check), so a server instance holding an old copy
// cannot overwrite a trade another instance recorded. Returns false when it refused.
export async function saveOpt(s) {
  if (BACKEND !== 'local') {
    const cur = await read().catch(() => null);
    if (cur && (cur.rev || 0) > (s.rev || 0)) { mem = cur; memAt = Date.now(); return false; }
  }
  s.rev = (s.rev || 0) + 1;
  mem = structuredClone(s); memAt = Date.now();
  if (BACKEND === 'local') await writeFile(FILE, JSON.stringify(s));
  else if (BACKEND === 'redis') await (await redis()).set(KEY, s);
  else if (BACKEND === 'blob') {
    const { put } = await import('@vercel/blob');
    await put(PATH, JSON.stringify(s), { access: 'private', allowOverwrite: true, addRandomSuffix: false, contentType: 'application/json', cacheControlMaxAge: 60 });
  } else throw new Error('storage not connected');
  return true;
}
