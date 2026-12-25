# all option trades → one table per coin (coin-margined "USD" family): time, expiry, strike, type (+1 call), side (+1 taker bought = at the ask), price in coin, contracts
import sys, glob, zipfile, datetime as D, numpy as np, collections
from concurrent.futures import ProcessPoolExecutor
O = sys.argv[1]; UTC = D.timezone.utc; EX = {}
def ex(e):
    if e not in EX: EX[e] = int(D.datetime.strptime('20' + e + '08', '%Y%m%d%H').replace(tzinfo=UTC).timestamp() * 1000)
    return EX[e]
def one(p):
    try:
        with zipfile.ZipFile(p) as z: L = z.read(z.namelist()[0]).decode('utf8', 'replace').split('\n')
    except Exception as e: return p[-14:-4], str(e), None, None
    h = L[0].strip().split(','); assert h[:6] == ['instrument_name', 'trade_id', 'side', 'price', 'size', 'created_time'], (p, h); out = {'BTC': [], 'ETH': []}; other = 0
    for l in L[1:]:
        r = l.strip().split(',')
        if len(r) < 6: continue
        n = r[0].split('-')
        if len(n) != 5 or n[1] != 'USD' or n[0] not in out: other += 1; continue
        out[n[0]].append((int(r[5]), ex(n[2]), float(n[3]), 1 if n[4] == 'C' else -1, 1 if r[2].lower() == 'buy' else -1, float(r[3]), float(r[4])))
    return p[-14:-4], other, *(np.array(out[c]) if out[c] else np.zeros((0, 7)) for c in ('BTC', 'ETH'))
if __name__ == '__main__':
    F = sorted(glob.glob(f'{O}/isl/20*.zip'))
    with ProcessPoolExecutor(4) as x: R = list(x.map(one, F, chunksize=8))
    bad = [r[:2] for r in R if r[2] is None]; print(len(F), 'dosya · bozuk', bad)
    for j, c in ((2, 'BTC'), (3, 'ETH')):
        A = np.concatenate([r[j] for r in R if r[2] is not None]); A = A[np.argsort(A[:, 0], kind='stable')]; np.savez(f'{O}/isl_{c}.npz', a=A); d = (A[:, 0] // 864e5).astype(int); n = collections.Counter(d.tolist()); q = collections.Counter((np.array(list(n)).astype('datetime64[D]').astype('datetime64[Y]')).astype(str).tolist())
        print(c, len(A), 'işlem ·', D.datetime.fromtimestamp(A[0, 0] / 1000, UTC), '…', D.datetime.fromtimestamp(A[-1, 0] / 1000, UTC), '· işlem olan gün', dict(q), '· günde ortanca', {y: int(np.median([v for k, v in n.items() if str(np.datetime64(k, 'D'))[:4] == y])) for y in q}, '· 08:00’den sonra işlem', int((A[:, 0] > A[:, 1]).sum()), flush=True)
