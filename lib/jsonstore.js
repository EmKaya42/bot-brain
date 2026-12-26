// One JSON document in shared storage, kept safe. Used for the main state (store.js), the options books (optstore.js) and the stock panel
// (stocks/store.js). Tested against a made-up storage server in scripts/test/depo.mjs.
//
// A server instance lives for minutes and there can be several, so nothing may depend on the memory of one of them. The copies of a document:
//   · Vercel Blob (private): the lasting copy. The free plan allows 2,000 writes and 10,000 reads a month (then it is locked for 30 days),
//     so most checks do not write it.
//   · Vercel Runtime Cache (@vercel/functions): the result of every check. Shared by all instances of the region, but it may vanish at any time.
//   · the memory of this instance.
// Until 24 Dec 2026 there was no cache: a check that did not write the Blob was simply lost (about 60% of them), and an instance with an old
// memory could have written over a newer state.
//
// Rules:
//   1. Every lasting write gives the document a new id (wid). A copy from the cache or from memory counts only while it goes on from the lasting
//      copy: it carries its id, or it comes from a later lasting write than the one the storage has just returned (then that is an old version).
//      Of those the newest is used. (To put an old document back by hand, give it a new wid and persistedAt = now.)
//   2. A lasting write only replaces the copy its check started from (If-Match). If another check has saved in between, this one is dropped:
//      the next check finds the same stops and signals again. Nothing is written over a version that is not the one we know.
//   3. "Not found" never means "start again": a new document can only be created where there is none, and before that the backups are looked at.
//   4. A document with a broken number (see check) is never written, and never used when it is found.
//   5. Backups: `n` files written in turn, one every `every` ms.
// LOCAL_STORE=1 (tests, local preview): one local file that holds every save.
import { readFile, writeFile } from 'node:fs/promises';
import { gzipSync, gunzipSync } from 'node:zlib';

const env = process.env, DAY = 864e5;
export const BACKEND = env.LOCAL_STORE === '1' ? 'local' : env.BLOB_READ_WRITE_TOKEN || env.BLOB_STORE_ID ? 'blob' : 'none';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const say = msg => console.warn(`[store] ${msg}`);
const iso = t => new Date(t).toISOString().slice(0, 19);
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const notConnected = () => { throw new Error('storage not connected: connect a Blob store to this Vercel project'); };
// The answer of p, or null when it fails or takes longer than ms (the cache must never hold up or break a check).
function within(p, ms, what) {
  let timer;
  const late = new Promise(r => { timer = setTimeout(() => { say(`${what}: no answer in ${ms} ms`); r(null); }, ms); });
  return Promise.race([p.catch(e => { say(`${what}: ${e.message}`); return null; }), late]).finally(() => clearTimeout(timer));
}
let cacheDb;
async function cache() {
  if (cacheDb === undefined) { try { cacheDb = (await import('@vercel/functions')).getCache({ namespace: 'botbrain' }); } catch (e) { cacheDb = null; say(`no runtime cache: ${e.message}`); } }
  return cacheDb;
}

