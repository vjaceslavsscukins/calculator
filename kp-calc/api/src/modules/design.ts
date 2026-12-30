// Дизайн-проект: индивидуальные объекты по заявке и дизайн-проекту (разделы → позиции → состав по ставкам).
// Цена — только движок (computeDesign). Менеджер не видит себестоимость, коэффициенты, ставки в рублях, расходы и прибыль.
// КП из проекта — в общей таблице kps (снимок kind = 'design'): та же ссылка, отслеживание, «Утвердить», уведомления.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { budgetText, computeDesign } from '../../../engine/src/index.ts';
import type { DesignInput, DesignRate, DesignResult } from '../../../engine/src/index.ts';
import { tx } from '../lib/db.ts';
import { newToken } from '../lib/security.ts';
import { HttpError } from '../lib/view.ts';
import type { Role } from '../lib/view.ts';
import { UUID, fullName, notFound, scope, text } from '../core/shared.ts';
import type { User } from '../core/shared.ts';
import type { AppContext } from '../core/context.ts';
import { DEFAULT_COMPANY, kpNumber, normalizeCompany } from './kpdata.ts';

const EXAMPLE_FILE = fileURLToPath(new URL('../../../data/design-example.json', import.meta.url));
const STATUSES = ['base', 'option', 'variant'] as const;
const COEFS = ['own', 'sub', 'pass'] as const;
const num = (v: unknown, max = 1e9) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.min(v, max) : 0);
const str = (v: unknown, max = 300) => (typeof v === 'string' ? v.slice(0, max) : '');
const id = (v: unknown) => (typeof v === 'string' && /^[\w.-]{1,40}$/.test(v) ? v : crypto.randomUUID().slice(0, 12));

/** Проект от клиента: только известные поля, ограничения по размеру. */
export function cleanDesignInput(raw: any): DesignInput {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.sections)) throw new HttpError(400, 'Нет разделов проекта');
  let items = 0;
  const sections = raw.sections.slice(0, 60).map((s: any) => ({
    id: id(s?.id), code: str(s?.code, 10), name: str(s?.name, 200), sheet: str(s?.sheet, 100), about: str(s?.about, 3000), appendix: !!s?.appendix,
    items: (Array.isArray(s?.items) ? s.items : []).slice(0, 200).map((it: any) => {
      if (++items > 1500) throw new HttpError(413, 'Слишком много позиций: больше 1500');
      return {
        id: id(it?.id), code: str(it?.code, 12), name: str(it?.name, 300),
        status: STATUSES.includes(it?.status) ? it.status : 'base',
        unit: str(it?.unit, 20) || 'компл.', qtyText: str(it?.qtyText, 40), qty: num(it?.qty, 1e6),
        coef: COEFS.includes(it?.coef) ? it.coef : 'own', montagePct: num(it?.montagePct, 100),
        assumed: !!it?.assumed, note: str(it?.note, 2000),
        comps: (Array.isArray(it?.comps) ? it.comps : []).slice(0, 40).map((c: any) => {
          const comp: any = { desc: str(c?.desc, 300), qty: num(c?.qty, 1e6) };
          if (typeof c?.rateKey === 'string' && c.rateKey) comp.rateKey = c.rateKey.slice(0, 40);
          else { comp.unit = str(c?.unit, 20) || 'шт'; comp.price = num(c?.price); }
          return comp;
        }),
      };
    }),
  }));
  return { sections, budget: !!raw.budget, assumptions: str(raw.assumptions, 5000), discrepancies: str(raw.discrepancies, 5000) };
}

const boss = (role: Role) => role === 'owner' || role === 'head';

/** Что видит роль: менеджеру — без себестоимости, коэффициентов и прибыли. */
export function designViewFor(role: Role, r: DesignResult) {
  if (boss(role)) return r;
  return {
    items: r.items.map(({ cost, coef, ...x }) => x),
    sections: r.sections, base: r.base, montage: r.montage, baseWithMontage: r.baseWithMontage, options: r.options, variants: r.variants,
    appendix: r.appendix, warnings: r.warnings, unconfirmedRates: r.unconfirmedRates,
  };
}

const rateJson = (r: any, role: Role) => (boss(role)
  ? { key: r.key, name: r.name, unit: r.unit, cost: r.cost, budgetCost: r.budget_cost, budgetName: r.budget_name, confirmed: r.confirmed, note: r.note }
  : { key: r.key, name: r.name, unit: r.unit, confirmed: r.confirmed, budgetName: r.budget_name });

