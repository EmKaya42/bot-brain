// Entry and exit rules, shared by the live bot (engine.js) and the backtest (scripts/backtest.mjs).
import { CONFIG as C } from './config.js';
import { atr } from './indicators.js';
import { keyLevels, structure, trendLines, swingStop } from './levels.js';

const opp = d => (d === 'LONG' ? 'SHORT' : 'LONG');

// Which way the charts agree. The big charts lead: 1H must point the same way and 4H must not be against it.
export function confluence(charts, S = C.STRAT) {
  const votes = C.TFS.map(tf => charts[tf]?.vote);
  const longs = votes.filter(v => v === 'LONG').length, shorts = votes.filter(v => v === 'SHORT').length;
  const need = S.minAgree ?? C.MIN_AGREE;
  let dir = null;
  if (longs >= need && shorts === 0) dir = 'LONG';
  if (shorts >= need && longs === 0) dir = 'SHORT';
  let why = null;
  if (dir && S.need15 && charts['15m']?.vote !== dir) { why = `15dk grafik ${dir} değil`; dir = null; }
  if (dir && S.needH1 && charts['1H']?.vote !== dir) { why = `1s grafik ${dir} değil`; dir = null; }
  else if (dir && charts['4H']?.vote === opp(dir)) { why = `4s grafik ters`; dir = null; }
  else if (dir && S.needH4 && charts['4H']?.vote !== dir) { why = `4s grafik ${dir} değil`; dir = null; }
  return { longs, shorts, dir, why };
}

