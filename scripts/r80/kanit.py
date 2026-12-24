# Research 80, item 7: gives the daily results of the past-data test to a second, independent program (the offline trading-strategy-auditor plugin) and compares its numbers with ours.
# usage: SCRATCH=<scratchpad> python3 kanit.py <run43 folder with s20gs, s20gsc5 and the random entries s20gsC1…C10> <auditor folder> <out folder>
import os,sys,json,hashlib,subprocess,glob; os.environ.setdefault('SCRATCH','/tmp/claude-0/s/472949100093/scratchpad'); SC=os.environ['SCRATCH']; FR,AUD,OUT=sys.argv[1:4]
sys.path.insert(0,SC+'/r65'); os.chdir(SC+'/r65')
from t66 import *; import combo54 as cb
z=np.load(SC+'/r80_gunler.npz'); day=z['day'].astype(int); mix=z['mix']; bas=z['bas']; os.makedirs(OUT,exist_ok=True); D_=lambda d:str(np.datetime64(int(d),'D'))
def daily(var,k=.7,f=FR):
    os.environ['CURVES']=f'{f}:Pq{var}'; Q={}
    for s,off,t,x in cb.curves():
        i=(t-p.t0)//H4-1; ok=(i>=0)&(i<p.D*6)
        if ok.mean()<.95: continue
        d=(t[ok]-1)//86400000
        for q in np.unique(d): Q.setdefault(int(q),[]).append(np.prod(1+k*x[ok][d==q])-1)
    return np.array([np.mean(Q[q]) for q in day])
ran=np.mean([daily(f's20gsC{i}') for i in range(1,11)],0); base=daily('s20gs'); turn=np.maximum(0,(base-daily('s20gsc5',f='r80'))/5e-4)+.5*.45   # traded dollars a day per dollar of equity: signals from the 5 bp run, basket ~0.45 of its gross
j=IDX['BTC']; m={int(x):i for i,x in enumerate(p.day.astype('datetime64[D]').astype(int))}; btc=np.array([p.r[m[d],j] for d in day])
def csv(name,r,extra=None):
    with open(f'{OUT}/{name}.csv','w') as f:
        f.write('date,net_return'+(',turnover' if extra is not None else '')+'\n')
        for i,d in enumerate(day): f.write(f'{D_(d)},{r[i]!r}'.replace('np.float64(','').replace(')','')+(f',{extra[i]:.6f}' if extra is not None else '')+'\n')
csv('bot',mix,turn); csv('btc',btc); csv('rastgele',ran); anchor=int(day[0])-1
assert (np.diff(day)==1).all(); run='bot-brain-80'; ver='2026-12-24'
nd=json.load(open(SC+'/r80_denemeler.json')) if os.path.exists(SC+'/r80_denemeler.json') else None
json.dump({'schema':'strategy_trial_ledger','schema_version':'1.0','run_id':run,'strategy_version':ver,'history_completeness':'partial','selection_rule':'written pass rule, not the highest result','sharpe_unit':'per_period','periods_per_year':None,'effective_trials':None,'effective_trials_method':None,'holdout':{'access_count':50,'reused':True,'period':{'start':'2023-01-01','end':D_(day[-1])}},
  'trials':[{'trial_id':f't{i}','date':'2026-12-24','params':{'n':i},'selected':i==0,'sharpe':float(x),'discarded_reason':None if i==0 else 'did not pass the written rule'} for i,x in enumerate(nd['sharpe'])]} if nd else {},open(f'{OUT}/denemeler.json','w'))
