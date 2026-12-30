import os
import sys;import os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import openpyxl
from openpyxl.styles import Font,PatternFill,Alignment
from data import *
Y=PatternFill('solid',fgColor='FFF2CC');HD=PatternFill('solid',fgColor='2F3536');G=PatternFill('solid',fgColor='E7E6E6')
wb=openpyxl.Workbook()
def head(ws):
    for c in ws[1]:
        c.font=Font(bold=True,color='FFFFFF');c.fill=HD;c.alignment=Alignment(wrap_text=True,vertical='center')
pr=wb.active;pr.title='Цены';pr.append(['Материал / работа','Цена, ₽','Ед.','Основание']);head(pr)
row={}
for k,(p,u,n,src) in P.items():
    pr.append([n,p,u,src]);row[k]=pr.max_row;pr.cell(pr.max_row,2).fill=Y
for k,v,n in [('k_own',3.06,'Коэффициент: собственное производство (×1,8 ×1,7)'),('k_sub',1.8,'Коэффициент: субподряд (металл, камень, стекло, ткани)'),('k_pass',1.0,'Коэффициент: покупное и логистика, без наценки')]:
    pr.append([n,v,'×','владелец / принято']);row[k]=pr.max_row;pr.cell(pr.max_row,2).fill=Y
pr.column_dimensions['A'].width=78;pr.column_dimensions['B'].width=12;pr.column_dimensions['C'].width=8;pr.column_dimensions['D'].width=40
rc=wb.create_sheet('Расчёт');rc.append(['Код','Позиция','Состав себестоимости','Ед.','Кол-во','Цена, ₽','Сумма, ₽']);head(rc)
for l in L:
    for d,k,q,u,p in l['comps']:
        r=rc.max_row+1
        rc.append([l['code'],l['name'],d,u,q,(f"=Цены!$B${row[k]}" if k else p),f"=E{r}*F{r}"])
        if not k:rc.cell(r,6).fill=Y
        rc.cell(r,7).number_format='# ##0'
for c,w in zip('ABCDEFG',[7,36,82,9,10,11,13]):rc.column_dimensions[c].width=w
rc.freeze_panes='A2';rc.auto_filter.ref=f'A1:G{rc.max_row}'
rs=wb.create_sheet('Расценки')
rs.append(['Код','Раздел','Позиция','Статус','Ед.','Объём по заявке','Принятый объём','Себестоимость, ₽','Коэфф.','Цена за ед., ₽','Сумма, ₽','Монтаж, %','Монтаж, ₽','Итого, ₽','Принято мной','Примечание']);head(rs)
rs.row_dimensions[1].height=34
K={3.06:'k_own',1.8:'k_sub',1.0:'k_pass'}
for l in L:
    r=rs.max_row+1
    rs.append([l['code'],l['code'][:2],l['name'],l['status'],l['unit'],l['rfq'],l['qty'],
     f"=SUMIFS(Расчёт!$G:$G,Расчёт!$A:$A,A{r})",f"=Цены!$B${row[K[l['coef']]]}",
     f"=IF(H{r}=0,0,ROUND(IF(G{r}>0,H{r}*I{r}/G{r},H{r}*I{r}),IF(H{r}*I{r}/MAX(G{r},1)>=1000,-2,0)))",
     f"=J{r}*G{r}",l['mont'],f"=ROUND(K{r}*L{r}/100,0)",f"=K{r}+M{r}",'да' if l['assumed'] else '',l['note']])
    for c in (7,9,12):rs.cell(r,c).fill=Y
    for c in (8,10,11,13,14):rs.cell(r,c).number_format='# ##0'
    if l['status']!='База':
        for c in range(1,5):rs.cell(r,c).fill=G
for c,w in zip('ABCDEFGHIJKLMNOP',[7,7,40,9,8,13,11,14,8,13,14,9,12,14,9,90]):rs.column_dimensions[c].width=w
rs.freeze_panes='D2';rs.auto_filter.ref=f'A1:P{rs.max_row}'
LAST=rs.max_row
it=wb.create_sheet('Итог',0)
it['A1']='Объект, адрес объекта: расчёт мебели и столярных изделий';it['A1'].font=Font(bold=True,size=13)
it['A2']='Дата расчёта 30.12.2026. Цены по формуле себестоимость × 1,8 × 1,7 для своего производства; монтаж отдельной строкой'
hdr=['№','Раздел','База, ₽','Монтаж базы, ₽','База с монтажом, ₽','Опции, ₽','Варианты, ₽']
for j,h in enumerate(hdr,1):it.cell(4,j,h)
for c in it[4]:c.font=Font(bold=True,color='FFFFFF');c.fill=HD
for i,(k,n) in enumerate(SEC.items()):
    r=5+i
    it.cell(r,1,k);it.cell(r,2,n)
    it.cell(r,3,f'=SUMIFS(Расценки!$K:$K,Расценки!$B:$B,$A{r},Расценки!$D:$D,"База")')
    it.cell(r,4,f'=SUMIFS(Расценки!$M:$M,Расценки!$B:$B,$A{r},Расценки!$D:$D,"База")')
    it.cell(r,5,f'=C{r}+D{r}')
    it.cell(r,6,f'=SUMIFS(Расценки!$N:$N,Расценки!$B:$B,$A{r},Расценки!$D:$D,"Опция")')
    it.cell(r,7,f'=SUMIFS(Расценки!$N:$N,Расценки!$B:$B,$A{r},Расценки!$D:$D,"Вариант")')
t=15
it.cell(t,2,'ИТОГО')
for j in range(3,8):
    col=openpyxl.utils.get_column_letter(j);it.cell(t,j,f'=SUM({col}5:{col}14)')
for j in range(1,8):it.cell(t,j).font=Font(bold=True)
for r in range(5,16):
    for j in range(3,8):it.cell(r,j).number_format='# ##0'
it['A17']='Внутренний контроль (не для заказчика)';it['A17'].font=Font(bold=True)
it['A18']='Выручка по базе (с монтажом)';it['B18']='=E15'
it['A19']='Себестоимость материалов и работ по базе';it['B19']='=SUMIFS(Расценки!$H:$H,Расценки!$D:$D,"База",Расценки!$G:$G,">0")'
it['A20']='Расходы 22 % от выручки (НДС 5, УСН 2, технолог 5, менеджер 5, производство 5)';it['B20']='=ROUND(B18*0.22,0)'
it['A21']='Прибыль до расходов монтажников';it['B21']='=B18-B19-B20'
it['A22']='Прибыль, % от выручки';it['B22']='=B21/B18';it['B22'].number_format='0.0%'
for r in range(18,22):it.cell(r,2).number_format='# ##0'
it.column_dimensions['A'].width=72;it.column_dimensions['B'].width=38
for c in 'CDEFG':it.column_dimensions[c].width=18
it.cell(4,1).alignment=Alignment(wrap_text=True)
wb.save('Расчёт_Object_бюджет.xlsx' if os.environ.get('BUD') else 'Расчёт_Object.xlsx');print(LAST)
