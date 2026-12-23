// OKX daily candles (UTC days) of every live crypto USDT swap, up to 1,440 days: bt/okxd/<COIN>.json [[t,o,h,l,c,quoteVol]]
import fs from 'fs';
const out=(process.env.SCRATCH || '/tmp/claude-0/s/472949100093/scratchpad')+'/bt/okxd', sleep=ms=>new Promise(r=>setTimeout(r,ms));
const get=async u=>{ for(let i=0;i<6;i++){ try{ const r=await fetch('https://www.okx.com'+u), j=await r.json(); if(j.code==='0') return j.data; }catch{} await sleep(1000*(i+1)); } throw new Error(u); };
const ins=(await get('/api/v5/public/instruments?instType=SWAP')).filter(x=>x.settleCcy==='USDT'&&x.state==='live'&&x.instCategory==='1'&&x.instId.endsWith('-USDT-SWAP')).map(x=>x.instId.replace('-USDT-SWAP',''));
console.log(ins.length,'coin'); let n=0;
const one=async c=>{ let all=[],after=''; for(let i=0;i<5;i++){ const d=await get(`/api/v5/market/candles?instId=${c}-USDT-SWAP&bar=1Dutc&limit=300${after?`&after=${after}`:''}`); if(!d.length) break; all.push(...d.map(r=>[+r[0],+r[1],+r[2],+r[3],+r[4],+r[7],+r[8]])); after=d[d.length-1][0]; n++; if(d.length<300) break; await sleep(300); }
  all.sort((a,b)=>a[0]-b[0]); fs.writeFileSync(`${out}/${c}.json`,JSON.stringify(all)); };
for(let i=0;i<ins.length;i+=6){ const t=Date.now(); await Promise.all(ins.slice(i,i+6).map(one)); const w=400-(Date.now()-t); if(w>0) await sleep(w); }
console.log('istek',n);