// name: short name for messages and backups · key: cache key · path: Blob file · file: local file · time(doc): when the document was made (ms)
// check(doc): list of broken numbers · freshMs: a reader takes a cached copy up to this age without looking at the Blob
// trustMs: the same for a writer (its lasting write looks at the Blob anyway) · backup: { every: ms, n: files }
export function jsonStore({ name, key, path, file, time, check = () => [], freshMs = 35 * 6e4, trustMs = 0, backup = { every: 7 * DAY, n: 2 } }) {
  let mem = null, memAt = 0;
  let from = '';                // where the last load found its copy: mem, cache, blob, backup (for the log and the answer's header)
  let base = null, seen = 0;    // of the last load by a writer: the lasting copy it found, { etag } or { none: true } (null = not looked), and the time of its copy
  const good = d => !!d && !check(d).length;
  const follows = (d, b) => !!d && (!b || d.wid === b.wid || (d.persistedAt || 0) > (b.persistedAt || 0));   // rule 1
  const newest = list => list.reduce((a, d) => (d && (!a || time(d) > time(a)) ? d : a), null);
  const keep = d => { mem = d; memAt = Date.now(); return structuredClone(d); };
  const spare = i => `botbrain/yedek/${name}-${i}.json`;

  async function fetchBlob(p) {               // { doc, etag } · { missing } · { broken, etag } · throws when the storage does not answer
    const { get } = await import('@vercel/blob');
    const r = await get(p, { access: 'private', useCache: false, abortSignal: AbortSignal.timeout(20_000) });
    if (!r || r.statusCode !== 200) return { missing: true };
    const etag = (r.blob?.etag || '').replace(/^W\//, ''), text = await new Response(r.stream).text();
    let doc; try { doc = JSON.parse(text); } catch { say(`${name}: unreadable document at ${p} (${text.length} characters)`); return { broken: true, etag }; }
    if (good(doc)) return { doc, etag };
    say(`${name}: broken document at ${p}: ${doc ? check(doc).slice(0, 5).join(', ') : 'empty'}`);
    return { broken: true, etag };
  }
  async function putBlob(p, d, opt) {
    const { put } = await import('@vercel/blob');
    const r = await put(p, JSON.stringify(d), { access: 'private', addRandomSuffix: false, contentType: 'application/json', cacheControlMaxAge: 60, abortSignal: AbortSignal.timeout(45_000), ...opt });
    return { etag: (r.etag || '').replace(/^W\//, '') };
  }
  async function cacheRead() {
    const c = await cache(), v = c && await within(c.get(key), 4000, `${name} cache read`);
    try { const d = v?.z ? JSON.parse(gunzipSync(Buffer.from(v.z, 'base64')).toString('utf8')) : null; return good(d) ? d : null; }
    catch (e) { say(`${name}: cached copy unreadable: ${e.message}`); return null; }
  }
  async function cacheWrite(d) {
    const c = await cache(); if (!c) return;
    const z = gzipSync(JSON.stringify(d)).toString('base64');
    if (z.length < 1_900_000) await within(c.set(key, { t: time(d), z }, { ttl: 3 * 86400, name: `botbrain ${name}` }), 4000, `${name} cache write`);
    else say(`${name}: too large for the cache (${z.length})`);
  }
  async function restore() {
    const found = await Promise.all(Array.from({ length: backup.n }, (_, i) => fetchBlob(spare(i)).then(b => b.doc).catch(() => null))), d = newest(found);
    if (d) say(`${name}: NO DOCUMENT FOUND, going on from the backup of ${iso(time(d))}`);
    return d;
  }

  // writer: true = the caller is going to run a check and save the result.
  // A reader uses its own memory for up to 45 seconds, then looks at the cache (free), and at the Blob only when the cache has nothing and its
  // own copy is older than maxAge: a page that stays open must not use up the 10,000 reads a month.
  async function load({ writer = false, maxAge = 3 * 6e4 } = {}) {
    if (BACKEND === 'local') { try { return JSON.parse(await readFile(file, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } }
    if (BACKEND === 'none') notConnected();
    if (!writer) {
      const age = mem ? Date.now() - memAt : Infinity;
      from = 'mem';
      if (age < Math.min(45_000, maxAge)) return structuredClone(mem);
      const c = await cacheRead();
      if (c && Date.now() - time(c) < freshMs && !(mem && time(mem) > time(c))) { from = 'cache'; return keep(c); }
      if (age < maxAge) return structuredClone(mem);
      let b = null; try { b = await fetchBlob(path); } catch (e) { if (!c && !mem) throw e; say(`${name}: ${e.message}`); }
      const d = newest([b?.doc, ...[c, mem].filter(x => follows(x, b?.doc))]);
      from = !d ? '' : d === b?.doc ? 'blob' : d === c ? 'cache' : 'mem';
      return d ? keep(d) : null;
    }
    const cached = cacheRead(), use = (d, src) => { from = src; seen = time(d); d = keep(d); d.io = { ...d.io, [src]: (d.io?.[src] || 0) + 1 }; return d; };   // io: how often each copy was used
    base = null; seen = 0; from = '';
    if (trustMs) { const c = await cached; if (c && Date.now() - time(c) < trustMs) return use(c, 'cache'); }
    let b = null, err = null;
    for (let i = 0; i < 3 && !b?.doc; i++) {     // a wrong "not found" or a short failure must not cost the account: look again
      if (i) await sleep(1500 * i);
      try { b = await fetchBlob(path); err = null; } catch (e) { b = null; err = e; }
    }
    if (b) base = b.missing ? { none: true } : { etag: b.etag };
    const c = await cached, near = [c, mem].filter(d => follows(d, b?.doc)), d = newest([...near, b?.doc]);
    if (d) {
      if (b?.doc && d.wid !== b.doc.wid) say(`${name}: the storage returned an old version (${iso(time(b.doc))}), going on from the ${d === c ? 'cache' : 'memory'} (${iso(time(d))})`);
      if (!b?.doc) say(`${name}: lasting copy ${err ? `not readable (${err.message})` : b.broken ? 'broken' : 'NOT FOUND'}, going on from the ${d === c ? 'cache' : 'memory'}`);
      return use(d, d === c ? 'cache' : d === mem ? 'mem' : 'blob');
    }
    if (err) throw err;                          // nothing to go on from: no check this time, the next one tries again
    const old = await restore();
    if (old) return use(old, 'backup');
    if (b.broken) throw new Error(`${name}: the saved document is broken and there is no backup`);
    mem = null; return null;                     // a first start
  }

  // The lasting write: true, or false when another check has saved since ours began (its state is then in memory).
  // was: { wid, persistedAt } our document had, that is of the lasting copy it goes on from (none for a new or a very old document).
  async function write(d, was) {
    const { BlobPreconditionFailedError } = await import('@vercel/blob'), wasNone = !!base?.none;
    for (let i = 0; ; i++) {
      if (!base) {                               // not known what is there now: look
        const cur = await fetchBlob(path);
        if (cur.doc?.wid === d.wid) { base = { etag: cur.etag }; return true; }    // our own write did arrive, only its answer got lost
        if (cur.doc && (cur.doc.wid !== was.wid || (wasNone && !was.wid))) {       // never a new account over an existing one
          if ((cur.doc.persistedAt || 0) < (was.persistedAt || 0)) throw new Error(`the storage returned an old version (${iso(time(cur.doc))})`);
          say(`${name}: another check saved ${iso(time(cur.doc))} meanwhile, this one (${iso(time(d))}) is dropped`);
          keep(cur.doc); return false;
        }
        if (cur.broken && wasNone) throw new Error('a broken document is there now, not overwritten');
        base = cur.missing ? { none: true } : { etag: cur.etag };
      }
      const { none, etag } = base, match = etag && !d.noTag && i < 2;
      if (i) d.writes.n++;
      try { base = await putBlob(path, d, none ? { allowOverwrite: false } : match ? { allowOverwrite: true, ifMatch: etag } : { allowOverwrite: true }); return true; }
      catch (e) {
        const refused = e instanceof BlobPreconditionFailedError || (none && /already exists/i.test(e.message));
        if (!refused || i > 2) throw e;
        base = null;
        // refused twice although nobody else has written: we were given an old version, or the storage names the same copy differently when reading
        // and when writing. The first passes within minutes; only when no lasting write has worked for hours it is taken for the second.
        if (i === 1 && match && Date.now() - (was.persistedAt || 0) < 3 * 36e5) throw new Error(`tag ${etag} refused twice, the version there is not the one we know`);
        if (i === 1 && match) { d.noTag = true; say(`${name}: tag ${etag} refused although the document is the same, written without it from now on`); }
      }
    }
  }

  // lasting: false = only the cache gets this result. Returns { ok, lasting, doc }: ok false = this check was dropped and doc is the newer state.
  // A failed lasting write is not lost: the cache has the result, and the next check tries again even if it has nothing to save by itself (behind).
  async function save(d, { lasting = true } = {}) {
    const wrong = check(d); if (wrong.length) throw new Error(`kayıt reddedildi (${name}): ${wrong.slice(0, 5).join(', ')}`);
    if (BACKEND === 'local') { d.persistedAt = Date.now(); await writeFile(file, JSON.stringify(d)); return { ok: true, lasting: true, doc: d }; }
    if (BACKEND === 'none') notConnected();
    const c = await cacheRead();                 // two checks at the same time (a late one and the next): the first to finish counts
    if (c && c.wid === d.wid && time(c) > seen && time(c) !== time(d)) { say(`${name}: another check finished meanwhile (${iso(time(c))}), this one (${iso(time(d))}) is dropped`); return { ok: false, lasting: false, doc: keep(c) }; }
    let done = false;
    if (lasting || d.behind) {
      delete d.behind;
      const was = { wid: d.wid, persistedAt: d.persistedAt, bak: d.bak }, now = Date.now(), month = new Date(now).toISOString().slice(0, 7), turn = Math.floor(now / backup.every), due = d.bak !== turn;
      if (d.writes?.m !== month) d.writes = { m: month, n: 0 };
      d.writes.n += due ? 2 : 1;                 // counted before the try: a failed one may have cost a write, too
      Object.assign(d, { wid: newId(), persistedAt: now, bak: turn });
      try { done = await write(d, was); if (!done) return { ok: false, lasting: false, doc: structuredClone(mem) }; }
      catch (e) { Object.assign(d, was, { behind: true }); say(`${name}: lasting write failed, tried again at the next check: ${e.message}`); }
      if (done && due) await putBlob(spare(turn % backup.n), d, { allowOverwrite: true }).catch(e => { d.bak = was.bak; say(`${name}: backup failed: ${e.message}`); });
    }
    mem = structuredClone(d); memAt = Date.now();
    await cacheWrite(d);
    return { ok: true, lasting: done, doc: d };
  }
  return { load, save, source: () => from };
}
