// Страницы КП дизайн-проекта (снимок kind = 'design'): оглавление, по странице на раздел (таблица позиций),
// итоговая стоимость, принятые размеры и расхождения, условия. Обложка, «Почему мы» и финал с кнопками — общие (kppage.ts).
// Структура — по образцу КП объекта: kp-calc/docs/design-project/kp-structure.md.

export interface DesignKpItem {
  code: string; name: string; status: 'base' | 'option' | 'variant'; unit: string; qtyText: string; qty: number;
  unitPrice: number; sum: number; montagePct: number; montage: number; total: number; rateOnly: boolean;
  assumed: boolean; note: string; comps: string[];
}
export interface DesignKpSection {
  code: string; name: string; sheet: string; about: string; appendix: boolean;
  totals?: { base: number; montage: number; baseWithMontage: number; options: number; variants: number };
  items: DesignKpItem[];
}
export interface DesignKpSnapshot {
  kind: 'design';
  title: string;
  budget: boolean;
  montageNote: string;
  sections: DesignKpSection[];
  totals: { base: number; montage: number; baseWithMontage: number; options: number; variants: number; appendix: number };
  assumptions: string;
  discrepancies: string;
}

/** Условия по объектам (решение владельца, docs/design-project/kp-structure.md). */
export const DESIGN_TERMS = {
  left: [
    ['Порядок оплаты', 'Предоплата 70 %, оставшиеся 30 % — перед отгрузкой.'],
    ['Сроки', 'Изготовление 50–60 рабочих дней после замера и согласования рабочих чертежей и образцов. Монтаж на объекте до 20 рабочих дней после поставки; потолок и облицовки — отдельным этапом после готовности оснований, которые делают строители.'],
    ['Обмер и чертежи', 'К изготовлению приступаем только после контрольного обмера и согласования чертежей; стоимость обмера засчитывается при заказе.'],
    ['Гарантия', '10 лет на мебель; на свет, механизмы и покупные комплектующие действует гарантия производителя; результат монтажа принимает сервис-менеджер.'],
    ['Материалы', 'Образцы отделки согласуются до запуска; марки фурнитуры (петли, TIP-ON, ящики) подтверждаются при согласовании чертежей.'],
  ],
  right: [
    ['Доставка и монтаж', 'Доставка — строками раздела логистики; монтаж — процентом от стоимости изделий отдельной строкой; монтаж камня входит в его стоимость.'],
    ['Не входит', 'Приборы и подключение, работы строителей (каркасы, обшивка, перекрытия, стены), бытовая техника, сантехника, наружные окна и остекление, демонтаж, отдельно стоящая мебель, декор.'],
    ['Граница со строителями', 'Подвесная подсистема потолка и закладные — наши; перекрытия, стены и основание под камень — строители.'],
  ],
} as const;

export const DESIGN_CSS = String.raw`
.dt{width:100%;border-collapse:collapse;font-size:13px;font-variant-numeric:tabular-nums}
.dt th{font:500 10.5px/1.2 var(--f-body);letter-spacing:.1em;text-transform:uppercase;color:var(--muted);text-align:left;padding:8px 6px;border-bottom:1px solid var(--accent)}
.dt td{padding:9px 6px;border-bottom:1px solid var(--line);vertical-align:top}
.dt .n{text-align:right;white-space:nowrap}
.dt .code{white-space:nowrap;color:var(--muted)}
.dt small{display:block;color:var(--muted);font-size:11.5px;margin-top:3px;line-height:1.35}
.st{display:inline-block;font:600 9.5px/1 var(--f-body);letter-spacing:.1em;text-transform:uppercase;padding:4px 6px;border:1px solid var(--line);border-radius:2px;white-space:nowrap}
.st.base{border-color:var(--accent);color:var(--accent)}
.dsec{display:grid;grid-template-columns:minmax(0,1fr) 260px;gap:18px;align-items:start}
.dsum{background:var(--accent);color:#f1f0ed;border-radius:4px;padding:18px;display:flex;flex-direction:column;gap:6px}
.dsum b{font:400 26px/1.1 var(--f-head)}
.dsum span{font-size:12.5px;opacity:.85}
.dsum hr{border:0;border-top:1px solid rgba(241,240,237,.35);width:100%;margin:6px 0}
@media screen and (max-width:820px){.dsec{grid-template-columns:minmax(0,1fr)}.dt{font-size:12px}.dt th:nth-child(4),.dt td:nth-child(4){display:none}}
`;

