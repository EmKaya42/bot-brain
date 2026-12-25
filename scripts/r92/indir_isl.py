# every option trade of OKX, one small file a day (public download area, 1 Jan 2023 – 24 Dec 2026)
import sys, os, subprocess, datetime as D
from concurrent.futures import ThreadPoolExecutor
O = sys.argv[1]; os.makedirs(O, exist_ok=True); a, b = D.date(2023, 1, 1), D.date(2026, 12, 24)
def one(d):
    p = f'{O}/{d}.zip'
    if os.path.exists(p) and os.path.getsize(p) > 1000: return d, 'var'
    for k in range(5):
        r = subprocess.run(['curl', '-s', '--max-time', '90', '-o', p, '-w', '%{http_code}', f'https://www.okx.com/cdn/okex/traderecords/trades/daily/{d:%Y%m%d}/alloption-trades-{d}.zip'], capture_output=True, text=True).stdout.strip()
        if r == '200': return d, 'yeni'
        if r == '404': os.path.exists(p) and os.remove(p); return d, 'yok'
    return d, 'hata ' + r
with ThreadPoolExecutor(6) as ex: R = list(ex.map(one, [a + D.timedelta(days=i) for i in range((b - a).days + 1)]))
import collections; print(collections.Counter(x for _, x in R)); print('olmayan', [str(d) for d, x in R if x not in ('var', 'yeni')][:40])
