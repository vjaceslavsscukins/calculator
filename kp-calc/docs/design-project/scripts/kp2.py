import sys,base64,io,os
BUD=bool(os.environ.get('BUD'))
import os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import openpyxl
from PIL import Image
from data import SEC
R=os.environ.get('KP_ROOT','.')+'/'
wb=openpyxl.load_workbook(R+('w/rcb/Расчёт_Object_бюджет.xlsx' if BUD else 'w/rc/Расчёт_Object.xlsx'),data_only=True)
rows=[r for r in wb['Расценки'].iter_rows(min_row=2,values_only=True) if r[0]]
_it=list(wb['Итог'].iter_rows(min_row=5,max_row=30,values_only=True))
secrow={r[0]:r for r in _it if r[0] and r[1]}
tot=[r for r in _it if r[1]=='ИТОГО'][0]
STONE={'01.06','02.04','05.05'}
n=lambda x:f"{round(x):,}".replace(',',' ')
rub=lambda x:n(x)+' ₽'
def img(path,maxw=1100,q=84):
    im=Image.open(path)
    if im.mode=='RGBA':
        buf=io.BytesIO();im.save(buf,'PNG');return 'data:image/png;base64,'+base64.b64encode(buf.getvalue()).decode()
    im=im.convert('RGB')
    if im.width>maxw:im=im.resize((maxw,int(im.height*maxw/im.width)))
    buf=io.BytesIO();im.save(buf,'JPEG',quality=q);return 'data:image/jpeg;base64,'+base64.b64encode(buf.getvalue()).decode()
CR=R+'crops/';MB=R+'mb/img/'
logo=img(MB+'logo.png')
css=open(R+'w/base.css').read()+'''
.pg{padding:0;font-weight:300}
.in{position:absolute;inset:0;padding:30px 56px 60px}
.hd{display:flex;justify-content:space-between;align-items:center;height:40px}
.hd img{height:38px}.hd .tag{font-size:11px;letter-spacing:2px;color:#9aa3a3;text-transform:uppercase}
h2.t{font-size:34px;font-weight:300;margin-top:22px;letter-spacing:-.3px;line-height:1.1}
.sb{font-size:13.5px;color:#b9c0c0;margin-top:6px}
.foot{left:56px;right:56px}
.card{border:1px solid #566061;border-radius:20px;background:rgba(255,255,255,.015)}
.red{background:#7a1a30;border-color:#7a1a30}
.lbl{font-size:10.5px;letter-spacing:1.6px;text-transform:uppercase;color:#aab2b2}
.red .lbl{color:#e6c2cb}
/* таблица зоны */
.tc{margin-top:16px;padding:16px 24px 8px}
.th,.tr{display:grid;grid-template-columns:1fr 118px 126px 136px 108px;gap:8px;align-items:center}
.th{font-size:10.5px;letter-spacing:1.4px;text-transform:uppercase;color:#aab2b2;padding-bottom:8px}
.th span:not(:first-child),.tr span:not(:first-child){text-align:right}
.tr{padding:7.5px 0;font-size:15px;border-top:1px solid #444d4e}
.tr.o{color:#c4cbcb}.tr .nm{display:flex;gap:10px;align-items:center}.tr .nm i{font-style:normal;color:#cfd5d5;font-size:12px;width:38px;flex:none}
.bd{font-size:9px;letter-spacing:1.2px;text-transform:uppercase;padding:2px 7px;border-radius:9px;border:1px solid #6a7475;color:#b9c0c0;margin-left:2px}
.bd.b{background:#7a1a30;border-color:#7a1a30;color:#fff}
.sm{font-weight:600;color:#fff}.mt{color:#8d9696}
.two2{display:flex;gap:18px;margin-top:16px}
.dcard{flex:1.12;padding:20px 26px;min-height:0}
.dcard p{font-size:13.2px;line-height:1.55;color:#d4d9d9;margin-top:8px}
.tot{flex:1;padding:20px 26px;display:flex;flex-direction:column;justify-content:space-between}
.tot .big{font-size:42px;font-weight:300;letter-spacing:-.5px;margin-top:6px}
.tot .mini{font-size:12.5px;color:#f0d6dc;line-height:1.6}
/* картинки зоны */
.gal{position:absolute;left:56px;right:56px;top:150px;bottom:58px;display:grid;gap:12px}
.gal.g4{grid-template-columns:1.35fr 1fr 1fr;grid-template-rows:1fr 1fr;grid-template-areas:"a b c" "a d d"}
.gal.g3{grid-template-columns:1.5fr 1fr;grid-template-rows:1fr 1fr;grid-template-areas:"a b" "a c"}
.ph{position:relative;border-radius:16px;overflow:hidden;min-height:0;min-width:0}
.ph img{width:100%;height:100%;object-fit:cover;display:block}
.ph.w{background:#fff}.ph.w img{object-fit:contain}
.ph .cp{position:absolute;left:10px;bottom:9px;font-size:10.5px;letter-spacing:.6px;background:rgba(30,35,36,.78);color:#e8ecec;padding:3px 9px;border-radius:9px}
.ph.w .cp{background:rgba(47,53,54,.85)}
/* оглавление и прочее */
.toc{display:flex;gap:22px;margin-top:22px}.toc .card{flex:1;padding:24px 28px}
.toc table{width:100%;border-collapse:collapse;font-size:15.5px;margin:0}.toc th{font-size:10.5px;letter-spacing:1.3px;text-transform:uppercase;color:#aab2b2;text-align:left;padding:0 6px 8px;font-weight:400}.toc td{padding:9px 6px;border-top:1px solid #444d4e}.toc td.n{color:#cfd5d5;width:36px}.toc td.s{color:#aab2b2}.toc td.p{text-align:right;color:#aab2b2;width:40px}.toc tr.h td{font-weight:500;color:#fff;border-top:1px solid #6a7475;padding-top:8px}
.kpi{display:grid;gap:12px}.kpi .card{padding:26px 24px}.kpi .v{white-space:nowrap;font-size:38px;font-weight:300;letter-spacing:-.5px}.kpi .s{font-size:13px;color:#aab2b2;margin-top:4px;line-height:1.35}.kpi .red .s{color:#e6c2cb}
.tx h4{font-size:16px;font-weight:600;color:#fff;margin-top:12px}.tx h4:first-child{margin-top:0}.tx p{font-size:14.5px;line-height:1.55;color:#c9d0d0;margin-top:3px}
ul.l{list-style:none;font-size:14.5px;line-height:1.5;color:#d4d9d9}ul.l li{padding:7px 0 7px 14px;position:relative;border-top:1px solid #444d4e}ul.l li:first-child{border-top:0}ul.l li:before{content:'';position:absolute;left:0;top:12px;width:5px;height:5px;border-radius:3px;background:#cfd5d5}
.fl{display:flex;justify-content:space-between;font-size:17px;padding:13px 0;border-top:1px solid #444d4e}.fl:first-of-type{border-top:0}.fl b{font-weight:600}.fl.t{border-top:2px solid #6a7475;font-weight:600}
'''
def head(tag=''):return f'<div class="hd"><img src="{logo}"><span class="tag">{tag}</span></div>'
pages=[];ids=[]
def add(pid,html,cls=''):
    pages.append((pid,html,cls))