type H = { esc: (v: unknown) => string; nl: (v: unknown) => string; head: (t: string, s: string, e?: string) => string; foot: (n: number) => string; rub: (n: number) => string };

const STATUS = { base: 'База', option: 'Опция', variant: 'Вариант' } as const;

export function designPages(k: DesignKpSnapshot, firstPage: number, h: H, valid: string): { html: string; page: number } {
  const { esc, nl, head, foot, rub } = h;
  let page = firstPage;
  const out: string[] = [];
  const main = k.sections.filter((s) => !s.appendix && s.items.length);
  const apps = k.sections.filter((s) => s.appendix && s.items.length);

  // оглавление
  out.push(`<section class="page" aria-label="Состав предложения">
    ${head('Состав предложения', `${k.title}${k.budget ? ' · бюджетный вариант' : ''}`, 'По заявке заказчика и дизайн-проекту')}
    <table class="dt"><thead><tr><th>Раздел</th><th>Наименование</th><th>Лист проекта</th></tr></thead><tbody>
      ${[...main, ...apps].map((s) => `<tr><td class="code">${esc(s.code)}</td><td>${esc(s.name)}${s.appendix ? ' <small>приложение, в базу не входит</small>' : ''}</td><td>${esc(s.sheet || '—')}</td></tr>`).join('')}
    </tbody></table>
    ${foot(++page)}
  </section>`);

  const row = (it: DesignKpItem) => `<tr>
    <td class="code">${esc(it.code)}</td>
    <td>${esc(it.name)}${it.assumed ? ' *' : ''}${it.comps.length ? `<small>${esc(it.comps.join('; '))}</small>` : ''}</td>
    <td><span class="st ${it.status}">${STATUS[it.status]}</span></td>
    <td>${esc(it.qtyText || `${it.qty} ${it.unit}`)}</td>
    <td class="n">${it.unitPrice ? `${rub(it.unitPrice)}${it.rateOnly ? `<small>за ${esc(it.unit)}</small>` : ''}` : '—'}</td>
    <td class="n">${it.rateOnly ? '—' : rub(it.sum)}</td>
    <td class="n">${it.montage ? rub(it.montage) : it.montagePct ? '—' : 'в цене'}</td>
  </tr>`;
  const table = (s: DesignKpSection) => `<table class="dt"><thead><tr><th>Код</th><th>Позиция</th><th>Статус</th><th>Объём</th><th class="n">Цена за ед.</th><th class="n">Сумма</th><th class="n">Монтаж</th></tr></thead>
    <tbody>${s.items.map(row).join('')}</tbody></table>`;

  for (const s of main) {
    const t = s.totals;
    out.push(`<section class="page" aria-label="Раздел ${esc(s.code)}">
      ${head(s.name, s.sheet ? `Лист проекта: ${s.sheet}` : '', `Раздел ${s.code}`)}
      <div class="dsec">
        <div>${s.about ? `<p class="lead" style="font-size:14px;margin-bottom:12px">${nl(s.about)}</p>` : ''}${table(s)}</div>
        ${t ? `<div class="dsum"><span>Итого по разделу · база с монтажом</span><b>${rub(t.baseWithMontage)}</b>
          ${t.options ? `<hr><span>Опции</span><b style="font-size:19px">${rub(t.options)}</b>` : ''}
          ${t.variants ? `<hr><span>Варианты замены</span><b style="font-size:19px">${rub(t.variants)}</b>` : ''}</div>` : ''}
      </div>
      ${foot(++page)}
    </section>`);
  }

  const tt = k.totals;
  const optionsNoApp = tt.options - apps.reduce((a, s) => a + (s.totals?.options ?? 0), 0);
  out.push(`<section class="page" aria-label="Итоговая стоимость">
    ${head('Итоговая стоимость', `${k.title}${k.budget ? ' · бюджетный вариант' : ''}`)}
    <div class="dsec">
      <table class="sum"><tbody>
        ${main.map((s) => `<tr><td>${esc(s.code)} · ${esc(s.name)}</td><td class="n">${rub(s.totals?.base ?? 0)}</td></tr>`).join('')}
        <tr><td>Монтаж (${esc(k.montageNote)}; потолок и колонны — по позициям)</td><td class="n">${rub(tt.montage)}</td></tr>
        <tr class="tot"><td>Итого база</td><td class="n">${rub(tt.baseWithMontage)}</td></tr>
      </tbody></table>
      <div class="dsum"><span>Итого база с монтажом и доставкой</span><b>${rub(tt.baseWithMontage)}</b>
        ${optionsNoApp > 0 ? `<hr><span>Опции (сверху, по желанию)</span><b style="font-size:19px">${rub(optionsNoApp)}</b>` : ''}
        ${tt.appendix > 0 ? `<hr><span>Приложения · смежные работы</span><b style="font-size:19px">${rub(tt.appendix)}</b>` : ''}
        ${tt.variants > 0 ? `<hr><span>Варианты замены (вместо базовых строк)</span><b style="font-size:19px">${rub(tt.variants)}</b>` : ''}
      </div>
    </div>
    <div class="fix">Цены в рублях РФ. Варианты заменяют базовые строки и не складываются с ними. Предложение действительно до ${valid}. Стоимость каждой позиции — на странице раздела.</div>
    ${foot(++page)}
  </section>`);

  for (const s of apps) {
    out.push(`<section class="page" aria-label="Приложение ${esc(s.code)}">
      ${head(s.name, 'В базу не входит: заказывается отдельно', `Приложение · раздел ${s.code}`)}
      ${s.about ? `<p class="lead" style="font-size:14px">${nl(s.about)}</p>` : ''}
      ${table(s)}
      ${foot(++page)}
    </section>`);
  }

  if (k.assumptions || k.discrepancies || k.sections.some((s) => s.items.some((i) => i.assumed))) {
    out.push(`<section class="page" aria-label="Принятые размеры и расхождения">
      ${head('Принятые размеры и расхождения', 'Всё, что мы приняли сами, видно в таблицах по звёздочке *')}
      <div class="cols">
        <div class="box"><h3>Принято нами (в таблицах помечено *)</h3><p>${nl(k.assumptions || 'Размеры и цены без данных в проекте отмечены звёздочкой; уточняются при контрольном обмере и согласовании чертежей.')}</p></div>
        ${k.discrepancies ? `<div class="box"><h3>Расхождения в документах заказчика</h3><p>${nl(k.discrepancies)}</p></div>` : ''}
      </div>
      ${foot(++page)}
    </section>`);
  }

  out.push(`<section class="page" aria-label="Условия сотрудничества">
    ${head('Условия сотрудничества', 'Все условия фиксируются в договоре')}
    <div class="dsec">
      <div class="box">${DESIGN_TERMS.left.map(([t, x]) => `<h3>${esc(t)}</h3><p>${esc(x)}</p>`).join('')}<h3>Срок действия</h3><p>Предложение действительно до ${valid}; цены в рублях РФ.</p></div>
      <div class="dsum">${DESIGN_TERMS.right.map(([t, x]) => `<span style="opacity:1;font-weight:600">${esc(t)}</span><span>${esc(x)}</span>`).join('<hr>')}</div>
    </div>
    ${foot(++page)}
  </section>`);

  return { html: out.join('\n'), page };
}