// Read the chart lines and plan the trade: stop beyond the nearest swing, enough room to the next level.
export function planTrade(dir, price, k15, k1h, S = C.STRAT, ctx = {}) {
  const d = dir === 'LONG' ? 1 : -1;
  const a15 = atr(k15.slice(-60)), a1h = atr(k1h.slice(-60));
  const hourly = S.stopTf === '1H', aS = hourly ? a1h : a15, kS = hourly ? k1h : k15;
  const trend = structure(k1h.slice(-120));
  const lines = trendLines(k1h.slice(-120));
  const L1 = keyLevels(k1h, a1h, price, { lookback: 120 });
  const L15 = keyLevels(k15, a15, price, { lookback: 96 });
  const pick = (a, b, f) => [a, b].filter(Boolean).sort(f)[0] || null;
  const support = pick(L1.support, L15.support, (x, y) => y.p - x.p);
  const resistance = pick(L1.resistance, L15.resistance, (x, y) => x.p - y.p);
  const info = { atr15: a15, atrS: aS, trend, support: support?.p ?? null, resistance: resistance?.p ?? null, lineUp: lines.up ?? null, lineDown: lines.down ?? null };

  const block = extraFilters(dir, price, k1h, a1h, L1.levels, ctx, S);
  if (block) return { ok: false, reason: block, info };

  if (S.trendFilter && ((dir === 'LONG' && trend === 'down') || (dir === 'SHORT' && trend === 'up')))
    return { ok: false, reason: `1s yapı ${trend === 'up' ? 'yükselen (tepe ve dipler yükseliyor)' : 'düşen (tepe ve dipler alçalıyor)'} · trende karşı işlem yok`, info };

  // stop: just beyond the nearest swing low / high, kept between MIN and MAX ATR
  let stopDist = aS * (S.stopAtr ?? C.SL_ATR), stopWhy = 'ATR';
  if (S.swingStop) {
    const sw = swingStop(kS, dir, price, { lookback: hourly ? 12 : 24 });
    if (sw != null) { stopDist = Math.abs(price - sw) + aS * S.stopPad; stopWhy = 'dip/tepe'; }
    stopDist = Math.min(Math.max(stopDist, aS * S.stopMinAtr), aS * S.stopMaxAtr);
  }
  const rawStop = stopDist;
  stopDist = Math.min(Math.max(stopDist, price * (S.minStopPct ?? 0.004)), price * (S.stopCap ?? 0.04));
  // Research 16 (backtest only): skip instead of squeezing a wide structural stop into the 4% cap
  if (S.maxStopPct && rawStop > price * S.maxStopPct)
    return { ok: false, reason: `stop çok uzak (%${(rawStop / price * 100).toFixed(1)}, en fazla %${(S.maxStopPct * 100).toFixed(1)})`, info };

  // room to the next level against the trade (resistance for LONG, support for SHORT; a trend line counts too)
  if (S.roomR) {
    let wall = dir === 'LONG' ? resistance?.p : support?.p;
    const line = dir === 'LONG' ? lines.down : lines.up;
    if (line != null && d * (line - price) > 0 && (wall == null || d * (line - wall) < 0)) wall = line;
    if (wall != null) {
      const room = d * (wall - price) / stopDist;
      info.roomR = +room.toFixed(2);
      if (room < S.roomR) return { ok: false, reason: `${dir === 'LONG' ? 'dirence' : 'desteğe'} çok yakın (${fpx(wall)} · ${room.toFixed(1)}R yer var, ${S.roomR}R gerekli)`, info };
    }
  }
  return { ok: true, stopDist, stopWhy, atrS: aS, info };
}
// Optional filters (off unless set in S). ctx: { now: ms, funding: rate per 8h as a fraction }.
function extraFilters(dir, price, k1h, a1h, levels, ctx, S) {
  const d = dir === 'LONG' ? 1 : -1;
  if (S.blockHours?.length) {
    const h = new Date(ctx.now ?? Date.now()).getUTCHours();
    if (S.blockHours.includes(h)) return `saat filtresi (${h}:00 UTC düşük kaliteli saat)`;
  }
  if (S.fundMax != null && ctx.funding != null && d * ctx.funding > S.fundMax)
    return `fonlama aşırı (${(ctx.funding * 100).toFixed(4)}%) · ${dir} tarafı kalabalık`;
  if (S.fundRel != null && ctx.funding != null && ctx.fundingAvg != null && d * (ctx.funding - ctx.fundingAvg) > S.fundRel)
    return `fonlama 7 günlük ortalamasının ${d > 0 ? 'üstünde' : 'altında'} (${(ctx.funding * 100).toFixed(4)}% / ort ${(ctx.fundingAvg * 100).toFixed(4)}%) · ${dir} tarafı kalabalıklaşıyor`;
  if (S.minAtrPct && a1h / price < S.minAtrPct) return `piyasa çok durgun (1s ATR %${(a1h / price * 100).toFixed(2)})`;
  if (S.retest) {
    // breakout-retest: a level just behind the price that the price was on the other side of not long ago
    const bars = k1h.slice(-(S.retestBars ?? 24));
    const ok = levels.some(l => d * (price - l.p) > 0 && d * (price - l.p) <= a1h * S.retest
      && bars.some(c => d * (c.c - l.p) < 0));
    if (!ok) return 'kırılım + geri test yok';
  }
  return null;
}

const fpx = p => (p >= 100 ? p.toFixed(2) : p >= 1 ? p.toFixed(4) : p >= 0.01 ? p.toFixed(6) : p.toPrecision(4));

// Open a position object (sizes from equity and risk).
export function newPosition({ coin, dir, price, stopDist, equity, risk, now, S = C.STRAT, maxLev = C.MAX_LEV }) {
  const d = dir === 'LONG' ? 1 : -1;
  const entry = price * (1 + d * C.SLIP);
  let qty = (equity * risk) / stopDist;
  qty = Math.min(qty, (equity * maxLev) / entry);
  return {
    id: `${coin}-${now}`, coin, dir, entry, qty, qty0: qty, notional: qty * entry,
    r: stopDist, sl: entry - d * stopDist, tp: entry + d * stopDist * S.tpR, be: false, partial: false,
    best: entry, realized: 0, openedAt: now, lastCheck: now, mark: price, upnl: 0,
  };
}

