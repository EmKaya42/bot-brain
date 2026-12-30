// A made-up Vercel storage for the tests: the answers of the Blob server and of the Runtime Cache, so that the real libraries (@vercel/blob,
// @vercel/functions) run unchanged on top of it. Faults can be switched on: s.f.<name> = how many of the next requests go wrong.
import { registerHooks } from 'node:module';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { clock } from './piyasa.mjs';

export const lib = resolve(process.env.LIB || join(import.meta.dirname, '../../lib'));
for (const k of Object.keys(process.env)) if (/^(BLOB_|KV_|UPSTASH_|VERCEL|RUNTIME_CACHE)/.test(k)) delete process.env[k];   // never the real storage
Object.assign(process.env, { LOCAL_STORE: '', BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_teststore_secret', RUNTIME_CACHE_ENDPOINT: 'https://cache.test/', RUNTIME_CACHE_HEADERS: '{}' });
// A made-up login, good until 2100. Without one the library looks for a login on the machine before it takes the key above: where a folder .vercel is (on
// Vercel's build machine there is one, here not) it reads real files and looks for the program `vercel`, before every single request.
process.env.VERCEL_OIDC_TOKEN = `x.${Buffer.from('{"exp":4102444800}').toString('base64url')}.x`;

// Another server instance = the whole lib folder loaded once more: `?inst=<n>` on the first file is passed on to everything it imports.
const root = pathToFileURL(lib).href;
registerHooks({
  resolve(spec, ctx, next) {
    const r = next(spec, ctx), i = ctx.parentURL?.match(/\?inst=\d+/)?.[0];
    return i && r.url.startsWith(root) && !r.url.includes('?') ? { ...r, url: r.url + i } : r;
  },
});
let count = 0;
export const instance = file => import(`${pathToFileURL(join(lib, file)).href}?inst=${++count}`);

const json = (x, status = 200, headers = {}) => new Response(JSON.stringify(x), { status, headers: { 'content-type': 'application/json', ...headers } });
export class Storage {
  constructor() { this.files = new Map(); this.kv = new Map(); this.n = 0; this.f = {}; this.ops = { put: 0, refused: 0, get: 0, kvGet: 0, kvSet: 0 }; this.fetch = this.fetch.bind(this); }
  hit(name) { if (!(this.f[name] > 0)) return false; this.f[name]--; return true; }
  doc(path = 'botbrain/state-v1.json') { const f = this.files.get(path); return f ? JSON.parse(f.text) : null; }
  write(path, text) { const etag = `"${(++this.n).toString(16).padStart(8, '0')}"`, old = this.files.get(path); this.files.set(path, { text, etag, at: clock.now, old: old && { text: old.text, etag: old.etag } }); return etag; }
  owns(url) { return /^https:\/\/(vercel\.com\/api\/blob|[^/]*\.blob\.vercel-storage\.com|cache\.test)/.test(url); }
  async fetch(input, init = {}) {
    const url = String(input), u = new URL(url), hang = () => { init.signal?.hang?.(); return new Promise((_, no) => init.signal?.addEventListener('abort', () => no(init.signal.reason))); };
    if (u.host === 'cache.test') {
      if (this.hit('kvHang')) return new Promise(() => {});
      const get = (init.method || 'GET') === 'GET'; this.ops[get ? 'kvGet' : 'kvSet']++;
      if (this.hit('kvDown') || (!get && this.hit('kvSetFail'))) return json({}, 500);
      if (get) { const v = this.kv.get(u.pathname); return v ? new Response(v, { status: 200, headers: { 'x-vercel-cache-state': 'fresh' } }) : json({}, 404); }
      this.kv.set(u.pathname, init.body); return json({});
    }
    const no = (status, code, message) => json({ error: { code, message } }, status);
    if (u.host === 'vercel.com') {
      const h = new Headers(init.headers); let path = u.searchParams.get('pathname'); this.ops.put++;
      if (h.get('x-vercel-blob-access') !== 'private') return no(400, 'bad_request', 'only private files in this store');
      if (h.get('x-add-random-suffix') === '1') path = path.replace(/(\.\w+)?$/, `-r${this.n}$1`);
      if (this.before) { const f = this.before; this.before = null; f(); }          // somebody else is a moment faster
      const old = this.files.get(path);
      if (this.hit('putHang')) return hang();
      if (this.hit('putDown')) return no(500, 'internal_server_error', 'down');
      if (h.get('x-if-match') && (!old || (this.f.tagsDiffer ? 'other' : old.etag) !== h.get('x-if-match'))) { this.ops.refused++; return no(412, 'precondition_failed', 'ETag mismatch'); }
      if (old && h.get('x-allow-overwrite') !== '1') { this.ops.refused++; return no(400, 'bad_request', 'This blob already exists, use `allowOverwrite: true` if you want to overwrite it.'); }
      const etag = this.write(path, await new Response(init.body).text());
      if (this.hit('putLost')) throw new TypeError('fetch failed');         // it arrived, but the answer did not
      return json({ url: `https://teststore.private.blob.vercel-storage.com/${path}`, downloadUrl: '', pathname: path, contentType: 'application/json', contentDisposition: '', etag });
    }
    this.ops.get++;
    if (this.hit('getHang')) return hang();
    if (this.hit('getDown')) return new Response('', { status: 503 });
    let f = this.files.get(decodeURIComponent(u.pathname.slice(1)));
    if (!f || this.hit('get404')) return new Response('', { status: 404 });
    if (f.old && this.hit('getOld')) f = f.old;                              // the version before the current one, with its own tag
    if (f.old && u.searchParams.get('cache') !== '0' && clock.now - f.at < 60e3) f = f.old;   // the CDN's copy: up to a minute old after an overwrite
    return new Response(f.text, { status: 200, headers: { etag: this.f.weakTags ? 'W/' + f.etag : f.etag, 'content-type': 'application/json' } });
  }
}
