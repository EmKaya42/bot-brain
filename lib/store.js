// State storage. Order of preference: Upstash Redis (if connected) → Vercel Blob (private) → local file (LOCAL_STORE=1, testing only).
// Blob writes are limited on the free plan, so callers persist only on trades or every PERSIST_MS (see engine).
import { readFile, writeFile } from 'node:fs/promises';
const KEY = 'botbrain:state:v1', LOCK = 'botbrain:lock', BLOB_PATH = 'botbrain/state-v1.json';
const LOCAL = process.env.LOCAL_STORE === '1';
const FILE = process.env.LOCAL_STORE_FILE || '/tmp/botbrain-state.json';
const REDIS_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const REDIS_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const HAS_BLOB = !!(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
export const BACKEND = LOCAL ? 'local' : REDIS_URL && REDIS_TOKEN ? 'redis' : HAS_BLOB ? 'blob' : 'none';

let redis = null, mem = null;
async function r() {
  if (redis) return redis;
  const { Redis } = await import('@upstash/redis');
  return (redis = new Redis({ url: REDIS_URL, token: REDIS_TOKEN }));
}
function none() { throw new Error('storage not connected: connect a Blob store or Upstash Redis to this Vercel project'); }

export async function loadState() {
  if (mem) return structuredClone(mem);                       // warm instance: newest state is in memory
  let s = null;
  if (BACKEND === 'local') { try { s = JSON.parse(await readFile(FILE, 'utf8')); } catch {} }
  else if (BACKEND === 'redis') s = await (await r()).get(KEY);
  else if (BACKEND === 'blob') {
    const { get } = await import('@vercel/blob');
    const res = await get(BLOB_PATH, { access: 'private', useCache: false }).catch(e => { if (e?.name === 'BlobNotFoundError') return null; throw e; });
    if (res && res.statusCode === 200) s = JSON.parse(await new Response(res.stream).text());
  } else none();
  if (s) mem = s;
  return s ? structuredClone(s) : null;
}
export async function saveState(s, { persist = true } = {}) {
  mem = structuredClone(s);
  if (!persist) return false;
  if (BACKEND === 'local') await writeFile(FILE, JSON.stringify(s));
  else if (BACKEND === 'redis') await (await r()).set(KEY, s);
  else if (BACKEND === 'blob') {
    const { put } = await import('@vercel/blob');
    await put(BLOB_PATH, JSON.stringify(s), { access: 'private', allowOverwrite: true, addRandomSuffix: false, contentType: 'application/json', cacheControlMaxAge: 60 });
  } else none();
  return true;
}
let running = false;
// One check at a time: atomic lock in Redis, per-instance guard otherwise.
export async function withLock(fn) {
  if (BACKEND === 'redis') {
    const db = await r(), id = Math.random().toString(36).slice(2);
    if (!(await db.set(LOCK, id, { nx: true, px: 90_000 }))) return null;
    try { return await fn(); } finally { if ((await db.get(LOCK)) === id) await db.del(LOCK); }
  }
  if (running) return null;
  running = true;
  try { return await fn(); } finally { running = false; }
}
