import sys
import os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import openpyxl
from collections import defaultdict
from data import SEC
R=os.environ.get('KP_ROOT','.')+'/w/'
wb=openpyxl.load_workbook(R+'rc/Расчёт_Object.xlsx',data_only=True)
rows=[r[:16] for r in wb['Расценки'].iter_rows(min_row=2,values_only=True) if r[0]]
comps=defaultdict(list)
for c in wb['Расчёт'].iter_rows(min_row=2,values_only=True):
    if c[0]:comps[c[0]].append(c)
n=lambda x:f"{round(x):,}".replace(',',' ')
q=lambda x:f"{x:g}".replace('.',',')
base=[r for r in rows if r[3]=='База']
Cb=sum(r[7] for r in base);Pb=sum(r[10] for r in base);Mb=sum(r[12] for r in base)
Co=sum(r[7] for r in rows if r[3]=='Опция');Cv=sum(r[7] for r in rows if r[3]=='Вариант')
Po=sum(r[10] for r in rows if r[3]=='Опция');Pv=sum(r[10] for r in rows if r[3]=='Вариант')
price=Pb+Mb
MC=0.05*Pb
Call=Cb+MC
exp=0.22*price
prof1=price-Call-exp
prof2=prof1
css='''@page{size:1280px 800px;margin:0}*{box-sizing:border-box;margin:0;padding:0}body{font-family:Inter,Arial,sans-serif;color:#222;font-size:14px}
.pg{width:1280px;height:800px;padding:44px 56px 52px;position:relative;page-break-after:always;overflow:hidden;background:#fff}
h1{font-size:30px;font-weight:600}h2{font-size:22px;font-weight:600;margin-bottom:4px}.sb{color:#666;font-size:13px;margin-bottom:16px}
table{width:100%;border-collapse:collapse}th{font-size:11px;text-transform:uppercase;letter-spacing:.8px;color:#666;text-align:right;padding:6px 8px;border-bottom:2px solid #222}th:first-child,td:first-child{text-align:left}
td{padding:5px 8px;border-bottom:1px solid #e3e3e3;text-align:right;font-size:13px}td.l{text-align:left}
tr.h td{background:#f1efee;font-weight:600;border-bottom:1px solid #999}tr.c td{color:#555;font-size:12px;padding:3px 8px 3px 26px;border-bottom:1px dotted #ddd}tr.c td:not(:first-child){padding-left:8px}
tr.t td{font-weight:700;border-top:2px solid #222;background:#f7f7f7}
.f{position:absolute;left:56px;right:56px;bottom:20px;font-size:11px;color:#888;display:flex;justify-content:space-between}
.k{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin:14px 0}.k div{border:1px solid #ccc;border-radius:10px;padding:14px 16px}.k b{display:block;font-size:21px;white-space:nowrap;margin-top:4px}.k span{font-size:11px;color:#666;text-transform:uppercase;letter-spacing:.8px}
.st{font-size:10px;border:1px solid #999;border-radius:8px;padding:1px 6px;margin-left:6px;color:#555}.g{color:#0a7a3b}.r{color:#a01a30}'''
pages=[]
def foot(i,t):return f'<div class="f"><span>Объект · себестоимость · внутренний документ</span><span>{i} / {t}</span></div>'
# p1
sec_rows=''
tc=tp=tm=tmc=0
for z in SEC:
    rs=[r for r in base if r[1]==z]
    if not rs:continue
    c=sum(r[7] for r in rs);p=sum(r[10] for r in rs);m=sum(r[12] for r in rs)
    mc=0.05*p;tc+=c;tp+=p;tm+=m;tmc+=mc
    sec_rows+=f'<tr><td class="l">{z} · {SEC[z]}</td><td>{n(c)}</td><td>{n(mc)}</td><td>{n(c+mc)}</td><td>{n(p+m)}</td><td>{((p+m)/(c+mc)):.2f}</td></tr>'.replace('.',',') if False else f'<tr><td class="l">{z} · {SEC[z]}</td><td>{n(c)}</td><td>{n(mc)}</td><td>{n(c+mc)}</td><td>{n(p+m)}</td><td>'+f'{(p+m)/(c+mc):.2f}'.replace('.',',')+'</td></tr>'
