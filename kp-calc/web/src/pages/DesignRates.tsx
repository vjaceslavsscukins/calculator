// Ставки себестоимости дизайн-проекта (₽ за м², м.п., шт): правят владелец и руководитель.
// «На глаз» — ставка не подтверждена; в проектах с такими ставками справа предупреждение.
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { api, type DesignRateView } from '../api.ts';
import { ErrorNote } from '../components/Layout.tsx';
import { NumInput } from '../components/NumInput.tsx';
import { errText } from '../format.ts';

export function DesignRatesPage() {
  const [rates, setRates] = useState<DesignRateView[] | null>(null);
  const [q, setQ] = useState('');
  const [onlyUnconfirmed, setOnlyUnconfirmed] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  useEffect(() => { api.designRates().then((r) => setRates(r.rates)).catch((x) => setErr(errText(x))); }, []);
  const list = useMemo(() => (rates ?? []).filter((r) => (!onlyUnconfirmed || !r.confirmed) && (!q.trim() || `${r.key} ${r.name}`.toLowerCase().includes(q.trim().toLowerCase()))), [rates, q, onlyUnconfirmed]);
  const put = (r: DesignRateView) => setRates((cur) => cur && (cur.some((x) => x.key === r.key) ? cur.map((x) => (x.key === r.key ? r : x)) : [...cur, r]));
  const unconfirmed = (rates ?? []).filter((r) => !r.confirmed).length;

  return (
    <section className="view">
      <div className="head">
        <div><div className="eyebrow">Руководитель и владелец</div><h1>Ставки дизайна</h1></div>
        <div className="actions"><button className="btn" type="button" onClick={() => setAdding((v) => !v)}>+ ставка</button></div>
      </div>
      <p className="lead">Себестоимость за единицу для дизайн-проектов (без коэффициента). «Бюджет» — ставка в бюджетном варианте (плёнка или HPL вместо шпона). Менеджеры видят только названия.{rates ? ` Не подтверждено: ${unconfirmed} из ${rates.length}.` : ''}</p>
      <ErrorNote text={err} />
      {adding && <AddRate onAdded={(r) => { put(r); setAdding(false); }} />}
      <div className="form-row">
        <label className="field wide">Поиск<input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="шпон, МДФ 16, v16…" /></label>
        <label className="check"><input type="checkbox" checked={onlyUnconfirmed} onChange={(e) => setOnlyUnconfirmed(e.target.checked)} /> только «на глаз»</label>
      </div>
      <div className="panel">
        <table className="tab">
          <thead><tr><th>Ключ</th><th>Отделка / работа</th><th>Ед.</th><th className="num">Себестоимость, ₽</th><th className="num">Бюджет, ₽</th><th>Подтверждена</th><th /></tr></thead>
          <tbody>
            {list.map((r) => <RateRow key={r.key} r={r} onSaved={put} />)}
            {rates && !list.length && <tr><td colSpan={7} className="empty">Ничего не нашли.</td></tr>}
            {!rates && !err && <tr><td colSpan={7} className="empty">Загружаем…</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function RateRow({ r, onSaved }: { r: DesignRateView; onSaved: (r: DesignRateView) => void }) {
  const [d, setD] = useState(r);
  const [state, setState] = useState<string>('');
  useEffect(() => setD(r), [r]);
  const dirty = d.name !== r.name || d.unit !== r.unit || d.cost !== r.cost || (d.budgetCost ?? null) !== (r.budgetCost ?? null) || d.confirmed !== r.confirmed;
  const save = async (next = d) => {
    setState('сохраняем…');
    try { const x = await api.saveDesignRate(r.key, next); onSaved(x.rate); setState('сохранено'); } catch (e) { setState(errText(e)); }
  };
  return (
    <tr className={r.confirmed ? undefined : 'warn-row'}>
      <td className="code">{r.key}</td>
      <td><input className="in" aria-label="Название" value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} />{r.note && <span className="sub">{r.note}</span>}</td>
      <td><input className="in unit" aria-label="Единица" value={d.unit} onChange={(e) => setD({ ...d, unit: e.target.value })} /></td>
      <td className="num"><NumInput className="in price" aria-label={`Себестоимость: ${r.name}`} digits={2} value={d.cost ?? 0} onValue={(n) => setD({ ...d, cost: Math.max(0, n) })} /></td>
      <td className="num"><NumInput className="in price" aria-label={`Бюджетная ставка: ${r.name}`} digits={2} value={d.budgetCost ?? 0} onValue={(n) => setD({ ...d, budgetCost: n > 0 ? n : null })} /></td>
      <td><label className="check small"><input type="checkbox" checked={d.confirmed} onChange={(e) => { const n = { ...d, confirmed: e.target.checked }; setD(n); save(n); }} /> {d.confirmed ? 'да' : 'на глаз'}</label></td>
      <td className="nowrap">{dirty && <button className="btn small" type="button" onClick={() => save()}>Сохранить</button>}<span className="sub">{state}</span></td>
    </tr>
  );
}

function AddRate({ onAdded }: { onAdded: (r: DesignRateView) => void }) {
  const [name, setName] = useState('');
  const [unit, setUnit] = useState('м²');
  const [cost, setCost] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !(cost > 0)) { setErr('Укажите название и себестоимость.'); return; }
    try { const r = await api.addDesignRate({ name: name.trim(), unit, cost, confirmed: true }); onAdded(r.rate); } catch (x) { setErr(errText(x)); }
  };
  return (
    <form className="inline-form" onSubmit={submit}>
      <label className="field wide">Отделка / работа<input value={name} onChange={(e) => setName(e.target.value)} placeholder="МДФ 22 мм + шпон ореха + лак" autoFocus /></label>
      <label className="field">Ед.<input value={unit} onChange={(e) => setUnit(e.target.value)} /></label>
      <label className="field">Себестоимость, ₽<NumInput digits={2} value={cost} onValue={setCost} /></label>
      <button className="btn solid" type="submit">Добавить ставку</button>
      <ErrorNote text={err} />
    </form>
  );
}