b_=lambda r:float(np.prod(1+r)-1); e=np.cumprod(1+mix); dd=float((1-e/np.maximum.accumulate(np.r_[1,e])[1:]).max()); sh=float(mix.mean()/mix.std(ddof=1)*365**.5); base_imp=b_(mix)-b_(btc)
sha=lambda f:hashlib.sha256(open(f'{OUT}/{f}','rb').read()).hexdigest(); A=lambda i,f,role:{'id':i,'path':f,'sha256':sha(f),'producer':'bot-brain','producer_version':ver,'role':role,'scope':{'run_id':run}}
ser=lambda i,art,role,**k:{'id':i,'artifact_id':art,'role':role,'value_column':'net_return','currency':'USD','flow_treatment':'none','basis':'net','total_return':True,'initial_capital':1000,'start_date':D_(anchor),**k}
pre=lambda *k:{x:{'fixed_before_testing':True,'source_artifact':None,'note':'hipotez80.md'} for x in k}
M={'schema':'trading_strategy_audit_manifest','schema_version':'1.0','run_id':run,'requested_mode':'standard_audit','as_of':'2026-12-24','calendar':{'kind':'all_days'},
 'claim':{'strategy':{'name':'0.7 x SHORT signals + 0.5 x strong/weak basket','version':ver},'ticket_id':None,'goal':'return','claim_scope':'standalone','primary_metric':{'name':'sharpe','direction':'higher_is_better'},'comparator_series_id':'btc','benchmark':'BTC buy and hold on the same days','units':{'return_unit':'decimal','currency':'USD'},
  'period':{'start':D_(anchor),'end':D_(day[-1])},'universe':{'kind':'point_in_time_panel','name':'60 most traded USDT perpetuals of the month before, delisted ones included','justification':None},'trading_clock':{'timezone':'UTC','observation_time':'candle close','decision_time':'candle close','execution':'other','execution_lag_sessions':0},
  'costs':{'basis':'net','description':'taker 5 bp, maker 2 bp, slippage 3 bp, funding','commission_bps':5,'slippage_bps':3},'risk_limits':{'max_drawdown':.25},'decision_inputs':['candles','volume','funding','taker flow','open interest'],'has_ml_component':False,'selection_adjusted':False,'rule_frozen':True,
  'decision_criteria':{'min_worthwhile_improvement':.5,'confidence_level':.90,'resamples':5000,'seed':80,'stop_rules':[],'min_dsr':.95},'required_checks':['A5','A6','A9'],'provenance':pre('primary_metric','comparator_series_id','min_worthwhile_improvement','risk_limits','stress_windows','stop_rules'),
  'reported_metrics':[{'metric':'total_return','value':round(b_(mix),4),'decimals':4,'source_artifact':None,'convention':{'basis':'nav_end_over_anchor','period':'claim_period'}},{'metric':'max_drawdown','value':round(dd,4),'decimals':4,'source_artifact':None,'convention':{'basis':'nav_peak_to_trough','peak_includes_anchor':True}},{'metric':'sharpe','value':round(sh,3),'decimals':3,'source_artifact':None,'convention':{'periods_per_year':365,'risk_free':'zero','stdev':'sample'}}]},
 'artifacts':[A('bot','bot.csv','series_csv'),A('btc','btc.csv','series_csv'),A('rastgele','rastgele.csv','series_csv')]+([A('denemeler','denemeler.json','trial_ledger')] if nd else []),
 'series':[ser('bot','bot','strategy'),ser('btc','btc','benchmark'),ser('rastgele','rastgele','exposure_matched_control',fitted_with_hindsight=False)],'trial_history':{'artifact_id':'denemeler'} if nd else None,'fills':None,'episodes':None,'distributions':None,'full_audit_evidence':None,'upstream_evidence':[],
 'stress_windows':[]}
w=lambda i,l,a,b:M['stress_windows'].append({'id':i,'label':l,'start':a,'end':b})
for i,l,a,b in (('crash21','May 2021 crash','2021-05-01','2021-05-31'),('luna22','Luna','2022-05-01','2022-05-31'),('ftx22','FTX','2022-11-01','2022-11-30'),('aug24','August 2024','2024-08-01','2024-08-31'),('oct25','October 2025','2025-10-01','2025-10-31')):
    if sum(np.datetime64(a)<=np.datetime64(int(d),'D')<=np.datetime64(b) for d in day)>=5: w(i,l,a,b)
json.dump(M,open(f'{OUT}/manifest.json','w'),indent=1); print(f'bizim hesap: toplam {b_(mix)*100:+.2f}% düşüş %{dd*100:.2f} Sharpe {sh:.3f} · {len(day)} gün · BTC toplam {b_(btc)*100:+.1f}% · rastgele SHORT toplam {b_(ran)*100:+.1f}% · günlük devir ort {turn.mean():.2f}')
r=subprocess.run([sys.executable,'-E','-s',AUD+'/scripts/audit.py','--manifest',f'{OUT}/manifest.json','--output-dir',f'{OUT}/rapor'],capture_output=True,text=True); print(r.stdout[-600:],r.stderr[-1500:],'çıkış',r.returncode)