// Advance a position by one candle. Returns a list of actions: { type: 'partial'|'move'|'close', price, why, frac }.
// The stop is checked before the target inside a candle (the pessimistic order).
export function stepPosition(p, c, atr15, S = C.STRAT) {
  const d = p.dir === 'LONG' ? 1 : -1, out = [];
  const adverse = d > 0 ? c.l : c.h, favor = d > 0 ? c.h : c.l;
  if (d * (adverse - p.sl) <= 0) { out.push({ type: 'close', price: p.sl, why: p.partial || p.be ? (p.trail ? 'iz süren stop çalıştı' : 'kâr koruma stopu çalıştı') : 'zarar durdur −1R' }); return out; }
  const oneR = p.entry + d * p.r * (S.partialR ?? 1);   // partial / lock trigger (default +1R)
  const atOneR = () => {
    // S.pyr (backtest / lab only): add to the winner instead of taking half off
    if (S.pyr > 0 && !p.noPyr) { p.partial = true; out.push({ type: 'add', price: oneR, frac: S.pyr, why: `+1R · pozisyona %${Math.round(S.pyr * 100)} eklendi` }); }
    else if (S.partialFrac > 0) { p.partial = true; out.push({ type: 'partial', price: oneR, frac: S.partialFrac, why: `+1R · pozisyonun %${Math.round(S.partialFrac * 100)}'i kârla kapatıldı` }); }
    p.be = true;
    p.sl = p.entry + d * p.r * S.lockR;
  };
  if (d * (favor - p.tp) >= 0) {
    // Research 78: a candle that reaches the target has passed +1R before, so the half was sold there (until 24 Dec 2026 all of it was booked at the target)
    if (!p.partial && !p.be && d * (p.tp - oneR) > 0) atOneR();
    out.push({ type: 'close', price: p.tp, why: `kâr al ${S.tpR}R` }); return out;
  }
  if (d * (favor - p.best) > 0) p.best = favor;
  if (S.timeStopH && !p.be && c.t + 6e4 - p.openedAt >= S.timeStopH * 3.6e6) {
    out.push({ type: 'close', price: c.c, why: `zaman stopu (${S.timeStopH} saatte +1R olmadı)` }); return out;
  }
  // Research 13 (backtest only): h hours after entry, close if the trade never reached +minR (now: is not above +minR at that moment).
  if (S.timeStop && !p.partial && !p.be && !p.tsDone && c.t - p.openedAt >= S.timeStop.h * 3.6e6) {
    p.tsDone = true;
    const x = S.timeStop.now ? c.c : p.best;
    if (d * (x - p.entry) < S.timeStop.minR * p.r) {
      out.push({ type: 'close', price: c.c, why: `zaman stopu (${S.timeStop.h} saatte +${S.timeStop.minR}R olmadı)` }); return out;
    }
  }
  if (!p.partial && !p.be && d * (favor - oneR) >= 0) {
    atOneR();
    out.push({ type: 'move', price: p.sl, why: `stop +${S.lockR}R'ye çekildi (kâr kilitlendi)` });
  }
  // Research 11 (backtest only, live uses ATR): other trailing methods once the trade is past +1R.
  // pct: fixed % below the best price · swing: lowest low (highest high) of the last N 5m candles · ema: EMA of 5m closes
  if (S.trailMode) {
    if (S.trailMode === 'swing') { (p.sw ||= []).push(d > 0 ? c.l : c.h); if (p.sw.length > S.swingN) p.sw.shift(); }
    if (S.trailMode === 'ema') { const m = 2 / (S.emaN + 1); p.ema = p.ema == null ? c.c : c.c * m + p.ema * (1 - m); }
    if (p.be) {
      const t = S.trailMode === 'pct' ? p.best * (1 - d * S.trailPct)
        : S.trailMode === 'swing' ? (p.sw.length >= S.swingN ? (d > 0 ? Math.min(...p.sw) : Math.max(...p.sw)) : null)
        : p.ema;
      if (t != null && d * (t - p.sl) > 0 && Math.abs(t - p.sl) > p.r * 0.1) { p.sl = t; p.trail = true; out.push({ type: 'trail', price: t, why: 'iz süren stop yukarı taşındı' }); }
    }
    return out;
  }
  if (p.be && S.trailAtr > 0) {
    const t = p.best - d * atr15 * S.trailAtr;
    if (d * (t - p.sl) > 0 && Math.abs(t - p.sl) > p.r * 0.1) { p.sl = t; p.trail = true; out.push({ type: 'trail', price: t, why: 'iz süren stop yukarı taşındı' }); }
  }
  return out;
}