# ---------- зоны
Z={
'01':dict(t='Основная кухня',sheet='ТЗ-28',sub='Комплектация и стоимость по спецификации ТЗ-28',
 imgs=[('r_kitchen','Визуализация 10','r'),('k_3d','ТЗ-28 · 3D-вид','w'),('k_elev','ТЗ-28 · виды и разрезы','w'),('k_expl','ТЗ-28 · состав','w')],
 desc='Корпуса и фасады: МДФ 16 мм со шпоном дуба, морилка Renner Spice (Cennella / Grano Saracello), матовый лак; гибкий МДФ 8+8 мм на радиусах; массив дуба 30 мм; влагостойкая фанера 18 мм. Металл: нержавеющая полоса 50×1 мм, лист RAL 9005. Стекло 4 мм. Подсветка 8,8 м. Приборы и сантехника не входят; граница с соседними стеллажами отмечена на схеме. Камень Brown Grace вынесен в приложение А.'),
'02':dict(t='Шеф-стол и кожух вытяжки',sheet='ТЗ-30, ТЗ-31',sub='Комплектация и стоимость по спецификациям ТЗ-30 и ТЗ-31',
 imgs=[('r_chef_top','Визуализация 11','r'),('ch_3d1','ТЗ-30 · столешница','w'),('hd_3d','ТЗ-31 · вытяжка','w'),('ch_plan','ТЗ-30 · план столешницы и каркаса','w')],
 desc='Основание и облицовка: МДФ 16 мм и гибкий МДФ 8+8 мм со шпоном дуба, фанера 20 мм. Каркас стола из трубы 40×20 мм и листа 1 мм, покрытие RAL 8028 с матовым лаком. Раздвижной механизм столешницы для доступа к гриль-очагу, расчётную нагрузку подтвердим. Кожух вытяжки: латунь 1 мм (12,5 м²) на каркасе из трубы. Гриль и вентиляция поставляются отдельно. Камень Calacatta вынесен в приложение А.'),
'03':dict(t='Потолок, панели и колонны',sheet='ТЗ-29',sub='Комплектация и стоимость по спецификации ТЗ-29',
 imgs=[('ce_ren','Визуализация 7','r'),('ce_3d','ТЗ-29 · 3D-виды','r'),('ce_plan','ТЗ-29 · план и развёртка','w')],
 desc='Единый комплект по семи листам ТЗ-29: потолочные короба МДФ 16 и 30 мм (шпон дуба, шпон Блэк Офрам), гнутые элементы из МДФ 8 и 8+8 мм, вертикальные облицовки и стойки. Подсистема из трубы 40×20 мм (13,3 м), закладные и подвесы, скрытые крепления, ревизионный доступ. Подсветка 44,8 м. Сборка на объекте. Альтернатива из огнестойких панелей — вариант 03.07.'),
'04':dict(t='Стеллажи и входной гардероб',sheet='Визуализации',sub='Рабочих чертежей нет, размеры приняты по визуализациям и плану',
 imgs=[('r_lounge','Визуализация 12','r'),('r_shelfR','Широкий стеллаж у камина','r'),('r_shelfL','Стеллаж между окнами','r')],
 desc='Открытые полки со шпоном дуба, задниками, металлическим креплением и нижним хранением, подсветка под каждой полкой. Принято: 6 узких секций 850×320×3000 мм и 1 широкая 2400×320×3000 мм. Низкие модули и банкетки — 8 пог. м. Гардероб помещения 1/6 в трёх взаимоисключающих вариантах (открытый, закрытый, комбинированный), в базу они не входят.'),
'05':dict(t='Детская кухня и игровая стена',sheet='ТЗ-33, ТЗ-34',sub='Комплектация и стоимость по спецификациям ТЗ-33 и ТЗ-34',
 imgs=[('r_kids1','Визуализация 15','r'),('kd_3d','ТЗ-34 · 3D-вид','w'),('pg_3d','ТЗ-33 · 3D-виды','w'),('pg_ren','ТЗ-33 · игровая панель','r')],
 desc='Детская кухня: МДФ 10, 18 и 30 мм со шпоном дуба, фанера 12 мм, брус дуба 20×20 мм (37,6 м) и 10×10 мм (10 м), 8 деревянных кнопок и 2 чёрные скобы. Складная фурнитура Omega 908 мм, 4 комплекта. Роспись панелей 5,1 м². Игровая панель ТЗ-33: покупные детали Masterkidz выделены, мягкая часть из ППУ 200 мм и ткани Allure 02. Подсветка 11,5 м. Камень Brown Grace вынесен в приложение А.'),
'06':dict(t='Подиум и ограждение',sheet='АИ 10.1, 10.2, 11, 16.2',sub='Подиум и лестница выполнены, предлагаем верх из дуба, кромку, ограждение и поручень',
 imgs=[('r_chef_top','Паркет у шеф-стола','r'),('po_plan','АИ 10.1 · план полов, массив дуба','w'),('r_hall','Визуализация 6','r')],
 desc='Верх подиума: массив дуба 20 мм, морилка Renner Spice, матовый лак, 18,67 м² по помещениям 4,42 + 7,34 + 6,92 (разница 0,01 м² допустима). Основание подиума и лестница уже выполнены и в предложение не входят. 06.02 — только дубовая кромка, радиусы и примыкания, вертикальная облицовка не входит; доступ к отоплению сохраняется. Ограждение 4 пог. м (металл, высота 1,0 м) и дубовый поручень включены в базу, длину и крепление к монолиту подтверждаем по обмеру.'),
'07':dict(t='Камин и декоративная композиция',sheet='ТЗ-32, ТЗ-35',sub='Один вариант: паровой очаг в гостевой зоне, жаровня шеф-повара остаётся',
 imgs=[('r_seat','Визуализация 13','r'),('fp_3d','ТЗ-32 · 3D-вид','w'),('fp_plan','ТЗ-32 · план','w'),('tr_ph','ТЗ-35 · стволы и светильники','r')],
 desc='Паровой очаг (ориентир AirTone Vepo Round 500) без дровяной топки, дымохода и их подсистем. Каркас и обшивку экрана выполняют строители. Сохраняем облицовку: нержавеющая сталь зеркальная 1 мм (4,8 м²), G2 (1,3 м²), сталь 2 мм с грунтом ГФ-021 (1,8 м²). 07.05 — доплата к 07.01–07.03 за посадочный узел и сервисный люк. Прибор, подключение и пуск не входят. 07.04 — полная альтернатива вместо 07.01–07.03 и 07.05. Стволы ТЗ-35: натуральный ствол Ø360 мм, 11,51 пог. м; световые модули — опция до согласования.'),
'08':dict(t='Внутреннее стекло, зеркало и металл',sheet='АИ 7.5, ТЗ-68, ТЗ-69',sub='Дополнительные предложения для сравнения, в базу не входят',
 imgs=[('gl_part','АИ 7.5 · перегородки В-1, В-2','w'),('hn_ren','ТЗ-68 · ручка','r'),('nv_ren','ТЗ-69 · навигация','r')],
 desc='Перегородка В-1 (2725×6920 мм) с импостами RAL 9005 и дверь Д-2 900×2145 мм. Зеркало санузла 1/5 с подсветкой. Индивидуальная ручка ТЗ-68: труба Ø30 мм, 8,9 пог. м, покраска и матовый лак. Навигация ТЗ-69: нержавеющая сталь 1 мм, окраска под латунь. Входная решётка 2,15 м². Наружные окна и остекление периметра исключены.'),
'10':dict(t='Обмер, документация и логистика',sheet='—',sub='Услуги к основной поставке',imgs=None,
 desc='Контрольный обмер (36 700 ₽) зачитывается в счёт заказа. Рабочие чертежи и образцы выделены отдельной строкой 10.06: чертежи входят в цену изделий, а в строке — образцы материалов и отделок. Доставка одной фурой Краснодар — Москва. Разгрузка и подъём вручную. Доплаты за дополнительные рейсы и подъём считаем отдельно по факту.')
}
def seclab(z):
    return "Приложение Б" if z=="08" else "Раздел "+z
