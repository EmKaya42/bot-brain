// GET /api/turev — derivatives panel. Nothing is ever traded; the Defter tab shows paper books only.
//   ?t=us&u=SPY&e=<expiry epoch>   US option chain (Yahoo)
//   ?t=kripto&u=BTC&e=<yymmdd>      BTC / ETH options (OKX)
//   ?t=bist&u=XU030.IS&e=<0-3>     BIST options, theoretical
//   ?t=varant&u=THYAO.IS           BIST warrants, theoretical
//   ?t=vadeli                      futures: global (Yahoo), crypto (OKX), VİOP theoretical
//   ?t=defter                      paper options books (lib/optbook.js) with live marks
import { optView } from '../lib/optbook.js';
import { usOptions, cryptoOptions, bistOptions, bistWarrants, futures, US_UNDERLYINGS, BIST_UNDERLYINGS } from '../lib/derivs.js';

export const config = { maxDuration: 60 };

export async function GET(req) {
  const p = new URL(req.url).searchParams, t = p.get('t') || 'us', u = p.get('u') || undefined, e = p.get('e') || undefined;
  try {
    if (t === 'defter') return Response.json({ t, at: Date.now(), data: await optView() }, { headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=120' } });
    const data = t === 'kripto' ? await cryptoOptions(u, e)
      : t === 'bist' ? await bistOptions(u, e)
      : t === 'varant' ? await bistWarrants(u)
      : t === 'vadeli' ? await futures()
      : await usOptions(u, e);
    return Response.json({ t, at: Date.now(), lists: { us: US_UNDERLYINGS, bist: BIST_UNDERLYINGS }, data },
      { headers: { 'Cache-Control': 'public, s-maxage=120, stale-while-revalidate=300' } });
  } catch (err) {
    return Response.json({ t, error: err.message }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }
}
