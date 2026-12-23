// OKX per-contract daily statistics (UTC days, back to 2023-01-14) -> <kind>/<COIN>.json; limits are per IP + instrument: each worker keeps 410 ms between two calls for its own coin
import fs from 'node:fs';
const [kind,workers='3',order='fwd']=process.argv.slice(2); const sleep=t=>new Promise(r=>setTimeout(r,t)); let bad=0,slow=0;
const P={okxtk:'taker-volume-contract?unit=2',okxls:'contracts/long-short-account-ratio-contract?',okxlp:'contracts/long-short-position-ratio-contract-top-trader?',okxoi:'contracts/open-interest-history?'}[kind];
const J=async u=>{for(let i=0;i<8;i++){try{const r=await fetch(u);const j=await r.json();if(j.code==='0')return j.data;if(j.code==='50011'||r.status===429){slow++;await sleep(1500*(i+1));continue;}bad++;return null;}catch(e){await sleep(800*(i+1));}}bad++;return null;};
fs.mkdirSync(kind,{recursive:true}); let coins=JSON.parse(fs.readFileSync('coins.json')); if(order==='rev')coins.reverse(); let i=0,k=0; const t0=Date.now();
async function one(c){ let all=[],end=''; for(let p=0;p<16;p++){ const s=Date.now(); const d=await J(`https://www.okx.com/api/v5/rubik/stat/${P}&instId=${c}-USDT-SWAP&period=1Dutc&limit=100${end?`&end=${end}`:''}`.replace('?&','?')); await sleep(Math.max(0,410-(Date.now()-s))); if(!d||!d.length)break; all=all.concat(d.map(x=>x.map(Number))); end=d.at(-1)[0]; if(d.length<100)break; }
 fs.writeFileSync(`${kind}/${c}.json`,JSON.stringify(all.sort((a,b)=>a[0]-b[0]))); if(++k%40===0)console.log(kind,k,c,all.length,((Date.now()-t0)/60000).toFixed(1)+' dk','hata',bad,'bekletildi',slow); }
await Promise.all([...Array(+workers)].map(async()=>{while(i<coins.length){const c=coins[i++];if(!fs.existsSync(`${kind}/${c}.json`))await one(c);}}));
console.log(kind,'bitti',k,'hata',bad,'bekletildi',slow,((Date.now()-t0)/60000).toFixed(1)+' dk');
