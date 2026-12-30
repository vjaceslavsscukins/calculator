// Дизайн-проект: индивидуальный объект по заявке и дизайн-проекту (разделы → позиции → состав по ставкам).
// Методика — kp-calc/docs/design-project/method.md (отработана на реальном объекте, суммы совпадают с xlsx до рубля).
// Цена позиции = себестоимость состава × коэффициент (своё производство / подрядчик / логистика), за единицу —
// до сотен рублей (если ≥ 1000 ₽); монтаж — процентом от суммы позиции; опции и варианты в базу не входят.

export type DesignStatus = 'base' | 'option' | 'variant';
/** Чей это труд: своё производство (×3,06), подрядчик и покупное (×1,8), логистика (×1,0). */
export type DesignCoef = 'own' | 'sub' | 'pass';

export interface DesignComp {
  /** Что входит: «МДФ 30 мм + шпон дуба + лак, 39,2 м²». */
  desc: string;
  /** Ставка из справочника; без неё — своя цена price за единицу. */
  rateKey?: string | null;
  qty: number;
  /** Единица своей цены (у ставки — единица ставки). */
  unit?: string;
  /** Своя себестоимость за единицу, ₽ (если нет rateKey). */
  price?: number;
}

export interface DesignItem {
  id: string;
  /** Код позиции заказчика «03.02». */
  code: string;
  name: string;
  status: DesignStatus;
  /** Единица в КП: компл., м², м.п., шт, секция. */
  unit: string;
  /** Объём по заявке, как у заказчика: «1 компл.», «12,5 м²», «— м²». */
  qtyText: string;
  /** Принятый объём; 0 — в КП только ставка за единицу, в итог не входит. */
  qty: number;
  coef: DesignCoef;
  /** Монтаж, % от суммы позиции (10; потолок и колонны 15; камень 0 — монтаж в цене). */
  montagePct: number;
  /** Размер или цена приняты нами — в КП звёздочка и страница «Принятые размеры». */
  assumed?: boolean;
  note?: string;
  comps: DesignComp[];
}

export interface DesignSection {
  id: string;
  /** Код раздела «03». */
  code: string;
  name: string;
  /** Лист проекта: «ТЗ-29», «АИ-12». */
  sheet?: string;
  /** Описание раздела для КП («Состав и материалы»). */
  about?: string;
  /** В КП раздел выводится приложением (смежные работы). Только вывод: в итог позиции идут по своему статусу. */
  appendix?: boolean;
  items: DesignItem[];
}

export interface DesignInput {
  sections: DesignSection[];
  /** Бюджетный вариант: шпон заменяется плёнкой/HPL по бюджетным ставкам. */
  budget?: boolean;
  /** Для КП: что принято нами (размеры, цены без данных в проекте). */
  assumptions?: string;
  /** Для КП: расхождения в документах заказчика. */
  discrepancies?: string;
}

export interface DesignRate {
  key: string;
  name: string;
  unit: string;
  /** Себестоимость за единицу, ₽. */
  cost: number;
  /** Ставка в бюджетном варианте (плёнка вместо шпона); пусто — та же. */
  budgetCost?: number | null;
  budgetName?: string | null;
  /** Подтверждена владельцем; иначе «принята на глаз» — предупреждение. */
  confirmed: boolean;
}

export interface DesignSettings {
  kOwn: number;
  kSub: number;
  kPass: number;
  /** Расходы, % от выручки (НДС 5, УСН 2, технолог 5, менеджер 5, производство 5). */
  expensesPct: number;
  /** Себестоимость монтажников, % от цены изделий базы. */
  installersPct: number;
  /** Монтаж по умолчанию для новой позиции, %. */
  montagePct: number;
}

export const DEFAULT_DESIGN_SETTINGS: DesignSettings = { kOwn: 3.06, kSub: 1.8, kPass: 1, expensesPct: 22, installersPct: 5, montagePct: 10 };

export interface DesignItemResult {
  id: string;
  /** Себестоимость состава позиции. */
  cost: number;
  coef: number;
  /** Цена за единицу (округлена); при qty = 0 — ставка за единицу. */
  unitPrice: number;
  sum: number;
  montage: number;
  total: number;
  /** Объём 0: в КП только ставка, в итог не входит. */
  rateOnly: boolean;
  warnings: string[];
}

export interface DesignSectionTotals {
  id: string;
  code: string;
  name: string;
  appendix: boolean;
  base: number;
  montage: number;
  baseWithMontage: number;
  options: number;
  variants: number;
}

export interface DesignResult {
  items: DesignItemResult[];
  sections: DesignSectionTotals[];
  /** База без монтажа. */
  base: number;
  montage: number;
  /** Итог для заказчика: база с монтажом (логистика — строками раздела). */
  baseWithMontage: number;
  options: number;
  variants: number;
  /** Сумма позиций разделов-приложений (с монтажом) — для КП; уже входит в опции/варианты/базу по статусам. */
  appendix: number;
  /** Внутренний контроль (не для заказчика и не для менеджера). */
  cost: number;
  expenses: number;
  installers: number;
  /** Прибыль до монтажников = выручка − себестоимость − расходы. */
  profitBeforeInstallers: number;
  profit: number;
  profitPct: number;
  /** Ставки «на глаз» и строки без цены. */
  warnings: string[];
  unconfirmedRates: string[];
}