export async function registerDesign(app: FastifyInstance, ctx: AppContext): Promise<void> {
  const { pool, me, need, visibleClient, pricing, audit } = ctx;

  async function rates(db: pg.Pool | pg.PoolClient = pool): Promise<DesignRate[]> {
    const { rows } = await db.query('select * from design_rates order by sort, key');
    return rows.map((r) => ({ key: r.key, name: r.name, unit: r.unit, cost: r.cost, budgetCost: r.budget_cost, budgetName: r.budget_name, confirmed: r.confirmed }));
  }
  async function compute(input: DesignInput) {
    const { settings } = await pricing();
    return computeDesign(input, await rates(), settings.design);
  }
  async function visibleDesign(u: User, designId: unknown, db: pg.Pool | pg.PoolClient = pool) {
    if (typeof designId !== 'string' || !UUID.test(designId)) throw notFound();
    const params: unknown[] = [designId];
    const { rows: [r] } = await db.query(
      `select d.*, cl.name as client_name, cl.manager_id, cl.city_id, ub.first_name as ub_first, ub.last_name as ub_last
         from design_projects d join clients cl on cl.id = d.client_id left join users ub on ub.id = d.updated_by
        where d.id = $1 and ${scope(u, params)}`, params);
    if (!r) throw notFound();
    return r;
  }
  const designJson = (r: any) => ({
    id: r.id, clientId: r.client_id, clientName: r.client_name, title: r.title, input: r.input, total: r.total, rev: r.rev,
    updatedAt: r.updated_at, updatedBy: r.ub_first != null ? fullName(r.ub_first, r.ub_last) : null,
  });
  async function response(u: User, r: any) {
    const result = await compute(r.input);
    return { design: designJson(r), view: designViewFor(u.role, result) };
  }

  // ========== Ставки ==========
  app.get('/api/design-rates', async (req) => {
    const u = me(req);
    const { rows } = await pool.query('select * from design_rates order by sort, key');
    return { rates: rows.map((r) => rateJson(r, u.role)) };
  });

  const rateBody = (b: any) => {
    const name = text(b?.name, 300);
    if (!name) throw new HttpError(400, 'Укажите название ставки');
    const cost = typeof b?.cost === 'number' && Number.isFinite(b.cost) && b.cost >= 0 ? b.cost : null;
    if (cost == null) throw new HttpError(400, 'Укажите себестоимость');
    const budgetCost = b?.budgetCost == null || b.budgetCost === '' ? null : (typeof b.budgetCost === 'number' && b.budgetCost >= 0 ? b.budgetCost : null);
    return { name, unit: text(b?.unit, 20) || 'м²', cost, budgetCost, budgetName: text(b?.budgetName, 300) || null, confirmed: !!b?.confirmed, note: text(b?.note, 300) };
  };

  app.post('/api/design-rates', async (req: any) => {
    const u = need(req, 'owner', 'head');
    const x = rateBody(req.body);
    const key = text(req.body?.key, 40).replace(/[^\w.-]/g, '') || `r${Date.now().toString(36)}`;
    return tx(pool, async (c) => {
      if ((await c.query('select 1 from design_rates where key = $1', [key])).rowCount) throw new HttpError(409, `Ставка с ключом «${key}» уже есть`);
      const { rows: [{ s }] } = await c.query('select coalesce(max(sort), -1) + 1 as s from design_rates');
      const { rows: [r] } = await c.query(
        'insert into design_rates (key, name, unit, cost, budget_cost, budget_name, confirmed, note, sort) values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning *',
        [key, x.name, x.unit, x.cost, x.budgetCost, x.budgetName, x.confirmed, x.note, s]);
      await audit(c, u, 'Новая ставка дизайн-проекта', 'Прайс', { key, name: x.name, cost: x.cost });
      return { rate: rateJson(r, u.role) };
    });
  });

  app.patch('/api/design-rates/:key', async (req: any) => {
    const u = need(req, 'owner', 'head');
    const x = rateBody(req.body);
    return tx(pool, async (c) => {
      const { rows: [cur] } = await c.query('select * from design_rates where key = $1 for update', [text(req.params.key, 40)]);
      if (!cur) throw notFound();
      const { rows: [r] } = await c.query(
        'update design_rates set name = $2, unit = $3, cost = $4, budget_cost = $5, budget_name = $6, confirmed = $7, note = $8 where key = $1 returning *',
        [cur.key, x.name, x.unit, x.cost, x.budgetCost, x.budgetName, x.confirmed, x.note]);
      const changes: Record<string, unknown> = {};
      for (const [k, col] of [['cost', 'cost'], ['budgetCost', 'budget_cost'], ['confirmed', 'confirmed'], ['name', 'name']] as const) {
        if ((x as any)[k] !== cur[col]) changes[k] = { before: cur[col], after: (x as any)[k] };
      }
      if (Object.keys(changes).length) await audit(c, u, 'Изменение ставки дизайн-проекта', 'Прайс', { key: cur.key, name: cur.name, ...changes });
      return { rate: rateJson(r, u.role) };
    });
  });

  // ========== Проекты ==========
  app.get('/api/clients/:id/designs', async (req: any) => {
    const u = me(req);
    const cl = await visibleClient(u, typeof req.params.id === 'string' && UUID.test(req.params.id) ? req.params.id : (() => { throw notFound(); })());
    const { rows } = await pool.query(
      `select d.id, d.title, d.total, d.updated_at, (select count(*)::int from kps k where k.design_id = d.id) as kps
         from design_projects d where d.client_id = $1 order by d.updated_at desc`, [cl.id]);
    return { designs: rows.map((r) => ({ id: r.id, title: r.title, total: r.total, updatedAt: r.updated_at, kps: r.kps })) };
  });

  app.post('/api/designs', async (req: any) => {
    const u = me(req);
    const b = req.body ?? {};
    if (typeof b.clientId !== 'string' || !UUID.test(b.clientId)) throw new HttpError(400, 'Не выбран клиент');
    const cl = await visibleClient(u, b.clientId);
    let input: DesignInput = { sections: [{ id: 's01', code: '01', name: 'Раздел 1', items: [] }], budget: false };
    let title = text(b.title, 200);
    if (b.example) {
      const ex = JSON.parse(await readFile(EXAMPLE_FILE, 'utf8'));
      input = cleanDesignInput(ex.input);
      title = title || ex.title;
    }
    const result = await compute(input);
    const { rows: [r] } = await pool.query(
      'insert into design_projects (client_id, title, input, total, created_by, updated_by) values ($1,$2,$3,$4,$5,$5) returning id',
      [cl.id, title || 'Дизайн-проект', JSON.stringify(input), result.baseWithMontage, u.id]);
    await pool.query('update clients set updated_at = now() where id = $1', [cl.id]);
    return response(u, await visibleDesign(u, r.id));
  });

  app.get('/api/designs/:id', async (req: any) => {
    const u = me(req);
    return response(u, await visibleDesign(u, req.params.id));
  });

  /** Сохранение с rev: 409, если проект уже изменили в другом окне. Ответ — пересчёт движком. */
  app.put('/api/designs/:id', { bodyLimit: 3 * 1024 * 1024 }, async (req: any) => {
    const u = me(req);
    const b = req.body ?? {};
    if (!Number.isInteger(b.rev)) throw new HttpError(400, 'Нет версии проекта (rev)');
    const cur = await visibleDesign(u, req.params.id);
    const title = b.title !== undefined ? text(b.title, 200) || cur.title : cur.title;
    const input = b.input !== undefined ? cleanDesignInput(b.input) : cur.input;
    const result = await compute(input);
    const { rowCount } = await pool.query(
      'update design_projects set title = $1, input = $2, total = $3, rev = rev + 1, updated_by = $4, updated_at = now() where id = $5 and rev = $6',
      [title, JSON.stringify(input), result.baseWithMontage, u.id, cur.id, b.rev]);
    if (!rowCount) throw new HttpError(409, 'Проект уже изменили. Обновите страницу, чтобы не затереть чужие правки');
    return { design: designJson(await visibleDesign(u, cur.id)), view: designViewFor(u.role, result) };
  });

  app.post('/api/designs/:id/copy', async (req: any) => {
    const u = me(req);
    const cur = await visibleDesign(u, req.params.id);
    const { rows: [r] } = await pool.query(
      'insert into design_projects (client_id, title, input, total, created_by, updated_by) values ($1,$2,$3,$4,$5,$5) returning id',
      [cur.client_id, `${cur.title} (копия)`.slice(0, 200), JSON.stringify(cur.input), cur.total, u.id]);
    return response(u, await visibleDesign(u, r.id));
  });

  // ========== КП из дизайн-проекта ==========
  app.post('/api/designs/:id/kp', async (req: any) => {
    const u = me(req);
    const d = await visibleDesign(u, req.params.id);
    const b = req.body ?? {};
    const theme = b.theme === 'light' ? 'light' : 'dark';
    const today = new Date().toISOString().slice(0, 10);
    const validUntil = typeof b.validUntil === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.validUntil) && b.validUntil >= today
      ? b.validUntil : new Date(Date.now() + 14 * 86400_000).toISOString().slice(0, 10);
    const input = d.input as DesignInput;
    const result = await compute(input);
    if (!(result.baseWithMontage > 0)) throw new HttpError(400, 'В проекте нет позиций в базе с ценой');
    const { settings } = await pricing();
    const bud = !!input.budget;
    const byId = new Map(result.items.map((x) => [x.id, x]));
    const T = (s: string) => (bud ? budgetText(s) : s);
    const kpId = await tx(pool, async (db) => {
      const cl = await visibleClient(u, d.client_id, db);
      let number: number, version = 1;
      if (b.baseKpId) {
        if (!UUID.test(String(b.baseKpId))) throw new HttpError(400, 'Исходное КП не найдено');
        const params: unknown[] = [String(b.baseKpId), d.id];
        const { rows: [base] } = await db.query(`select k.number from kps k join clients cl on cl.id = k.client_id where k.id = $1 and k.design_id = $2 and ${scope(u, params)}`, params);
        if (!base) throw new HttpError(400, 'Исходное КП не найдено');
        number = base.number;
        await db.query('select pg_advisory_xact_lock(482100, $1)', [number]);
        version = (await db.query('select max(version)::int as v from kps where number = $1', [number])).rows[0].v + 1;
      } else {
        number = (await db.query(`select nextval('kp_number_seq')::int as n`)).rows[0].n;
      }
      const { rows: [mgr] } = await db.query(`select u.first_name, u.last_name, u.position, u.phone, ci.name as city from users u left join cities ci on ci.id = u.city_id where u.id = $1`, [cl.manager_id]);
      const { rows: [co] } = await db.query('select data from company where id = 1');
      const snapshot = {
        kind: 'design',
        designId: d.id,
        number: kpNumber(number), version, createdAt: new Date().toISOString(), validUntil, theme, roundTo: 1,
        client: { name: cl.name, city: cl.city_name ?? '' },
        manager: { name: fullName(mgr?.first_name, mgr?.last_name), position: mgr?.position ?? '', phone: mgr?.phone ?? '', city: mgr?.city ?? cl.city_name ?? '' },
        company: normalizeCompany(co?.data ?? DEFAULT_COMPANY),
        title: T(d.title), budget: bud,
        montageNote: `монтаж ${settings.design.montagePct} % от стоимости изделий`,
        sections: input.sections.map((s) => ({
          code: s.code, name: s.name, sheet: s.sheet ?? '', about: T(s.about ?? ''), appendix: !!s.appendix,
          totals: result.sections.find((t) => t.id === s.id),
          items: s.items.map((it) => {
            const x = byId.get(it.id)!;
            return {
              code: it.code, name: T(it.name), status: it.status, unit: it.unit, qtyText: it.qtyText, qty: it.qty,
              unitPrice: x.unitPrice, sum: x.sum, montagePct: it.montagePct, montage: x.montage, total: x.total, rateOnly: x.rateOnly,
              // примечание позиции — внутреннее (там бывают ставки себестоимости), в КП клиенту не идёт
              assumed: !!it.assumed, note: '', comps: it.comps.map((c) => T(c.desc)).filter(Boolean),
            };
          }),
        })),
        totals: { base: result.base, montage: result.montage, baseWithMontage: result.baseWithMontage, options: result.options, variants: result.variants, appendix: result.appendix },
        assumptions: input.assumptions ?? '', discrepancies: input.discrepancies ?? '',
        // для реестров КП и списков: одно «изделие» — проект целиком
        items: [{ title: T(d.title) }],
      };
      const { rows: [r] } = await db.query(
        `insert into kps (number, version, client_id, token, snapshot, total, theme, valid_until, created_by, design_id) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id`,
        [number, version, cl.id, newToken(), JSON.stringify(snapshot), result.baseWithMontage, theme, validUntil, u.id, d.id]);
      await db.query('update clients set updated_at = now() where id = $1', [cl.id]);
      return r.id as string;
    });
    return { kpId };
  });
}
