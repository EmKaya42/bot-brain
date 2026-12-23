import json,sys,urllib.request,concurrent.futures as cf
D=sys.argv[1]; U='AAPL MSFT NVDA AMZN GOOGL META TSLA AVGO BRK-B JPM V MA UNH XOM LLY JNJ PG HD COST WMT NFLX AMD CRM ORCL KO PEP MRK ABBV BAC CVX ADBE CSCO INTC QCOM TXN DIS MCD NKE PLTR UBER ^GSPC ^VIX ^TNX RSP'.split()
def g(s):
    for k in range(3):
        try:
            r=urllib.request.Request(f'https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(s)}?range=5y&interval=1d&events=div,split',headers={'User-Agent':'Mozilla/5.0'})
            b=urllib.request.urlopen(r,timeout=25).read(); json.loads(b)['chart']['result'][0]['timestamp']; open(f'{D}/{s}.json','wb').write(b); return s,len(b)
        except Exception as e: err=str(e)
    return s,err
import urllib.parse
with cf.ThreadPoolExecutor(6) as ex: print([x for x in ex.map(g,U) if not isinstance(x[1],int)] or 'hepsi indi')