/** Как ROUND в Excel: половина — от нуля; digits < 0 — до десятков, сотен. */
export function excelRound(x: number, digits = 0): number {
  const m = 10 ** digits;
  const v = Math.floor(Math.abs(x) * m + 0.5 + 1e-9) / m;
  return x < 0 ? -v : v;
}

export const coefValue = (c: DesignCoef, s: DesignSettings) => (c === 'own' ? s.kOwn : c === 'sub' ? s.kSub : s.kPass);

/** Замены текста в бюджетном варианте (шпон → плёнка). */
const BUDGET_TEXT: [RegExp, string][] = [
  [/Шпон дуба/g, 'Плёнка «дуб»'], [/шпон дуба/g, 'плёнка «дуб»'], [/Шпон Блэк Офрам/g, 'Плёнка «Блэк Офрам»'], [/шпон Блэк Офрам/g, 'плёнка «Блэк Офрам»'],
  [/ \+ морилка Renner \+ лак/g, ' (ПВХ/HPL)'], [/ \+ Renner Spice \+ лак/g, ' (ПВХ/HPL)'], [/ \+ морилка \+ лак/g, ''], [/Renner Spice, /g, ''],
  [/шпон/g, 'плёнка'], [/Шпон/g, 'Плёнка'], [/Шпонированный потолок/g, 'Потолок в плёнке под дуб'],
];
/** Текст состава или названия в бюджетном варианте. */
export function budgetText(s: string): string {
  return BUDGET_TEXT.reduce((t, [re, to]) => t.replace(re, to), s);
}

/** Себестоимость единицы строки состава с учётом бюджетного варианта; null — цены нет. */
export function compCost(c: DesignComp, rates: Map<string, DesignRate>, budget: boolean): { price: number | null; rate?: DesignRate } {
  if (c.rateKey) {
    const r = rates.get(c.rateKey);
    if (!r) return { price: null };
    return { price: budget && r.budgetCost != null && r.budgetCost > 0 ? r.budgetCost : r.cost, rate: r };
  }
  return { price: typeof c.price === 'number' && Number.isFinite(c.price) ? c.price : null };
}

export function computeDesign(input: DesignInput, rateList: DesignRate[], s: DesignSettings = DEFAULT_DESIGN_SETTINGS): DesignResult {
  const rates = new Map(rateList.map((r) => [r.key, r]));
  const budget = !!input.budget;
  const items: DesignItemResult[] = [];
  const sections: DesignSectionTotals[] = [];
  const unconfirmed = new Set<string>();
  const warnings: string[] = [];
  let base = 0, montage = 0, options = 0, variants = 0, appendix = 0, cost = 0;

  for (const sec of input.sections ?? []) {
    const t: DesignSectionTotals = { id: sec.id, code: sec.code, name: sec.name, appendix: !!sec.appendix, base: 0, montage: 0, baseWithMontage: 0, options: 0, variants: 0 };
    for (const it of sec.items ?? []) {
      const w: string[] = [];
      let H = 0;
      for (const c of it.comps ?? []) {
        const { price, rate } = compCost(c, rates, budget);
        if (price == null) { w.push(c.rateKey ? `Нет ставки «${c.rateKey}»` : c.rateKey === '' ? `Не выбрана ставка: ${c.desc || 'строка состава'}` : `Нет цены: ${c.desc || 'строка состава'}`); continue; }
        if (rate && !rate.confirmed) unconfirmed.add(rate.key);
        H += (Number(c.qty) || 0) * price;
      }
      const k = coefValue(it.coef, s);
      const G = Number(it.qty) > 0 ? Number(it.qty) : 0;
      let J = 0;
      if (H !== 0) J = excelRound(G > 0 ? (H * k) / G : H * k, (H * k) / Math.max(G, 1) >= 1000 ? -2 : 0);
      const K = J * G;
      const M = excelRound((K * (Number(it.montagePct) || 0)) / 100);
      const N = K + M;
      if (!it.comps?.length) w.push('Нет состава');
      items.push({ id: it.id, cost: H, coef: k, unitPrice: J, sum: K, montage: M, total: N, rateOnly: G === 0 && J > 0, warnings: w });
      if (w.length) warnings.push(`${it.code}: ${w.join(', ')}`);
      if (sec.appendix) appendix += N;
      if (it.status === 'base') { t.base += K; t.montage += M; if (G > 0) cost += H; }
      else if (it.status === 'option') t.options += N;
      else t.variants += N;
    }
    t.baseWithMontage = t.base + t.montage;
    base += t.base; montage += t.montage; options += t.options; variants += t.variants;
    sections.push(t);
  }
  const revenue = base + montage;
  const expenses = excelRound((revenue * s.expensesPct) / 100);
  const installers = excelRound((base * s.installersPct) / 100);
  const profitBeforeInstallers = revenue - cost - expenses;
  const profit = profitBeforeInstallers - installers;
  return {
    items, sections, base, montage, baseWithMontage: revenue, options, variants, appendix,
    cost, expenses, installers, profitBeforeInstallers, profit, profitPct: revenue > 0 ? profit / revenue : 0,
    warnings, unconfirmedRates: [...unconfirmed],
  };
}