def gal(z):
    d=Z[z];k='g4' if len(d['imgs'])==4 else 'g3'
    cells=''
    for i,(c,cap,kind) in enumerate(d['imgs']):
        a='abcd'[i]
        cells+=f'<div class="ph{" w" if kind=="w" else ""}" style="grid-area:{a}"><img src="{img(CR+c+".jpg")}"><span class="cp">{cap}</span></div>'
    return f'<div class="in">{head(seclab(z))}<h2 class="t">{d["t"]}</h2><div class="sb">Вырезки из проекта: {d["sheet"]}</div></div><div class="gal {k}">{cells}</div>'
def tab(z):
    d=Z[z];sr=secrow[z]
    rs=[r for r in rows if r[1]==z and r[0] not in STONE]
    body=''
    for r in rs:
        code,_,name,st,unit,rfq,q,cost,k,up,sm,mp,mm,tt,asm,note=r[:16]
        qs=(f"{q:g}".replace('.',',')+' '+unit) if q else '–'
        if not cost and not up:ups,sms,mms='не изготавливаем','–','–';qs='–'
        else:
            ups=n(up)+' ₽';sms=(n(sm)+' ₽') if q else 'ставка';mms=(n(mm)+' ₽') if mm else '–'
        cls='tr'+(' o' if st!='База' else '')
        bd=f'<span class="bd{" b" if st=="База" else ""}">{st}</span>'
        body+=f'<div class="{cls}"><span class="nm"><i>{code}</i>{name}{" *" if asm else ""} {bd}</span><span>{qs}</span><span>{ups}</span><span class="sm">{sms}</span><span class="mt">{mms}</span></div>'
    base=sum(r[10] for r in rs if r[3]=='База');mont=sum(r[12] for r in rs if r[3]=='База');basem=base+mont
    opt=sum(r[13] for r in rs if r[3]=='Опция');var=sum(r[13] for r in rs if r[3]=='Вариант')
    if basem:
        big=rub(basem);lab='Итого по разделу, база с монтажом'
        mini=f'Изделия {rub(base)} + монтаж {rub(mont)}'
        if opt:mini+=f'<br>Опции: {rub(opt)}'
        if var:mini+=f'<br>Варианты (замены): {rub(var)}'
    else:
        big=rub(opt);lab='Итого по разделу, опции'
        mini='Все строки раздела — опции, в базу не входят'
    return f'''<div class="in">{head(seclab(z))}<h2 class="t">{d["t"]}</h2><div class="sb">{d["sub"]}</div>
<div class="card tc"><div class="th"><span>Изделие</span><span>Объём</span><span>Цена за ед.</span><span>Сумма</span><span>Монтаж</span></div>{body}</div>
<div class="two2"><div class="card dcard"><div class="lbl">Состав и материалы</div><p>{d["desc"]}</p></div>
<div class="card red tot"><div><div class="lbl">{lab}</div><div class="big">{big}</div></div><div class="mini">{mini}</div></div></div></div>'''
def stonepage():
    rs=[r for r in rows if r[0] in STONE]
    body=''
    for r in rs:
        code,_,name,st,unit,rfq,q,cost,k,up,sm,mp,mm,tt,asm,note=r[:16]
        body+=f'<div class="tr o"><span class="nm"><i>{code}</i>{name} <span class="bd">приложение</span></span><span>{q:g} м²</span><span>{n(up)} ₽</span><span class="sm">{n(sm)} ₽</span><span class="mt">в цене</span></div>'.replace('.',',') if False else f'<div class="tr o"><span class="nm"><i>{code}</i>{name} <span class="bd">приложение</span></span><span>{str(q).replace(".",",")} м²</span><span>{n(up)} ₽</span><span class="sm">{n(sm)} ₽</span><span class="mt">в цене</span></div>'
    tt=sum(r[13] for r in rs)
    return f'''<div class="in">{head("Приложение А")}<h2 class="t">Камень для сравнения</h2><div class="sb">Brown Grace и Calacatta. Только для сравнения, в базу не входит</div>
<div class="card tc"><div class="th"><span>Изделие</span><span>Объём</span><span>Цена за ед.</span><span>Сумма</span><span>Монтаж</span></div>{body}</div>
<div class="two2"><div class="card dcard"><div class="lbl">Кто и что делает</div><p>Камень 18 мм, шаблоны, вырезы, обработку кромки и подвижной части столешницы шеф-стола делает камнеобработчик по нашему заказу. Всё это уже входит в цену за м². Монтаж камня входит в его цену и отдельно не начисляется. Мы отвечаем за основание, подвес и стыковку с мебелью. Допустимую нагрузку и ход подвижной части согласуем с камнеобработчиком до запуска.</p></div>
<div class="card red tot"><div><div class="lbl">Итого по приложению А</div><div class="big">{rub(tt)}</div></div><div class="mini">Шеф-стол Calacatta, столешница кухни и детская кухня Brown Grace</div></div></div></div>'''
# ---------- вступительные страницы
hero=img(R+'w/hero.jpg',900,85)
cover=f'''<div class="in" style="padding:0"><div style="position:absolute;left:56px;top:40px"><img src="{logo}" style="height:70px"></div>
<div style="position:absolute;left:56px;top:250px;width:560px"><h1 style="font-size:60px;line-height:1.05;font-weight:300;max-width:none">Коммерческое<br>предложение</h1>
<div style="font-size:19px;margin-top:22px;line-height:1.4;color:#d4d9d9">Мебель и столярные изделия<br>для Объект, Москва{'<br><b style="color:#fff">Бюджетный вариант</b>' if BUD else ''}</div></div>
<div style="position:absolute;left:56px;bottom:62px;font-size:12.5px;color:#aab2b2;line-height:1.7">По заявке заказчика и дизайн-проекту, 2026<br>Собственное производство, монтаж и сервис</div>
<div style="position:absolute;right:56px;top:48px;width:520px;bottom:48px;border-radius:24px;overflow:hidden"><img src="{hero}" style="width:100%;height:100%;object-fit:cover"></div></div>'''
add('cover',cover)
add('toc','TOC')
why=f'''<div class="in">{head()}<h2 class="t">Почему CULTURA GROUP</h2><div class="sb">Сделано с культурой: мебель начинается с уважения к человеку, его пространству и каждой детали</div>
<div style="display:grid;grid-template-columns:1fr 1.7fr;gap:16px;margin-top:22px;height:590px">
<div class="kpi" style="grid-template-columns:1fr 1fr">
<div class="card red"><div class="v">1700+</div><div class="s">реализованных проектов</div></div>
<div class="card"><div class="v">4.9 / 5</div><div class="s">оценка клиентов</div></div>
<div class="card"><div class="v">10 лет</div><div class="s">гарантия на мебель</div></div>
<div class="card"><div class="v">50+</div><div class="s">специалистов в команде</div></div>
<div class="card"><div class="v">1000 м²</div><div class="s">собственное производство в Краснодаре</div></div>
<div class="card"><div class="v">10+ лет</div><div class="s">средний опыт производственной команды</div></div></div>
<div class="card tx" style="padding:28px 32px">
<h4>Мебель и столярные изделия по одному договору</h4><p>Мебель, облицовки, металл, камень, доставка и монтаж — один подрядчик, один график и одна ответственность.</p>
<h4>Работаем по дизайн-проекту</h4><p>До производства согласуем технический эскиз и спецификацию. Каждая позиция КП привязана к листу дизайн-проекта.</p>
<h4>Опыт коммерческих объектов</h4><p>Офисы, бары, гостиницы, общественные пространства. Работаем с юрлицами.</p>
<h4>Контроль качества на пяти этапах</h4><p>Контрольная сборка в цехе, результат монтажа отдельно принимает сервис-менеджер.</p>
<h4>Один менеджер на весь проект</h4><p>Ведёт проект от расчёта до сдачи и остаётся вашим основным контактом.</p>
<h4>Отвечаем за сроки по договору</h4><p>Если возникают сложности — сообщаем, предлагаем решение и согласовываем действия.</p></div></div></div>'''
add('why',why)
prod=f'''<div class="in">{head()}
<div style="display:grid;grid-template-columns:1.55fr 1fr;gap:16px;margin-top:18px;height:660px">
<div style="display:grid;grid-template-rows:1.15fr 1fr;gap:16px">
<div class="card" style="position:relative;overflow:hidden;border-radius:22px"><img src="{img(MB+'p-000.png')}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;filter:brightness(.55)"><div style="position:relative;padding:28px 32px;max-width:520px"><h2 class="t" style="margin:0;font-size:34px">Собственное производство<br>в Краснодаре</h2><p style="font-size:14px;line-height:1.55;margin-top:14px;color:#e6eaea">Раскрой, кромление, присадку и фрезеровку выполняем на современных станках. Точность обработки деталей определяет, как мебель соберётся и будет выглядеть в интерьере. Мастера и технологи контролируют соответствие изготовления согласованному проекту.</p></div></div>
<div class="card" style="position:relative;overflow:hidden;border-radius:22px"><img src="{img(MB+'p-005.png')}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;filter:brightness(.5)"><div style="position:absolute;left:32px;bottom:26px;max-width:520px"><div style="font-size:20px">Точность начинается с производства</div><p style="font-size:13px;line-height:1.5;margin-top:8px;color:#e6eaea">Мебельные детали обрабатываются на современном промышленном оборудовании с системой аспирации — она удаляет пыль и стружку прямо во время работы станка.</p></div></div></div>
<div style="display:grid;grid-template-rows:repeat(4,1fr);gap:12px">
<div class="card" style="padding:20px 26px"><div style="font-size:44px">5000<sup style="font-size:22px"> +</sup></div><div class="s" style="font-size:12px;color:#aab2b2">изделий изготовили и отгрузили</div></div>
<div class="card" style="padding:20px 26px"><div style="font-size:44px">1000<sup style="font-size:22px"> м²</sup></div><div class="s" style="font-size:12px;color:#aab2b2">площадь производства</div></div>
<div class="card" style="padding:20px 26px"><div style="font-size:44px">50<sup style="font-size:22px"> +</sup></div><div class="s" style="font-size:12px;color:#aab2b2">специалистов в команде</div></div>
<div class="card" style="padding:20px 26px"><div style="font-size:44px">10<sup style="font-size:22px"> +</sup></div><div class="s" style="font-size:12px;color:#aab2b2">лет средний опыт производственной команды</div></div></div></div></div>'''
add('prod',prod)
steps=[('01','Проверка документации','Сверяем согласованные чертежи и спецификацию. Проверяем комплектность исходных данных для производства','p-008.png'),
('02','Технологическая проработка','Рассчитываем соединения, присадку и расположение фурнитуры. Готовим производственные чертежи','p-009.png'),
('03','Контрольная сборка','Собираем мебельные модули в цехе. Проверяем соответствие деталей и правильность сборки. Выявленные недочёты устраняем до отгрузки','p-010.png'),
('04','Подготовка к доставке','Отправляем мебель собранными модулями. Полностью упаковываем изделия в защитную плёнку и картон','p-011.png'),
('05','Приёмка после монтажа','Сервис-менеджер приезжает на объект и проверяет зазоры, стыки и соблюдение технологии установки','p-012.png')]
sc=''.join(f'<div class="card" style="padding:0;overflow:hidden"><div style="height:300px"><img src="{img(MB+p,500)}" style="width:100%;height:100%;object-fit:cover"></div><div style="padding:16px 18px"><div style="font-size:12px;color:#cfd5d5;letter-spacing:2px">{a}</div><div style="font-size:16px;margin-top:6px;font-weight:500">{b}</div><p style="font-size:12.2px;line-height:1.5;color:#c9d0d0;margin-top:8px">{c}</p></div></div>' for a,b,c,p in steps)
add('qc',f'<div class="in">{head()}<h2 class="t">Стандарт контроля качества</h2><div class="sb">Мебель проверяем до доставки, а результат монтажа отдельно принимает сервис-менеджер</div><div style="display:grid;grid-template-columns:repeat(5,1fr);gap:12px;margin-top:22px">{sc}</div></div>')
team=f'''<div class="in">{head()}<h2 class="t">Команда CULTURA GROUP</h2>
<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:16px;margin-top:18px;height:600px">
<div class="card" style="position:relative;overflow:hidden;background:#d9dcdc"><img src="{img(MB+'olesya.png',700)}" style="position:absolute;left:0;bottom:0;width:100%;height:92%;object-fit:contain;object-position:bottom"><div style="position:absolute;left:0;right:0;bottom:0;padding:60px 20px 18px;background:linear-gradient(transparent,rgba(30,35,36,.92))"><div style="font-size:17px;font-weight:500">Олеся Мирошниченко</div><div style="font-size:12px;color:#cfd5d5;margin-top:3px">Основатель и совладелец</div><div style="font-size:12px;color:#d4d9d9;margin-top:6px;line-height:1.4">Отвечает за коммерческое направление и продукт</div></div></div>
<div class="card" style="position:relative;overflow:hidden;background:#d9dcdc"><img src="{img(MB+'evgeny.png',700)}" style="position:absolute;left:0;bottom:0;width:100%;height:92%;object-fit:contain;object-position:bottom"><div style="position:absolute;left:0;right:0;bottom:0;padding:60px 20px 18px;background:linear-gradient(transparent,rgba(30,35,36,.92))"><div style="font-size:17px;font-weight:500">Евгений Михневич</div><div style="font-size:12px;color:#cfd5d5;margin-top:3px">Совладелец</div><div style="font-size:12px;color:#d4d9d9;margin-top:6px;line-height:1.4">Отвечает за стратегию и организацию работы компании</div></div></div>
<div style="display:grid;grid-template-rows:1fr 1fr;gap:16px">
<div class="card" style="position:relative;overflow:hidden"><img src="{img(MB+'p-016.png',600)}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover"><div style="position:absolute;left:0;right:0;bottom:0;padding:50px 18px 14px;background:linear-gradient(transparent,rgba(30,35,36,.93))"><div style="font-size:15px;font-weight:500">Команда продаж</div><div style="font-size:11.5px;color:#d4d9d9;margin-top:4px;line-height:1.4">Менеджеры с технической экспертизой. Разрабатывают проект мебели, готовят эскизы и спецификацию, передают технологу</div></div></div>
<div class="card" style="position:relative;overflow:hidden"><img src="{img(MB+'p-014.png',600)}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover"><div style="position:absolute;left:0;right:0;bottom:0;padding:50px 18px 14px;background:linear-gradient(transparent,rgba(30,35,36,.93))"><div style="font-size:15px;font-weight:500">Команда производства</div><div style="font-size:11.5px;color:#d4d9d9;margin-top:4px;line-height:1.4">Мастера и технологи изготавливают мебель и контролируют её соответствие проекту</div></div></div></div></div></div>'''
add('team',team)
for z in ['01','02','03','04','05','06','07','10']:
    if Z[z]['imgs']:add('g'+z,gal(z))
    add('t'+z,tab(z))