sec_rows+='<tr class="t"><td class="l">Итого база</td><td>'+n(tc)+'</td><td>'+n(tmc)+'</td><td>'+n(tc+tmc)+'</td><td>'+n(tp+tm)+'</td><td>'+f'{(tp+tm)/(tc+tmc):.2f}'.replace('.',',')+'</td></tr>'
p1=f'''<h1>Объект: себестоимость и прибыль</h1><div class="sb">адрес объекта · база по заявке · дата расчёта 30.12.2026</div>
<div class="k"><div><span>Цена с монтажом и доставкой</span><b>{n(price)} ₽</b></div><div><span>Себестоимость с монтажом</span><b>{n(Call)} ₽</b></div><div><span>Расходы 22 % от цены</span><b>{n(exp)} ₽</b></div><div><span>Чистая прибыль</span><b class="g">{n(prof1)} ₽ · {prof1/price*100:.1f} %</b></div></div>
<table><tr><th>Раздел</th><th>Материалы и работа, ₽</th><th>Монтажники 5 %, ₽</th><th>Себестоимость итого, ₽</th><th>Цена с монтажом, ₽</th><th>Цена / себест.</th></tr>{sec_rows}</table>
<table style="margin-top:18px;width:62%"><tr><th>Расчёт прибыли</th><th>₽</th><th>% от цены</th></tr>
<tr><td class="l">Цена с монтажом и доставкой</td><td>{n(price)}</td><td>100,0</td></tr>
<tr><td class="l">Материалы, работа, обмер, доставка</td><td>−{n(Cb)}</td><td>{Cb/price*100:.1f}</td></tr>
<tr><td class="l">Монтажники: 5 % от цены изделий {n(Pb)} ₽</td><td>−{n(MC)}</td><td>{MC/price*100:.1f}</td></tr>
<tr class="t"><td class="l">Себестоимость итого</td><td>−{n(Call)}</td><td>{Call/price*100:.1f}</td></tr>
<tr><td class="l">Расходы 22 % (НДС 5, УСН 2, технолог 5, менеджер 5, производство 5)</td><td>−{n(exp)}</td><td>22,0</td></tr>
<tr class="t"><td class="l">Чистая прибыль</td><td>{n(prof1)}</td><td>{prof1/price*100:.1f}</td></tr></table>
<div class="sb" style="margin-top:12px">Монтаж в цене клиента: {n(Mb)} ₽ (10 %, потолок 15 %). Затраты на монтажников приняты 5 % от цены изделий, как в расчёте «События». Опции: себестоимость {n(Co)} ₽, цена {n(Po)} ₽. Варианты замены: себестоимость {n(Cv)} ₽, цена {n(Pv)} ₽, с базой не суммируются.</div>'''
pages.append(p1)
# детальные страницы
def block(r):
    code,sec,name,st,unit,rfq,qty,cost,k,up,sm,mp,mm,tt,asm,note=r
    out=f'<tr class="h"><td class="l">{code} · {name}{" *" if asm else ""}<span class="st">{st}</span></td><td>{(q(qty)+" "+unit) if qty else "–"}</td><td></td><td>{n(cost)}</td><td>×{q(k)}</td><td>{n(sm)}</td></tr>'
    for c in comps[code]:
        out+=f'<tr class="c"><td class="l">{c[2]}</td><td>{q(c[4])} {c[3]}</td><td>{n(c[5])}</td><td>{n(c[6])}</td><td></td><td></td></tr>'
    return out,2+len(comps[code])
head='<table><tr><th>Позиция / состав себестоимости</th><th>Объём</th><th>Цена за ед., ₽</th><th>Себестоимость, ₽</th><th>Коэфф.</th><th>Цена, ₽</th></tr>'
body=[];cur='';cnt=0;title=''
LIM=31
def flush():
    global cur,cnt
    if cur:body.append((title,cur));cur='';cnt=0
for z in SEC:
    rs=[r for r in rows if r[1]==z]
    for r in rs:
        b,h=block(r)
        if cnt+h>LIM:
            flush()
        cur+=b;cnt+=h
        title=f'Раздел {z}. {SEC[z]}'
    # раздел заканчивается — сбрасываем, чтобы разделы не смешивались
    flush()
T=len(body)+1
pg=[f'<section class="pg">{p1}{foot(1,T)}</section>']
for i,(t,b) in enumerate(body):
    pg.append(f'<section class="pg"><h2>{t}</h2><div class="sb">Состав себестоимости по позициям. Цена = себестоимость × коэффициент (свои изделия 3,06; подрядчик и покупное 1,8; логистика 1,0). * — размеры или цена приняты нами</div>{head}{b}</table>{foot(i+2,T)}</section>')
open(R+'cost.html','w').write(f'<!doctype html><meta charset=utf-8><style>{css}</style>'+''.join(pg))
print(T,n(Cb),n(price),n(exp),n(prof1),f'{prof1/price*100:.1f}',n(prof2),f'{prof2/price*100:.1f}')
