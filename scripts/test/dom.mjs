// A small made-up browser for sayfa.mjs: just enough of one to run the scripts of the five pages in public/ without a network and without a real browser.
//   · an HTML parser that also reports tags left open or closed twice
//   · elements with classes, styles, data attributes, simple selectors and bubbling events
//   · a clock that only moves when the test says so (Date, setTimeout, setInterval, requestAnimationFrame)
//   · fetch, WebSocket, localStorage, history, a canvas and a chart library that accept only real numbers
// `page.trouble` collects everything that must not happen: errors of the page's script, broken markup, and "undefined" / "NaN" shown to the reader.
import vm from 'node:vm';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const PUBLIC = process.env.SAYFA || join(import.meta.dirname, '../../public');      // SAYFA=<another folder> tests other pages
const VOID = new Set('area base br col embed hr img input link meta source track wbr'.split(' ')), RAW = new Set(['script', 'style', 'textarea', 'title']);
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };
const decode = s => s.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (m, e) => e[0] !== '#' ? ENT[e] ?? m : String.fromCodePoint(/x/i.test(e[1]) ? parseInt(e.slice(2), 16) : +e.slice(1)));
const TAG = /<(\/?)([a-zA-Z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/y, ATTR = /([^\s=/"'<>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
const camel = s => s.replace(/-([a-z])/g, (_, c) => c.toUpperCase()), kebab = s => s.replace(/[A-Z]/g, c => '-' + c.toLowerCase());

class Node {
  parent = null;
  get parentElement() { return this.parent; }
  get parentNode() { return this.parent; }
  remove() { const l = this.parent?.childNodes; if (l) { l.splice(l.indexOf(this), 1); this.parent = null; } }
  before(...nodes) { const l = this.parent.childNodes, p = this.parent; for (const n of nodes) { n.remove(); n.parent = p; } l.splice(l.indexOf(this), 0, ...nodes); }
  after(...nodes) { const l = this.parent.childNodes, p = this.parent; for (const n of nodes) { n.remove(); n.parent = p; } l.splice(l.indexOf(this) + 1, 0, ...nodes); }
  get nextElementSibling() { const l = this.parent?.childNodes || []; return l.slice(l.indexOf(this) + 1).find(x => x instanceof El) || null; }
}
class Text extends Node {
  constructor(data) { super(); this.data = String(data); }
  get textContent() { return this.data; }
  set textContent(v) { this.data = String(v); }
}
class El extends Node {
  constructor(tag, page) {
    super(); this.tag = tag; this.page = page; this.attrs = new Map(); this.childNodes = []; this.heard = {}; this.props = {};
    this.style = { setProperty: (k, v) => { this.style[k] = v; }, removeProperty: k => { delete this.style[k]; }, getPropertyValue: k => this.style[k] ?? '' };
    const el = this, names = () => (el.attrs.get('class') || '').split(/\s+/).filter(Boolean), put = l => el.attrs.set('class', l.join(' '));
    this.classList = {
      add: (...c) => put([...new Set([...names(), ...c])]), remove: (...c) => put(names().filter(x => !c.includes(x))), contains: c => names().includes(c),
      toggle: (c, on = !names().includes(c)) => { on ? el.classList.add(c) : el.classList.remove(c); return on; },
    };
    this.dataset = new Proxy({}, { get: (_, k) => el.attrs.get('data-' + kebab(String(k))), set: (_, k, v) => { el.attrs.set('data-' + kebab(k), String(v)); return true; }, has: (_, k) => el.attrs.has('data-' + kebab(String(k))) });
  }
  get tagName() { return this.tag.toUpperCase(); }
  get children() { return this.childNodes.filter(x => x instanceof El); }
  get firstChild() { return this.childNodes[0] || null; }
  get lastChild() { return this.childNodes.at(-1) || null; }
  get id() { return this.attrs.get('id') || ''; }
  set id(v) { this.attrs.set('id', String(v)); }
  get className() { return this.attrs.get('class') || ''; }
  set className(v) { this.attrs.set('class', String(v)); }
  get title() { return this.attrs.get('title') || ''; }
  set title(v) { this.attrs.set('title', String(v)); }
  get hidden() { return this.attrs.has('hidden'); }
  set hidden(v) { v ? this.attrs.set('hidden', '') : this.attrs.delete('hidden'); }
  get disabled() { return this.attrs.has('disabled'); }
  set disabled(v) { v ? this.attrs.set('disabled', '') : this.attrs.delete('disabled'); }
  get value() { return this.props.value ?? this.attrs.get('value') ?? ''; }
  set value(v) { this.props.value = String(v); }
  get min() { return this.attrs.get('min') ?? ''; }
  get max() { return this.attrs.get('max') ?? ''; }
  get href() { return this.attrs.get('href') || ''; }
  set href(v) { this.attrs.set('href', String(v)); }
  get textContent() { return this.childNodes.map(x => x.textContent).join(''); }
  set textContent(v) { this.empty(); if (v != null && v !== '') this.appendChild(new Text(v)); }
  get innerHTML() { return this.childNodes.map(x => x instanceof Text ? x.data : x.outerHTML).join(''); }
  set innerHTML(html) { this.empty(); this.page.parse(String(html), this); }
  get outerHTML() { return `<${this.tag}${[...this.attrs].map(([k, v]) => ` ${k}="${v}"`).join('')}>${this.innerHTML}</${this.tag}>`; }
  get clientWidth() { return 380; } get clientHeight() { return 240; } get offsetWidth() { return 380; } get offsetHeight() { return 48; } get offsetLeft() { return 0; } get offsetTop() { return 0; }
  empty() { for (const c of this.childNodes) c.parent = null; this.childNodes = []; }
  appendChild(n) { n.remove(); n.parent = this; this.childNodes.push(n); if (n instanceof El) this.page.added(n); return n; }
  prepend(n) { const f = this.childNodes[0]; this.appendChild(n); if (f) f.before(n); }
  append(...l) { for (const n of l) this.appendChild(n instanceof Node ? n : new Text(n)); }
  setAttribute(k, v) { this.attrs.set(k, String(v)); }
  getAttribute(k) { return this.attrs.get(k) ?? null; }
  hasAttribute(k) { return this.attrs.has(k); }
  removeAttribute(k) { this.attrs.delete(k); }
  *walk() { for (const c of this.childNodes) if (c instanceof El) { yield c; yield* c.walk(); } }
  matches(sel) { return sel.split(',').some(s => { const parts = s.trim().split(/\s+/); let e = this; if (!fits(e, parts.at(-1))) return false; for (const p of parts.slice(0, -1).reverse()) { do e = e.parent; while (e && !fits(e, p)); if (!e) return false; } return true; }); }
  closest(sel) { let e = this; while (e instanceof El && !e.matches(sel)) e = e.parent; return e instanceof El ? e : null; }
  querySelectorAll(sel) { return [...this.walk()].filter(e => e.matches(sel)); }
  querySelector(sel) { for (const e of this.walk()) if (e.matches(sel)) return e; return null; }
  getBoundingClientRect() { return { left: 0, top: 0, width: 380, height: 240, right: 380, bottom: 240, x: 0, y: 0 }; }
  scrollIntoView() {}
  focus() {}
  click() { this.page.event(this, 'click'); }
  addEventListener(type, fn) { (this.heard[type] ||= []).push(fn); }
  getContext() { return (this.ctx ||= canvas(this.page)); }
}
// one part of a selector: tag, #id, .class, [name], [name=x], [name^=x]
const PART = /([.#]?[\w-]+)|\[([\w-]+)(?:([\^*$]?=)"?([^"\]]*)"?)?\]|(\*)/g, made = new Map();
function fits(e, sel) {
  let want = made.get(sel); if (!want) { want = [...sel.matchAll(PART)]; if (want.map(m => m[0]).join('') !== sel) throw new Error('bilinmeyen seçici ' + sel); made.set(sel, want); }
  return want.every(([, name, attr, op, val, any]) => any || (name ? name[0] === '#' ? e.id === name.slice(1) : name[0] === '.' ? e.classList.contains(name.slice(1)) : e.tag === name.toLowerCase()
    : e.attrs.has(attr) && (!op || (op === '=' ? e.attrs.get(attr) === val : op === '^=' ? e.attrs.get(attr).startsWith(val) : e.attrs.get(attr).includes(val)))));
}
const finite = (page, what, args) => { for (const a of args) if (typeof a === 'number' && !Number.isFinite(a)) page.report(`${what}: sayı değil (${args.join(', ')})`); };
function canvas(page) {
  return new Proxy({}, { set: (t, k, v) => { finite(page, 'çizim ' + String(k), [v]); t[k] = v; return true; }, get: (t, k) => t[k] ?? ((...a) => { finite(page, 'çizim ' + String(k), a); page.drawn++; if (k === 'clearRect') page.drawing = []; page.drawing.push([k, ...a]); return k === 'measureText' ? { width: 10 } : { addColorStop() {} }; }) });
}
// the chart library of the main panel (public/vendor), as far as the page uses it
function charts(page) {
  const bars = l => { for (const b of l) finite(page, 'mum', [b.time, b.open, b.high, b.low, b.close]); for (let i = 1; i < l.length; i++) if (!(l[i].time > l[i - 1].time)) page.report('mumlar sırasız'); };
  return { CandlestickSeries: 'c', createSeriesMarkers: (s, m) => { page.chart.markers = m; return { setMarkers: x => { page.chart.markers = x; } }; },
    createChart: () => (page.chart = { lines: [], bars: [], open: true, addSeries: (_, o) => (page.chart.range = () => o.autoscaleInfoProvider(() => ({ priceRange: { minValue: 1, maxValue: 2 } })).priceRange, {
      setData: l => { bars(l); page.chart.bars = l.slice(); }, update: b => { finite(page, 'mum', [b.time, b.open, b.high, b.low, b.close]); if (b.time < page.chart.bars.at(-1)?.time) page.report('mum geriye gitti'); page.chart.last = b; },
      createPriceLine: l => { finite(page, 'çizgi', [l.price]); page.chart.lines.push(l); return l; }, removePriceLine: l => { page.chart.lines = page.chart.lines.filter(x => x !== l); } }),
    timeScale: () => ({ setVisibleLogicalRange: r => finite(page, 'aralık', [r.from, r.to]) }), remove: () => { page.chart.open = false; } }) };
}
const BAD = /\b(undefined|null)\b|NaN|Infinity|∞|Invalid Date|\[object /, EXP = /\d(\.\d+)?e[+-]\d/;      // EXP: "1.2e-7" in a text

export class Page {
  // answer(url, options, page) → data | Error | { status, data, headers } | { status, raw } (not JSON) | a promise that may never end; width: 412 = phone, 1400 = desktop
  constructor(file, { now = Date.now(), answer = () => new Error('no answer'), width = 412, hash = '', saved = {}, nav = {} } = {}) {
    Object.assign(this, { file, now, answer, work: new Set(), trouble: [], timers: [], seq: 0, drawn: 0, drawing: [], asked: [], sockets: [], heard: {}, chart: null, back: [] });
    this.store = new Map(Object.entries(saved)); const page = this, where = new Map();      // where: elements found by their id before
    const html = readFileSync(join(PUBLIC, file), 'utf8'); this.doc = new El('#document', this); this.parse(html, this.doc);
    const all = [...this.doc.walk()], one = t => all.find(e => e.tag === t), ids = all.map(e => e.id).filter(Boolean), twice = ids.filter((x, i) => ids.indexOf(x) !== i);
    if (twice.length) this.report('aynı kimlik iki kez: ' + twice.join(', '));
    const D = this.document = Object.assign(this.doc, { documentElement: one('html'), head: one('head'), body: one('body'), visibilityState: 'visible', getElementById: id => { let e = where.get(id), x = e; while (x && x !== page.doc) x = x.parent; if (x && e.id === id) return e; for (e of page.doc.walk()) if (e.id === id) { where.set(id, e); return e; } return null; }, createElement: t => new El(t, page) });
    Object.defineProperty(D, 'hidden', { value: false, writable: true });
    const listen = (type, fn) => { (this.heard[type] ||= []).push(fn); }, timer = (fn, ms, every, a) => { const id = ++this.seq; this.timers.push({ id, at: this.now + (ms || 0), every: every ? Math.max(1, ms) : 0, fn: () => fn(...a) }); return id; };
    const stop = id => { this.timers = this.timers.filter(t => t.id !== id); };
    const W = this.window = { document: D, console, innerWidth: width, innerHeight: 915, devicePixelRatio: 3, scrollY: 0, navigator: nav, addEventListener: listen, encodeURIComponent, URL: Object.assign(function () {}, { createObjectURL: b => { page.saved = b; return 'blob:x'; } }),
      Blob: class { constructor(parts, o) { this.text = parts.join(''); this.type = o?.type; } }, location: { hash, protocol: 'https:', pathname: '/' + file, search: '' }, confirm: () => true, alert: m => page.report('uyarı penceresi: ' + m),
      history: { state: null, pushState(s) { page.back.push(this.state); this.state = s; }, replaceState(s) { this.state = s; }, back() { this.state = page.back.pop() ?? null; page.fire('popstate'); } },
      matchMedia: () => ({ matches: false, addEventListener() {} }), getComputedStyle: () => ({ getPropertyValue: () => 'monospace' }), performance: { now: () => page.now - now },
      setTimeout: (fn, ms, ...a) => timer(fn, ms, false, a), setInterval: (fn, ms, ...a) => timer(fn, ms, true, a), clearTimeout: stop, clearInterval: stop, requestAnimationFrame: fn => timer(() => fn(page.now - now), 16, false, []), cancelAnimationFrame: stop,
      localStorage: { getItem: k => page.store.get(k) ?? null, setItem: (k, v) => { page.store.set(k, String(v)); }, removeItem: k => { page.store.delete(k); } },
      AbortSignal: { timeout: ms => ({ ms }) },
      fetch: async (url, o) => {
        page.asked.push(String(url)); const late = o?.signal?.ms, giveUp = late ? new Promise((_, no) => timer(() => no(Object.assign(new Error('signal timed out'), { name: 'TimeoutError' })), late, false, [])) : new Promise(() => {});
        const a = await Promise.race([page.answer(String(url), o, page), giveUp]); if (a instanceof Error) throw a;
        const own = a?.status && ('data' in a || 'raw' in a), text = own && 'raw' in a ? a.raw : JSON.stringify((own ? a.data : a) ?? null), status = own ? a.status : 200; return { ok: status < 400, status, headers: { get: k => (own && a.headers?.[k.toLowerCase()]) ?? null }, json: async () => W.__parse(text), text: async () => text };
      },
      // the address of OKX's own documentation; port 8443 is closed on 11 Jan 2027
      WebSocket: class { constructor(url) { if (url !== 'wss://ws.okx.com/ws/v5/public') page.report('canlı fiyatlar için bilinmeyen adres: ' + url); this.url = url; this.readyState = 0; this.sent = []; page.sockets.push(this); } send(x) { this.sent.push(x); } close() { this.readyState = 3; this.onclose?.({}); } } };
    W.window = W; W.__now = () => page.now; vm.createContext(W); W.__parse = vm.runInContext('JSON.parse', W);
    vm.runInContext('{ const R = Date, now = __now; globalThis.Date = class Date extends R { constructor(...a) { if (a.length) super(...a); else super(now()); } static now() { return now(); } }; }', W);
    for (const s of all.filter(e => e.tag === 'script')) { if (s.attrs.has('src')) this.report('sayfa dış betik yüklüyor: ' + s.attrs.get('src')); else this.guard('açılış', () => vm.runInContext(s.textContent, W, { filename: file })); }
  }
  report(x) { if (!this.trouble.includes(x)) this.trouble.push(x); }
  guard(what, fn) { try { return fn(); } catch (e) { this.report(`${what}: ${e.stack?.split('\n').slice(0, 3).join(' ← ').slice(0, 300) || e}`); } }
  parse(html, root) {
    const stack = [root]; let i = 0;
    while (i < html.length) {
      if (html[i] === '<') {
        if (html.startsWith('<!--', i)) { i = html.indexOf('-->', i) + 3; continue; }
        if (html[i + 1] === '!') { i = html.indexOf('>', i) + 1; continue; }
        TAG.lastIndex = i; const m = TAG.exec(html);
        if (m) {
          i = TAG.lastIndex; const name = m[2].toLowerCase();
          if (m[1]) { const k = stack.findLastIndex(e => e.tag === name); if (k > 0) { if (k !== stack.length - 1) this.report(`kapanmamış etiket: <${stack.at(-1).tag}> (</${name}> geldi)`); stack.length = k; } else this.report(`fazladan kapanış: </${name}>`); continue; }
          const el = new El(name, this);
          for (const [, k, a, b, c] of m[3].matchAll(ATTR)) el.attrs.set(k, decode(a ?? b ?? c ?? ''));
          stack.at(-1).appendChild(el);
          if (RAW.has(name)) { const e = html.indexOf(`</${name}`, i); el.childNodes.push(Object.assign(new Text(html.slice(i, e)), { parent: el })); i = html.indexOf('>', e) + 1; } else if (!VOID.has(name) && !/\/\s*$/.test(m[3])) stack.push(el);
          continue;
        }
      }
      const j = html.indexOf('<', i + 1), end = j < 0 ? html.length : j; stack.at(-1).childNodes.push(Object.assign(new Text(decode(html.slice(i, end))), { parent: stack.at(-1) })); i = end;
    }
    if (stack.length > 1) this.report(`kapanmamış etiket: <${stack.at(-1).tag}>`);
  }
  added(el) {   // the chart library is loaded by adding a script tag to the head
    if (el.tag !== 'script' || !this.window) return;
    this.timers.push({ id: ++this.seq, at: this.now, every: 0, fn: () => { const f = el.src || el.attrs.get('src'); if (!existsSync(join(PUBLIC, f))) { this.report('dosya yok: ' + f); el.onerror?.(); return; } this.window.LightweightCharts = charts(this); el.onload?.(); } });
  }
  // events: the element's own handler, then upwards to the document and the window
  event(el, type, init = {}) {
    const e = { type, target: el, clientX: 120, clientY: 90, key: '', preventDefault() {}, stopPropagation() { this.stop = true; }, ...init }; let x = el;
    this.guard(`${type} ${el.id ? '#' + el.id : el.tag + '.' + el.className}`, () => { for (; x && !e.stop; x = x.parent) { x['on' + type]?.(e); for (const fn of x.heard[type] || []) fn(e); } if (!e.stop) for (const fn of this.heard[type] || []) fn(e); });
  }
  fire(type, init = {}) { this.guard(type, () => { for (const fn of [...(this.document.heard[type] || []), ...(this.heard[type] || [])]) fn({ type, target: this.document, ...init }); }); }
  // real work behind an answer (reading a file): the clock stands still until it is done
  real(p) { const done = () => this.work.delete(p); this.work.add(p); p.then(done, done); return p; }
  async settle() { do { await Promise.allSettled(this.work); for (let i = 0; i < 3; i++) await new Promise(r => setImmediate(r)); } while (this.work.size); }
  // the clock moves on; timers run in their order, answers to requests come in between
  async pass(ms) {
    const until = this.now + ms; await this.settle();
    for (let n = 0; n < 5000; n++) {
      const t = this.timers.filter(x => x.at <= until).sort((a, b) => a.at - b.at || a.id - b.id)[0]; if (!t) break;
      this.now = Math.max(this.now, t.at); if (t.every) t.at += t.every; else this.timers = this.timers.filter(x => x !== t);
      this.guard('zamanlayıcı', t.fn); await this.settle();
    }
    this.now = until;
  }
  // the phone sleeps: no timer runs, afterwards every overdue one runs once; waking: what happens before them
  async sleep(ms, waking) { this.now += ms; for (const t of this.timers) if (t.at < this.now) t.at = this.now; waking?.(); await this.pass(100); }
  async click(x, ms = 50) { const el = typeof x === 'string' ? this.$(x) : x; if (!el) { this.report('düğme yok: ' + x); return; } this.event(el, 'click'); await this.pass(ms); }
  $(sel) { return this.document.querySelector(sel); }
  $$(sel) { return this.document.querySelectorAll(sel); }
  text(sel) { return (this.$(sel)?.textContent ?? '').replace(/\s+/g, ' ').trim(); }
  // everything a reader can see, and every attribute and style: no "undefined", "NaN" …
  scan(where) {
    for (const e of this.document.body.walk()) {
      if (e.tag === 'script' || e.tag === 'style') continue;
      for (const c of e.childNodes) if (c instanceof Text && (BAD.test(c.data) || EXP.test(c.data))) this.report(`${where}: "${c.data.trim().slice(0, 90)}" (${e.tag}${e.id ? '#' + e.id : '.' + e.className})`);
      for (const [k, v] of e.attrs) if (BAD.test(v)) this.report(`${where}: ${e.tag} ${k}="${v.slice(0, 90)}"`);
      for (const [k, v] of Object.entries(e.style)) if (typeof v !== 'function' && BAD.test(String(v))) this.report(`${where}: ${e.tag}${e.id ? '#' + e.id : ''} stil ${k}: ${v}`);
    }
  }
}
