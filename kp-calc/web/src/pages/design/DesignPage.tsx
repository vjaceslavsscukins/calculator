// Дизайн-проект: разделы → позиции → состав по ставкам. Суммы считает сервер (движок computeDesign) при сохранении;
// менеджер не видит себестоимость, коэффициенты и прибыль. Методика — kp-calc/docs/design-project/method.md.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, ApiError, seesCost } from '../../api.ts';
import type { DesignComp, DesignInput, DesignItem, DesignItemView, DesignRateView, DesignResponse, DesignSection, DesignStatus, DesignView } from '../../api.ts';
import { useApp } from '../../app.tsx';
import { ErrorNote } from '../../components/Layout.tsx';
import { NumInput } from '../../components/NumInput.tsx';
import { ItemCombo, type ComboItem } from '../../components/ItemCombo.tsx';
import { errText, num, rub, time } from '../../format.ts';
import { DesignChat } from './DesignChat.tsx';

const STATUS: Record<DesignStatus, string> = { base: 'База', option: 'Опция', variant: 'Вариант' };
const COEF_TITLES = { own: 'Своё', sub: 'Подряд', pass: 'Логистика' } as const;
const COEF_HINT = 'Своё производство, подрядчик или покупное, логистика (по себестоимости)';
const newId = () => Math.random().toString(36).slice(2, 10);
const exact = (n: number | null | undefined) => rub(n, 1);
type SaveState = 'saved' | 'dirty' | 'saving' | 'error';

