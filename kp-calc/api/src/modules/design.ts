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
import { UUID, fullName, likeArg, notFound, scope, text } from '../core/shared.ts';
import type { User } from '../core/shared.ts';
import type { AppContext } from '../core/context.ts';
import { DEFAULT_COMPANY, kpNumber, normalizeCompany } from './kpdata.ts';
import { createStorage } from '../lib/storage.ts';
import { AiError } from '../lib/ai.ts';
import { askDesignAi, buildMessages, designAiConfigured } from '../lib/designai.ts';
import type { ChatMessage, DesignAiEnv } from '../lib/designai.ts';

const MAX_FILE = 30 * 1024 * 1024;
const MAX_FILES_TOTAL = 60 * 1024 * 1024;
/** Тип файла проекта по первым байтам: PDF или картинка. */
function sniffFile(b: Buffer): 'application/pdf' | 'image/png' | 'image/jpeg' | 'image/webp' | null {
  if (b.length > 4 && b.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 12 && b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  return null;
}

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
          // строка «по ставке» (ставка может быть ещё не выбрана — тогда пустой ключ и предупреждение «нет цены»)
          if (typeof c?.rateKey === 'string') comp.rateKey = c.rateKey.slice(0, 40);
          // цены нет (нейросеть не знает) — оставляем пустой: движок покажет «Нет цены»
          else { comp.unit = str(c?.unit, 20) || 'шт'; if (typeof c?.price === 'number' && Number.isFinite(c.price) && c.price >= 0) comp.price = Math.min(c.price, 1e9); }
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
  const env = (ctx.opts.env ?? process.env) as DesignAiEnv & Record<string, string | undefined>;
  const storage = createStorage(pool, env);
  app.addContentTypeParser('application/pdf', { parseAs: 'buffer' }, (req, body, done) => done(null, body));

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
    chat: r.chat ?? [], aiStatus: aiStatus(r), aiError: r.ai_error ?? null, aiReady: designAiConfigured(env),
  });
  /** «Думает» дольше 10 минут — сервер перезапускался, ответа не будет. */
  const aiStatus = (r: any) => (r.ai_status === 'thinking' && r.ai_started_at && Date.now() - new Date(r.ai_started_at).getTime() > 10 * 60_000 ? 'error' : r.ai_status ?? 'idle');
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
  /** Реестр дизайн-проектов (видимых пользователю) — на странице «Расчёты». */
  app.get('/api/designs', async (req: any) => {
    const u = me(req);
    const q = text(req.query?.q, 100);
    const params: unknown[] = [];
    let extra = '';
    if (q) { params.push(likeArg(q)); extra = ` and (d.title ilike $${params.length} or cl.name ilike $${params.length})`; }
    const { rows } = await pool.query(
      `select d.id, d.title, d.total, d.updated_at, d.client_id, cl.name as client_name, m.first_name as m_first, m.last_name as m_last, ci.name as city_name,
              (select count(*)::int from kps k where k.design_id = d.id) as kps
         from design_projects d join clients cl on cl.id = d.client_id left join users m on m.id = cl.manager_id left join cities ci on ci.id = cl.city_id
        where ${scope(u, params)}${extra} order by d.updated_at desc limit 300`, params);
    return { designs: rows.map((r) => ({ id: r.id, title: r.title, total: r.total, updatedAt: r.updated_at, kps: r.kps, clientId: r.client_id, clientName: r.client_name, managerName: fullName(r.m_first, r.m_last), cityName: r.city_name ?? '' })) };
  });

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

  // ========== Файлы проекта ==========
  const fileJson = (f: any) => ({ id: f.id, name: f.name, mime: f.mime, size: f.size, createdAt: f.created_at });

  app.get('/api/designs/:id/files', async (req: any) => {
    const u = me(req);
    const d = await visibleDesign(u, req.params.id);
    const { rows } = await pool.query('select id, name, mime, size, created_at from design_files where design_id = $1 order by created_at', [d.id]);
    return { files: rows.map(fileJson) };
  });

  /** Загрузка файла телом запроса (PDF, PNG, JPG, WebP), имя — в ?name=. */
  app.post('/api/designs/:id/files', { bodyLimit: MAX_FILE + 1024 }, async (req: any) => {
    const u = me(req);
    const d = await visibleDesign(u, req.params.id);
    const data = req.body;
    if (!Buffer.isBuffer(data) || !data.length) throw new HttpError(400, 'Пустой файл');
    const mime = sniffFile(data);
    if (!mime) throw new HttpError(400, 'Нужен PDF или картинка PNG, JPG, WebP');
    if (data.length > MAX_FILE) throw new HttpError(413, 'Файл больше 30 МБ');
    const { rows: [{ total }] } = await pool.query('select coalesce(sum(size), 0)::bigint as total from design_files where design_id = $1', [d.id]);
    if (Number(total) + data.length > MAX_FILES_TOTAL) throw new HttpError(413, 'Файлы проекта вместе больше 60 МБ: уберите лишние листы');
    const name = (typeof req.query?.name === 'string' ? req.query.name : '').replace(/[\\/\u0000-\u001f]/g, '').slice(0, 200) || (mime === 'application/pdf' ? 'проект.pdf' : 'лист');
    const id = crypto.randomUUID();
    if (storage.kind === 's3') await storage.put(`design-${id}`, data, mime);
    const { rows: [f] } = await pool.query(
      'insert into design_files (id, design_id, name, mime, size, storage, data, created_by) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id, name, mime, size, created_at',
      [id, d.id, name, mime, data.length, storage.kind, storage.kind === 's3' ? null : data, u.id]);
    return { file: fileJson(f) };
  });

  app.delete('/api/designs/:id/files/:fileId', async (req: any) => {
    const u = me(req);
    const d = await visibleDesign(u, req.params.id);
    if (typeof req.params.fileId !== 'string' || !UUID.test(req.params.fileId)) throw notFound();
    const { rowCount } = await pool.query('delete from design_files where id = $1 and design_id = $2', [req.params.fileId, d.id]);
    if (!rowCount) throw notFound();
    return { ok: true };
  });

  app.get('/api/designs/:id/files/:fileId', async (req: any, reply) => {
    const u = me(req);
    const d = await visibleDesign(u, req.params.id);
    if (typeof req.params.fileId !== 'string' || !UUID.test(req.params.fileId)) throw notFound();
    const { rows: [f] } = await pool.query('select * from design_files where id = $1 and design_id = $2', [req.params.fileId, d.id]);
    if (!f) throw notFound();
    const data = f.storage === 's3' ? await storage.get(`design-${f.id}`, 's3') : f.data;
    if (!data) throw notFound();
    reply.header('content-disposition', `inline; filename*=UTF-8''${encodeURIComponent(f.name)}`);
    reply.header('x-content-type-options', 'nosniff');
    return reply.type(f.mime).send(data);
  });

  async function loadFiles(designId: string) {
    const { rows } = await pool.query('select * from design_files where design_id = $1 order by created_at', [designId]);
    const out = [];
    for (const f of rows) {
      const data = f.storage === 's3' ? await storage.get(`design-${f.id}`, 's3') : f.data;
      if (data) out.push({ name: f.name, mime: f.mime, data });
    }
    return out;
  }

  // ========== Чат с нейросетью ==========
  /** Сообщение менеджера → нейросеть отвечает в фоне (ответ бывает долгим); интерфейс опрашивает GET /api/designs/:id. */
  app.post('/api/designs/:id/chat', { bodyLimit: 64 * 1024 }, async (req: any) => {
    const u = me(req);
    const d = await visibleDesign(u, req.params.id);
    const msg = text(req.body?.text, 4000);
    if (!msg) throw new HttpError(400, 'Напишите сообщение');
    if (!designAiConfigured(env)) throw new HttpError(503, 'Нейросеть не подключена: нужен ключ AITUNNEL_API_KEY в настройках сервера');
    if (aiStatus(d) === 'thinking') throw new HttpError(409, 'Нейросеть ещё отвечает на прошлое сообщение');
    const entry: ChatMessage = { role: 'user', text: msg, at: new Date().toISOString(), by: fullName(u.firstName, u.lastName) };
    const { rowCount } = await pool.query(
      `update design_projects set chat = chat || $2::jsonb, ai_status = 'thinking', ai_error = null, ai_started_at = now(), updated_at = now() where id = $1 and (ai_status <> 'thinking' or ai_started_at < now() - interval '10 minutes')`,
      [d.id, JSON.stringify([entry])]);
    if (!rowCount) throw new HttpError(409, 'Нейросеть ещё отвечает на прошлое сообщение');
    void runAi(d.id, u.id).catch((e) => app.log.error(e, 'дизайн-проект: ошибка нейросети'));
    return response(u, await visibleDesign(u, d.id));
  });

  async function runAi(designId: string, userId: string) {
    try {
      const { rows: [d] } = await pool.query('select input, chat from design_projects where id = $1', [designId]);
      const { rows: rateRows } = await pool.query('select key, name, unit, budget_name from design_rates order by sort, key');
      const files = await loadFiles(designId);
      const hasProject = (d.input?.sections ?? []).some((s: any) => s.items?.length);
      const ans = await askDesignAi(env, buildMessages(rateRows.map((r) => ({ key: r.key, name: r.name, unit: r.unit, budgetName: r.budget_name })), files, d.chat, hasProject ? d.input : null));
      let input = d.input;
      let replyText = ans.reply;
      if (ans.project) {
        try {
          input = cleanDesignInput(ans.project);
          const res = await compute(input);
          const missing = res.items.filter((x) => x.warnings.length).length;
          const n = input.sections.reduce((a, s) => a + s.items.length, 0);
          replyText += `\n\nСобрано: ${input.sections.length} разд., ${n} поз.${missing ? ` Без цены или ставки: ${missing} — уточните в чате или в «Позициях».` : ''}`;
        } catch (e: any) {
          input = d.input;
          replyText += `\n\n(Не удалось принять расчёт: ${e?.message ?? 'ошибка формата'}. Попросите собрать ещё раз.)`;
        }
      }
      const total = (await compute(input)).baseWithMontage;
      const entry: ChatMessage = { role: 'assistant', text: replyText, at: new Date().toISOString() };
      await pool.query(
        `update design_projects set input = $2, total = $3, chat = chat || $4::jsonb, rev = rev + $5, ai_status = 'idle', ai_error = null, updated_by = $6, updated_at = now() where id = $1`,
        [designId, JSON.stringify(input), total, JSON.stringify([entry]), ans.project ? 1 : 0, userId]);
    } catch (e: any) {
      const msg = e instanceof AiError || e instanceof HttpError ? e.message : 'Ошибка при обращении к нейросети';
      await pool.query(`update design_projects set ai_status = 'error', ai_error = $2 where id = $1`, [designId, msg]);
      if (!(e instanceof AiError)) throw e;
    }
  }
}
