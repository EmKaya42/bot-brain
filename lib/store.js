// State storage. Order of preference: Upstash Redis (if connected) → Vercel Blob (private) → local file (LOCAL_STORE=1, testing only).
//
// Why this matters: the scheduled check (api/cron) and the dashboard (api/state) run in different server
// instances, each with its own memory. They must share one copy of the state, or one can miss a position
// the other opened.
// - Redis: every check reads the state from Redis and writes it back, under an atomic lock. Any instance may check.
// - Blob (free plan: 2,000 writes and 10,000 reads a month, then locked for 30 days): only the scheduled check
//   writes (SHARED = false), so its memory is always the newest copy; the dashboard only reads, at most every
//   READ_TTL_MS per instance.
import { readFile, writeFile } from 'node:fs/promises';
const KEY = 'botbrain:state:v1', CACHE_KEY = 'botbrain:cache:v1', LOCK = 'botbrain:lock', BLOB_PATH = 'botbrain/state-v1.json';
const LOCAL = process.env.LOCAL_STORE === '1';
const FILE = process.env.LOCAL_STORE_FILE || '/tmp/botbrain-state.json';
const REDIS_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const REDIS_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const HAS_BLOB = !!(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
export const BACKEND = LOCAL ? 'local' : REDIS_URL && REDIS_TOKEN ? 'redis' : HAS_BLOB ? 'blob' : 'none';
// true = any instance may run a check (state is read fresh every time); false = only the scheduled check writes
export const SHARED = BACKEND === 'redis' || BACKEND === 'local';
const READ_TTL_MS = 3 * 60_000;

let redis = null, mem = null, memAt = 0;
async function r() {
  if (redis) return redis;
  const { Redis } = await import('@upstash/redis');
  return (redis = new Redis({ url: REDIS_URL, token: REDIS_TOKEN }));
}
function none() { throw new Error('storage not connected: connect a Blob store or Upstash Redis to this Vercel project'); }

async function blobRead() {
  const { get } = await import('@vercel/blob');
  const res = await get(BLOB_PATH, { access: 'private', useCache: false }).catch(e => { if (e?.name === 'BlobNotFoundError') return null; throw e; });
  return res && res.statusCode === 200 ? JSON.parse(await new Response(res.stream).text()) : null;
}

// writer = true: the caller is about to run a check and write the state back.
// withCache = false: skip the chart cache (the dashboard does not need it).
export async function loadState({ writer = false, withCache = true } = {}) {
  if (BACKEND === 'redis') {
    const db = await r();
    let s = await db.get(KEY);
    if (!s && HAS_BLOB) s = await blobRead().catch(() => null);  // first run on Redis: carry the Blob state over
    if (s && withCache && !s.cache) s.cache = (await db.get(CACHE_KEY)) || {};
    return s;
  }
  // Blob / local: the writer trusts its memory; readers refresh it every READ_TTL_MS
  if (mem && (BACKEND === 'local' ? false : writer || Date.now() - memAt < READ_TTL_MS)) return structuredClone(mem);
  let s = null;
  if (BACKEND === 'local') { try { s = JSON.parse(await readFile(FILE, 'utf8')); } catch {} }
  else if (BACKEND === 'blob') s = await blobRead();
  else none();
  if (s) { mem = s; memAt = Date.now(); }
  return s ? structuredClone(s) : null;
}
export async function saveState(s, { persist = true } = {}) {
  if (BACKEND === 'redis') {
    const db = await r(), { cache, ...rest } = s;
    await db.set(KEY, rest);
    if (cache && persist) await db.set(CACHE_KEY, cache);   // the chart cache is written only when it changed a lot
    return true;
  }
  mem = structuredClone(s); memAt = Date.now();
  if (!persist) return false;
  if (BACKEND === 'local') await writeFile(FILE, JSON.stringify(s));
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
    if (!(await db.set(LOCK, id, { nx: true, px: 290_000 }))) return null;
    try { return await fn(); } finally { if ((await db.get(LOCK)) === id) await db.del(LOCK); }
  }
  if (running) return null;
  running = true;
  try { return await fn(); } finally { running = false; }
}