export function DesignPage() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const { user, settings } = useApp();
  const boss = seesCost(user);
  const [title, setTitle] = useState('');
  const [input, setInput] = useState<DesignInput | null>(null);
  const [res, setRes] = useState<DesignResponse | null>(null);
  const [view, setView] = useState<DesignView | null>(null);
  const [rates, setRates] = useState<DesignRateView[]>([]);
  const [state, setState] = useState<SaveState>('saved');
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const rev = useRef(0);
  const ver = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef<{ title: string; input: DesignInput } | null>(null);

  const [showItems, setShowItems] = useState(false);
  const apply = (d: DesignResponse) => {
    setRes(d); setTitle(d.design.title); setInput(d.design.input); setView(d.view); rev.current = d.design.rev; setSavedAt(d.design.updatedAt);
  };
  useEffect(() => {
    Promise.all([api.design(id), api.designRates()]).then(([d, r]) => { apply(d); setRates(r.rates); }).catch((x) => setErr(errText(x)));
  }, [id]);
  /** Ответ нейросети пересобрал проект — берём с сервера, если нет несохранённых правок. */
  const onAi = (d: DesignResponse) => {
    if (d.design.rev !== rev.current && state === 'saved') apply(d);
    else setRes((cur) => (cur ? { ...cur, design: { ...cur.design, chat: d.design.chat, aiStatus: d.design.aiStatus, aiError: d.design.aiError } } : d));
  };

  const save = useCallback(async () => {
    const doc = latest.current;
    if (!doc) return;
    const v = ver.current;
    setState('saving');
    try {
      const r = await api.saveDesign(id, { rev: rev.current, title: doc.title, input: doc.input });
      rev.current = r.design.rev;
      setRes(r); setView(r.view); setSavedAt(r.design.updatedAt); setErr(null);
      setState(v === ver.current ? 'saved' : 'dirty');
    } catch (x) {
      setState('error');
      setErr(x instanceof ApiError && x.status === 409 ? 'Проект изменили в другом окне. Обновите страницу (ваши последние правки не сохранены).' : errText(x));
    }
  }, [id]);

  /** Любая правка: сразу на экране, сохранение и пересчёт — через 0,8 с после последнего изменения. */
  const edit = (fn: (d: DesignInput) => DesignInput, t = title) => {
    setInput((cur) => {
      if (!cur) return cur;
      const next = fn(cur);
      latest.current = { title: t, input: next };
      return next;
    });
    ver.current++;
    setState('dirty');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(save, 800);
  };
  const setTitleSave = (t: string) => { setTitle(t); edit((d) => d, t); };

  const rateItems: ComboItem[] = useMemo(() => rates.map((r) => ({ id: r.key, name: input?.budget && r.budgetName ? `${r.budgetName} (бюджет)` : r.name, group: `${r.unit}${r.confirmed ? '' : ' · на глаз'}` })), [rates, input?.budget]);
  const rateBy = useMemo(() => new Map(rates.map((r) => [r.key, r])), [rates]);
  const itemView = useMemo(() => new Map((view?.items ?? []).map((x) => [x.id, x])), [view]);

  if (err && !input) return <section className="view"><ErrorNote text={err} /></section>;
  if (!input || !res) return <section className="view"><p className="foot">Загружаем проект…</p></section>;

  const setSec = (sid: string, p: Partial<DesignSection>) => edit((d) => ({ ...d, sections: d.sections.map((s) => (s.id === sid ? { ...s, ...p } : s)) }));
  const setItem = (sid: string, iid: string, p: Partial<DesignItem>) =>
    edit((d) => ({ ...d, sections: d.sections.map((s) => (s.id !== sid ? s : { ...s, items: s.items.map((it) => (it.id === iid ? { ...it, ...p } : it)) })) }));
  const setComp = (sid: string, it: DesignItem, k: number, p: Partial<DesignComp>) => setItem(sid, it.id, { comps: it.comps.map((c, j) => (j === k ? { ...c, ...p } : c)) });
  const addSection = () => edit((d) => {
    const code = String(Math.max(0, ...d.sections.map((s) => parseInt(s.code, 10) || 0)) + 1).padStart(2, '0');
    return { ...d, sections: [...d.sections, { id: newId(), code, name: `Раздел ${code}`, items: [] }] };
  });
  const addItem = (s: DesignSection) => {
    const n = s.items.length + 1;
    const it: DesignItem = { id: newId(), code: `${s.code}.${String(n).padStart(2, '0')}`, name: '', status: 'base', unit: 'компл.', qtyText: '1 компл.', qty: 1, coef: 'own', montagePct: (settings as { design?: { montagePct?: number }; designMontagePct?: number } | null)?.design?.montagePct ?? (settings as { designMontagePct?: number } | null)?.designMontagePct ?? 10, comps: [] };
    setSec(s.id, { items: [...s.items, it] });
    setOpen((o) => ({ ...o, [it.id]: true }));
  };

  const makeKp = async (baseKpId?: string) => {
    setBusy(true);
    try {
      if (timer.current) { clearTimeout(timer.current); await save(); }
      const r = await api.designKp(id, baseKpId ? { baseKpId } : {});
      nav(`/kp/${r.kpId}`);
    } catch (x) { setErr(errText(x)); setBusy(false); }
  };
  const copy = async () => {
    try { const r = await api.copyDesign(id); nav(`/designs/${r.design.id}`); } catch (x) { setErr(errText(x)); }
  };

  const pill = state === 'saving' ? 'сохраняем…' : state === 'dirty' ? 'есть несохранённые правки' : state === 'error' ? 'не сохранено' : `сохранено автоматически ${savedAt ? time(savedAt) : ''}`;
  const cols = boss ? 14 : 13;

  return (
    <section className="view dp">
      <div className="crumbs"><Link to="/clients">Клиенты</Link> / <Link to={`/clients/${res.design.clientId}`}><b>{res.design.clientName}</b></Link> / Дизайн-проект</div>
      <div className="head">
        <div className="title-wrap">
          <div className="eyebrow">Дизайн-проект · индивидуальный объект</div>
          <div className="title-line">
            <input className="h1-input" aria-label="Название проекта" value={title} onChange={(e) => setTitleSave(e.target.value)} />
            <span className={`pill${state === 'error' ? ' bad' : ''}`}>{pill}</span>
          </div>
        </div>
        <div className="actions">
          <label className="check dp-budget" title="Шпон заменяется плёнкой или HPL «под дуб» по бюджетным ставкам">
            <input type="checkbox" checked={!!input.budget} onChange={(e) => edit((d) => ({ ...d, budget: e.target.checked }))} /> Бюджетный вариант
          </label>
          <button className="btn" type="button" onClick={copy}>Копия проекта</button>
        </div>
      </div>
      <ErrorNote text={err} />

      <div className="work">
        <div className="dp-main">
          <DesignChat designId={id} initial={res.design} onUpdate={onAi} />
          <div className="panel dp-items">
          <button className="dp-items-toggle" type="button" aria-expanded={showItems} onClick={() => setShowItems((v) => !v)}>
            <span>{showItems ? '▾' : '▸'} Позиции расчёта</span>
            <small>{input.sections.reduce((a, s) => a + s.items.length, 0)} поз. в {input.sections.length} разд. · проверить и поправить вручную</small>
          </button>
          {showItems && <>
          <p className="note">Разделы — как листы проекта, позиции — строки заявки заказчика (код «03.02»). Цена позиции = себестоимость состава × коэффициент; монтаж — процентом. Опции и варианты в базу не входят. Объём 0 — в КП только ставка за единицу.</p>
          {input.sections.map((s) => {
            const t = view?.sections.find((x) => x.id === s.id);
            return (
              <div className="dp-sec" key={s.id}>
                <div className="dp-sec-head">
                  <input className="in dp-code" aria-label="Код раздела" value={s.code} onChange={(e) => setSec(s.id, { code: e.target.value })} />
                  <input className="in name" aria-label="Название раздела" value={s.name} onChange={(e) => setSec(s.id, { name: e.target.value })} />
                  <input className="in sheet" aria-label="Лист проекта" placeholder="Лист проекта: ТЗ-28" value={s.sheet ?? ''} onChange={(e) => setSec(s.id, { sheet: e.target.value })} />
                  <label className="check small" title="В КП раздел выводится отдельным приложением (смежные работы)"><input type="checkbox" checked={!!s.appendix} onChange={(e) => setSec(s.id, { appendix: e.target.checked })} /> приложение</label>
                  <span className="dp-sec-sum">{t ? <>база с монтажом <b>{exact(t.baseWithMontage)}</b>{t.options ? <> · опции {exact(t.options)}</> : null}{t.variants ? <> · варианты {exact(t.variants)}</> : null}</> : null}</span>
                  <button className="x" type="button" aria-label={`Удалить раздел ${s.code}`} onClick={() => { if (!s.items.length || confirm(`Удалить раздел ${s.code} «${s.name}» со всеми позициями?`)) edit((d) => ({ ...d, sections: d.sections.filter((x) => x.id !== s.id) })); }}>×</button>
                </div>
                <textarea className="in dp-about" rows={1} placeholder="Состав и материалы раздела — для КП" value={s.about ?? ''} onChange={(e) => setSec(s.id, { about: e.target.value })} />
                <div className="dp-scroll"><table className="tab dp-tab">
                  <thead><tr>
                    <th>Код</th><th>Позиция</th><th>Статус</th><th>Ед.</th><th>По заявке</th><th className="num">Принято</th><th title={COEF_HINT}>Кто делает</th><th className="num">Монтаж, %</th><th title="Принято нами — звёздочка в КП">*</th>
                    {boss && <th className="num">Себест.</th>}<th className="num">Цена за ед.</th><th className="num">Сумма</th><th className="num">Монтаж</th><th />
                  </tr></thead>
                  <tbody>
                    {s.items.map((it) => {
                      const x = itemView.get(it.id);
                      return [
                        <ItemRow key={it.id} it={it} x={x} boss={boss} opened={!!open[it.id]} onToggle={() => setOpen((o) => ({ ...o, [it.id]: !o[it.id] }))}
                          onChange={(p) => setItem(s.id, it.id, p)}
                          onDup={() => setSec(s.id, { items: s.items.flatMap((y) => (y.id === it.id ? [y, { ...y, id: newId(), code: `${y.code}a`, comps: y.comps.map((c) => ({ ...c })) }] : [y])) })}
                          onRemove={() => { if (confirm(`Удалить позицию ${it.code}?`)) setSec(s.id, { items: s.items.filter((y) => y.id !== it.id) }); }} />,
                        open[it.id] ? (
                          <tr key={`${it.id}-c`} className="dp-comps-row"><td colSpan={cols}>
                            <div className="dp-comps">
                              <div className="dp-comps-title">Состав позиции {it.code} — материалы и работы (себестоимость)</div>
                              {it.comps.map((c, k) => {
                                const r = c.rateKey ? rateBy.get(c.rateKey) : undefined;
                                return (
                                  <div className="dp-comp" key={k}>
                                    <input className="in" aria-label="Описание" placeholder="Что входит: «МДФ 30 мм + шпон дуба + лак, 39,2 м²»" value={c.desc} onChange={(e) => setComp(s.id, it, k, { desc: e.target.value })} />
                                    {c.rateKey !== undefined && c.rateKey !== null ? (
                                      <ItemCombo value={c.rateKey} label="Ставка" groupItems={[]} allItems={rateItems} placeholder="ставка: начните вводить «шпон»"
                                        onPick={(key) => { const rr = rateBy.get(key); setComp(s.id, it, k, { rateKey: key, desc: c.desc || (rr?.name ?? '') }); }} />
                                    ) : (
                                      <label className="dp-own">своя цена<NumInput className="in" aria-label="Своя себестоимость за единицу, ₽" digits={2} value={c.price ?? 0} onValue={(n) => setComp(s.id, it, k, { price: Math.max(0, n) })} /><span>₽ за</span>
                                        <input className="in unit" aria-label="Единица" value={c.unit ?? 'шт'} onChange={(e) => setComp(s.id, it, k, { unit: e.target.value })} /></label>
                                    )}
                                    <label className="dp-q"><NumInput className="in" aria-label="Количество" value={c.qty} onValue={(n) => setComp(s.id, it, k, { qty: Math.max(0, n) })} /><span>{r ? r.unit : c.unit ?? ''}</span></label>
                                    {boss && <span className="dp-cost">{r?.cost != null ? `${num(input.budget && r.budgetCost ? r.budgetCost : r.cost)} ₽/${r.unit}${r.confirmed ? '' : ' · на глаз'}` : c.rateKey ? 'нет ставки' : ''}</span>}
                                    <button className="x" type="button" aria-label="Убрать строку состава" onClick={() => setItem(s.id, it.id, { comps: it.comps.filter((_, j) => j !== k) })}>×</button>
                                  </div>
                                );
                              })}
                              <div className="dp-comp-add">
                                <button className="link" type="button" onClick={() => setItem(s.id, it.id, { comps: [...it.comps, { desc: '', rateKey: '', qty: 1 }] })}>+ по ставке</button>
                                <button className="link" type="button" onClick={() => setItem(s.id, it.id, { comps: [...it.comps, { desc: '', qty: 1, unit: 'компл.', price: 0 }] })}>+ своя цена</button>
                              </div>
                              <textarea className="in" rows={2} placeholder="Примечание (внутреннее, в КП не идёт): откуда объём, что принято" value={it.note ?? ''} onChange={(e) => setItem(s.id, it.id, { note: e.target.value })} />
                              {!!x?.warnings.length && <div className="sub mark">{x.warnings.join(', ')}</div>}
                            </div>
                          </td></tr>
                        ) : null,
                      ];
                    })}
                  </tbody>
                </table></div>
                <button className="link dp-add" type="button" onClick={() => addItem(s)}>+ позиция</button>
              </div>
            );
          })}
          <button className="btn" type="button" onClick={addSection}>+ раздел</button>

          <div className="dp-notes">
            <label className="field">Принято нами (для страницы КП «Принятые размеры и расхождения»)
              <textarea className="in" rows={3} value={input.assumptions ?? ''} onChange={(e) => edit((d) => ({ ...d, assumptions: e.target.value }))} placeholder="Размеры и цены без данных в проекте; в таблицах они помечены звёздочкой" />
            </label>
            <label className="field">Расхождения в документах заказчика
              <textarea className="in" rows={3} value={input.discrepancies ?? ''} onChange={(e) => edit((d) => ({ ...d, discrepancies: e.target.value }))} />
            </label>
          </div>
          </>}
          </div>
        </div>

        <aside className="totals">
          <h2>Итог{input.budget ? ' · бюджетный' : ''}</h2>
          <div className="trow"><span>База (изделия)</span><b>{exact(view?.base)}</b></div>
          <div className="trow"><span>Монтаж</span><b>{exact(view?.montage)}</b></div>
          <div className="total"><span>База с монтажом — клиенту</span><b>{exact(view?.baseWithMontage)}</b></div>
          {!!view?.options && <div className="trow"><span>Опции<em>сверху</em></span><b>{exact(view.options)}</b></div>}
          {!!view?.variants && <div className="trow"><span>Варианты замены<em>вместо строк базы</em></span><b>{exact(view.variants)}</b></div>}
          {!!view?.appendix && <div className="trow small"><span>из них приложения</span><b>{exact(view.appendix)}</b></div>}
          {boss && view?.cost != null && (
            <>
              <div className="hr" />
              <div className="trow"><span>Себестоимость базы<em>руководитель</em></span><b>{exact(view.cost)}</b></div>
              <div className="trow"><span>Расходы {num(settings?.design?.expensesPct ?? 22)} %</span><b>{exact(view.expenses)}</b></div>
              <div className="trow"><span>Монтажники {num(settings?.design?.installersPct ?? 5)} %</span><b>{exact(view.installers)}</b></div>
              <div className="trow"><span>Чистая прибыль</span><b>{exact(view.profit)} · {num((view.profitPct ?? 0) * 100, 1)} %</b></div>
            </>
          )}
          <button className="btn solid" type="button" disabled={busy || !(view?.baseWithMontage)} onClick={() => makeKp()}>{busy ? 'Формируем…' : 'Сформировать КП'}</button>
          {(!!view?.unconfirmedRates.length || !!view?.warnings.length) && (
            <div className="warnlist">
              <span>Проверьте</span>
              {!!view?.unconfirmedRates.length && <div title={view.unconfirmedRates.map((k) => rateBy.get(k)?.name ?? k).join('\n')}>
                В проекте ставки «на глаз»: {view.unconfirmedRates.length}.{boss ? <> Подтвердите их в <Link to="/design-rates">«Ставках дизайна»</Link>.</> : ' Цена может уточниться — спросите руководителя.'}</div>}
              {view?.warnings.slice(0, 8).map((w, k) => <div key={k}>{w}</div>)}
              {(view?.warnings.length ?? 0) > 8 && <div>…и ещё {view!.warnings.length - 8}</div>}
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}

function ItemRow({ it, x, boss, opened, onToggle, onChange, onDup, onRemove }: {
  it: DesignItem; x: DesignItemView | undefined; boss: boolean; opened: boolean; onToggle: () => void;
  onChange: (p: Partial<DesignItem>) => void; onDup: () => void; onRemove: () => void;
}) {
  return (
    <tr className={x?.warnings.length ? 'bad' : undefined}>
      <td><input className="in dp-code" aria-label="Код позиции" value={it.code} onChange={(e) => onChange({ code: e.target.value })} /></td>
      <td><input className="in" aria-label="Позиция" placeholder="Название позиции" value={it.name} onChange={(e) => onChange({ name: e.target.value })} />
        <button className="link dp-toggle" type="button" onClick={onToggle}>{opened ? 'свернуть' : `состав · ${it.comps.length}`}</button></td>
      <td><select className="in" aria-label="Статус" value={it.status} onChange={(e) => onChange({ status: e.target.value as DesignStatus })}>
        {(Object.keys(STATUS) as DesignStatus[]).map((k) => <option key={k} value={k}>{STATUS[k]}</option>)}</select></td>
      <td><input className="in unit" aria-label="Единица" value={it.unit} onChange={(e) => onChange({ unit: e.target.value })} /></td>
      <td><input className="in rfq" aria-label="Объём по заявке" value={it.qtyText} onChange={(e) => onChange({ qtyText: e.target.value })} /></td>
      <td className="num"><NumInput className="in qty" aria-label="Принятый объём" value={it.qty} onValue={(n) => onChange({ qty: Math.max(0, n) })} /></td>
      <td><select className="in" aria-label="Кто делает" title={COEF_HINT} value={it.coef} onChange={(e) => onChange({ coef: e.target.value as DesignItem['coef'] })}>
        {(Object.keys(COEF_TITLES) as DesignItem['coef'][]).map((k) => <option key={k} value={k}>{COEF_TITLES[k]}</option>)}</select></td>
      <td className="num"><NumInput className="in pct" aria-label="Монтаж, %" digits={1} value={it.montagePct} onValue={(n) => onChange({ montagePct: Math.min(100, Math.max(0, n)) })} /></td>
      <td><input type="checkbox" aria-label="Принято нами" checked={!!it.assumed} onChange={(e) => onChange({ assumed: e.target.checked })} /></td>
      {boss && <td className="num">{x?.cost != null ? exact(x.cost) : '—'}</td>}
      <td className="num">{x?.unitPrice ? exact(x.unitPrice) : '—'}{x?.rateOnly && <span className="sub">только ставка</span>}</td>
      <td className="num">{x && !x.rateOnly ? exact(x.sum) : '—'}</td>
      <td className="num">{x?.montage ? exact(x.montage) : '—'}</td>
      <td className="nowrap"><button className="link" type="button" onClick={onDup}>копия</button><button className="x" type="button" aria-label={`Удалить позицию ${it.code}`} onClick={onRemove}>×</button></td>
    </tr>
  );
}