# итог
S=lambda ks,col:sum(secrow[k][col] for k in ks)
B=[r for r in rows if r[3]=='База']
svc=lambda code:[r for r in rows if r[0]==code][0][10]
furn=sum(r[10] for r in B if r[1] in ['01','02','03','04','05','06','07'])
mont=sum(r[12] for r in B)
ob=svc('10.05')+svc('10.06');dl=svc('10.07');up_=svc('10.08')
basem=furn+mont+ob+dl+up_
optA=sum(r[13] for r in rows if r[0] in STONE)
optB=sum(r[13] for r in rows if r[1]=='08')
optX=sum(r[13] for r in rows if r[3]=='Опция' and r[0] not in STONE and r[1]!='08')
var=sum(r[13] for r in rows if r[3]=='Вариант')
def mini(t,sub,v):return f'<div class="card" style="padding:8px 26px;display:flex;justify-content:space-between;align-items:center"><div><div class="lbl">{t}</div><div style="font-size:12px;color:#aab2b2;margin-top:3px">{sub}</div></div><div style="font-size:24px">{rub(v)}</div></div>'
summ=f'''<div class="in">{head()}<h2 class="t">Итоговая стоимость</h2><div class="sb">Мебель, облицовки, монтаж и доставка в Москву. Опции, приложения и варианты — отдельно</div>
<div style="display:grid;grid-template-columns:1.1fr 1fr;gap:18px;margin-top:20px;height:540px">
<div class="card" style="padding:22px 30px"><div class="lbl">База по заявке</div>
<div class="fl" style="margin-top:8px"><span>Изделия по разделам 01–07</span><b>{rub(furn)}</b></div>
<div class="fl"><span>Монтаж, 10 % (потолок и колонны 15 %)</span><b>{rub(mont)}</b></div>
<div class="fl"><span>Обмер и образцы</span><b>{rub(ob)}</b></div>
<div class="fl"><span>Доставка из Краснодара, 1 фура</span><b>{rub(dl)}</b></div>
<div class="fl"><span>Разгрузка и подъём</span><b>{rub(up_)}</b></div>
<div class="fl t"><span>Итого база</span><b>{rub(basem)}</b></div></div>
<div style="display:grid;grid-template-rows:1.5fr 1fr 1fr 1fr 1fr;gap:9px;height:540px">
<div class="card red" style="padding:20px 30px;display:flex;flex-direction:column;justify-content:space-between"><div class="lbl">Итого база с монтажом и доставкой</div><div style="font-size:48px;font-weight:300;letter-spacing:-1px">{rub(basem)}</div><div style="font-size:12px;color:#f0d6dc">Включает ограждение с поручнем, обмер, рабочие чертежи, образцы, доставку и подъём</div></div>
{mini('Опции','03.05–03.06, 04.07, 07.07, светильники ТЗ-35',optX)}
{mini('Приложение А · камень','Brown Grace, Calacatta',optA)}
{mini('Приложение Б · смежные работы','перегородка, дверь, зеркало, ручка, навигация',optB)}
{mini('Варианты замены','огнестойкие панели, гардероб, экран камина',var)}</div></div>
<div style="font-size:13px;color:#8d9696;margin-top:20px">Цены в рублях РФ. Варианты заменяют базовые строки и не складываются. Предложение действительно 14 дней. Стоимость каждой позиции — на странице раздела.</div></div>'''
add('sum',summ)
add('stone',stonepage())
add('g08',gal('08'));add('t08',tab('08'))
asm=f'''<div class="in">{head()}<h2 class="t">Принятые размеры и расхождения</h2><div class="sb">Листы ТЗ-28…ТЗ-38, ТЗ-68, ТЗ-69 считали по спецификациям материалов без запаса. На изделия без ТЗ размеры приняты нами и подтверждаются обмером</div>
<div style="display:grid;grid-template-columns:1fr 1fr;gap:18px;margin-top:22px">
<div class="card" style="padding:26px 30px"><div class="lbl">Принято нами (в таблицах помечено *)</div><ul class="l" style="margin-top:10px">
<li>Узкие стеллажи: секция 850×320×3000 мм, 6 секций; широкий у камина: 2400×320×3000 мм</li>
<li>Низкие модули и банкетки: 8 пог. м, высота и глубина 500 мм. Наложение на нижние фасады стеллажей 04.01–02 проверим по плану; при совпадении длину 04.03 уменьшим</li>
<li>Гардероб 1/6 (2,95×1,85 м): 4,3 пог. м, глубина 500, высота 2700 мм</li>
<li>Подиум: кромка и примыкания 16 пог. м (профиль 20×40 мм)</li>
<li>Ограждение и поручень 4 пог. м, высота 1,0 м; длину и крепление к монолиту подтвердим по обмеру</li>
<li>Фурнитура и наполнение кухни, механизм шеф-стола, посадочный узел парового очага, перегородка В-1 — цены ориентировочные</li>
<li>Разбивка потолка на строки 03.01 и 03.02 принята нами, итог по ТЗ-29 от неё не зависит</li></ul></div>
<div class="card" style="padding:26px 30px"><div class="lbl">Расхождения в документах заказчика</div><ul class="l" style="margin-top:10px">
<li>Подиум: 4,42 + 7,34 + 6,92 = 18,68 м², по ведомости 18,67 м². Считаем 18,67</li>
<li>ТЗ-35: светильников «7,74 шт.». Принято 8 шт.: 7 целых и 1 в неполном стволе</li>
<li>ТЗ-32: камин «0,4 шт.». Заменён паровым очагом (ориентир AirTone Vepo Round 500), прибор не включён</li>
<li>ТЗ-32: в спецификации есть гибкий МДФ 9+9 мм (3,5 м²) и МДФ 18 мм (1,9 м²), в строках заявки их нет. Учтены в полной альтернативе 07.04</li>
<li>ТЗ-69: площади знаков 0,008 / 0,009 / 0,004 м² не совпадают с размерами в заявке. Считали по знакам, 3 шт.</li>
<li>ТЗ-28: примечания «7, 8» в таблице материалов к отделке не относятся. Считали по таблице</li></ul></div></div></div>'''
add('asm',asm)
cond=f'''<div class="in">{head()}<h2 class="t">Условия сотрудничества</h2><div class="sb">Оплата, сроки, доставка и состав предложения</div>
<div style="display:grid;grid-template-columns:1.2fr 1fr;gap:18px;margin-top:20px;height:560px">
<div class="card tx" style="padding:26px 32px"><h4>Порядок оплаты</h4><p>Предоплата 70 %, оставшиеся 30 % — перед отгрузкой.</p>
<h4>Сроки</h4><p>Изготовление — 50–60 рабочих дней после замера и согласования рабочих чертежей и образцов. Монтаж на объекте — до 20 рабочих дней после поставки, потолок и облицовки отдельным этапом после готовности оснований (перекрытия, стены), которые делают строители.</p>
<h4>Обмер и чертежи</h4><p>К изготовлению приступаем только после контрольного обмера и согласования чертежей. Стоимость обмера засчитывается при заказе.</p>
<h4>Гарантия</h4><p>10 лет на мебель. На свет, механизмы и покупные комплектующие действует гарантия производителя. Результат монтажа принимает сервис-менеджер.</p>
<h4>Срок действия</h4><p>Предложение действительно 14 дней. Цены указаны в рублях РФ.</p>
<h4>Материалы</h4><p>Шпон дуба с морилкой Renner Spice и матовым лаком, образцы согласуем до запуска. Марки фурнитуры (петли, TIP-ON, ящики) подтвердим при согласовании чертежей.</p></div>
<div class="card red tx" style="padding:26px 32px"><h4>Доставка и монтаж</h4><p style="color:#f3dfe4">Доставка из Краснодара в Москву одной фурой включена в базу. Монтаж — 10 % от стоимости изделий, для потолка и колонн 15 % (высота 6–7 м). Монтаж камня входит в его стоимость.</p>
<h4>Не входит в стоимость</h4><p style="color:#f3dfe4">Паровой очаг (прибор), его подключение и пуск; каркас и обшивка экрана камина (строители); гриль-очаг; вентилятор и воздуховоды вытяжки. Бытовая техника, сантехника, смесители. Наружные окна и остекление периметра, демонтаж. Строительная подготовка: перекрытия, стены, приямок. Основание подиума и лестница выполнены и в предложение не входят. Отдельно стоящая мебель, ковёр, шторы, декор и арт-объекты.</p>
<h4>Граница со строителями</h4><p style="color:#f3dfe4">Подвесная подсистема потолка и закладные — наши. Перекрытия, стены и основание под камень — строители.</p></div></div></div>'''
add('cond',cond)
# оглавление: номера страниц
order=[p[0] for p in pages];pn={pid:i+1 for i,pid in enumerate(order)}
def toc():
    sheets={'01':'ТЗ-28','02':'ТЗ-30, 31','03':'ТЗ-29','04':'Виз. 12, 7','05':'ТЗ-33, 34','06':'АИ 10, 11','07':'ТЗ-32, 35','08':'АИ 7.5, ТЗ-68, 69','10':'—'}
    def row(n_,nm,sh,pg):return f'<tr class="h"><td class="n">{n_}</td><td>{nm}</td><td class="s">{sh}</td><td class="p">{pg}</td></tr>'
    front=[('Почему CULTURA GROUP','why'),('Собственное производство','prod'),('Контроль качества','qc'),('Команда','team')]
    hd='<table><tr><th></th><th>Наименование</th><th>Лист ДП</th><th style="text-align:right">Стр.</th></tr>'
    left=hd+''.join(row('',a,'—',pn[b]) for a,b in front)+''.join(row(z,SEC[z],sheets[z],pn['g'+z]) for z in ['01','02','03','04'])+'</table>'
    right=hd+''.join(row(z,SEC[z],sheets[z],pn['g'+z]) for z in ['05','06','07'])+row('10',SEC['10'],'—',pn['t10'])+row('','Итоговая стоимость','—',pn['sum'])+row('А','Приложение А · камень для сравнения','—',pn['stone'])+row('Б','Приложение Б · '+SEC['08'],sheets['08'],pn['g08'])+row('','Принятые размеры и расхождения','—',pn['asm'])+row('','Условия сотрудничества','—',pn['cond'])+'</table>'
    return f'<div class="in">{head()}<h2 class="t">Оглавление</h2><div class="sb">Разделы заявки, листы дизайн-проекта и страницы предложения. Страница раздела с вырезками, затем страница со стоимостью</div><div class="toc"><div class="card">{left}</div><div class="card">{right}</div></div></div>'
pages=[(pid,(toc() if h=='TOC' else h),c) for pid,h,c in pages]
T=len(pages)
foot=lambda i:f'<div class="foot"><span>CULTURA GROUP · Коммерческое предложение для Объект, Москва</span><span>{i} / {T}</span></div>'
body=''.join(f'<section class="pg">{h}{"" if pid=="cover" else foot(i+1)}</section>' for i,(pid,h,c) in enumerate(pages))
if BUD:
    for a,b in [('Шпон дуба с морилкой Renner Spice и матовым лаком, образцы согласуем до запуска.','Отделка МДФ плёнкой ПВХ или HPL под дуб, образцы согласуем до запуска. Вариант без натурального шпона: фактура дерева без живого рисунка.'),('образцы шпона и морилки','образцы плёночной отделки'),('шпона','плёнки'),('со шпоном дуба','в плёнке под дуб'),('шпоном дуба','плёнкой под дуб'),('шпон дуба','плёнка под дуб'),('Шпон дуба','Плёнка под дуб'),('шпон Блэк Офрам','плёнка Блэк Офрам'),('морилка Renner Spice (Cennella / Grano Saracello), матовый лак','матовая отделка'),('шпон','плёнка'),('Шпон','Плёнка'),('шпоном','плёнкой'),('Шпонированный потолок','Потолок в плёнке под дуб'),('Шпонированные','Плёночные'),('шпонированные','плёночные'),('шпонирован','плёночн')]:
        body=body.replace(a,b)
    body=body.replace('Коммерческое предложение для Объект, Москва','Коммерческое предложение (бюджетный вариант) для Объект, Москва')
open(R+('w/kp2b.html' if BUD else 'w/kp2.html'),'w').write(f'<!doctype html><meta charset=utf-8><style>{css}</style>{body}');print(T)
