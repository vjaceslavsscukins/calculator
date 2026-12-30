// Дизайн-проект: ставки, проекты у клиента, права (менеджер не видит себестоимость), расчёт на эталоне, КП и страница клиента.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { OWNER, SKIP, agent, keysDeep, makeUser, setup } from './helpers.ts';
import type { Agent, Ctx } from './helpers.ts';

describe('дизайн-проект', { skip: SKIP }, () => {
  let ctx: Ctx, owner: Agent, head: Agent, m1: Agent, m2: Agent, client: string, designId: string;

  before(async () => {
    ctx = await setup();
    owner = agent(ctx.app);
    await owner.login(OWNER.email, OWNER.password);
    const msk = (await owner.get('/api/meta')).body.cities.find((c: any) => c.name === 'Москва').id;
    m1 = (await makeUser(ctx.app, owner, { firstName: 'Мария', lastName: 'Петрова', email: 'dp1@kp.local', role: 'manager', cityId: msk })).agent;
    m2 = (await makeUser(ctx.app, owner, { firstName: 'Михаил', email: 'dp2@kp.local', role: 'manager', cityId: msk })).agent;
    head = (await makeUser(ctx.app, owner, { firstName: 'Елена', email: 'dph@kp.local', role: 'head', cityId: msk })).agent;
    client = (await m1.post('/api/clients', { name: 'Заказчик объекта', phone: '+7 900 000-00-01' })).body.client.id;
  });
  after(async () => { await ctx?.close(); });

  test('ставки: загружены из файла; менеджер видит названия без рублей; правят руководитель и владелец', async () => {
    const all = (await owner.get('/api/design-rates')).body.rates;
    assert.equal(all.length, 38);
    const v16 = all.find((r: any) => r.key === 'v16');
    assert.equal(v16.cost, 17000);
    assert.equal(v16.budgetCost, 8500);
    assert.equal(v16.confirmed, true);
    const mine = (await m1.get('/api/design-rates')).body.rates;
    assert.equal(mine.length, 38);
    assert.ok(!keysDeep(mine).has('cost') && !keysDeep(mine).has('budgetCost'), 'менеджер не видит ставки в рублях');
    assert.equal((await m1.patch('/api/design-rates/v16', { ...v16, cost: 1 })).status, 403);
    const p = await head.patch('/api/design-rates/mdf16', { name: 'МДФ 16 мм без отделки, раскрой', unit: 'м²', cost: 3000, confirmed: true });
    assert.equal(p.status, 200, p.raw);
    assert.equal(p.body.rate.confirmed, true);
    const n = await owner.post('/api/design-rates', { key: 'test1', name: 'Тестовая ставка', unit: 'шт', cost: 100 });
    assert.equal(n.status, 200, n.raw);
    assert.equal((await owner.post('/api/design-rates', { key: 'test1', name: 'Дубль', unit: 'шт', cost: 1 })).status, 409);
  });

  test('проект по примеру: итог как в эталонном xlsx; менеджер без себестоимости и прибыли; владелец видит прибыль', async () => {
    await head.patch('/api/design-rates/mdf16', { name: 'МДФ 16 мм без отделки, раскрой', unit: 'м²', cost: 3000, confirmed: false });
    const r = await m1.post('/api/designs', { clientId: client, example: true });
    assert.equal(r.status, 200, r.raw);
    designId = r.body.design.id;
    assert.equal(r.body.view.baseWithMontage, 28192348);
    assert.equal(r.body.view.options, 2651517);
    assert.equal(r.body.view.variants, 6981371);
    const keys = keysDeep(r.body.view);
    for (const k of ['cost', 'coef', 'expenses', 'profit', 'profitPct', 'installers']) assert.ok(!keys.has(k), `менеджер не видит ${k}`);
    const o = (await owner.get(`/api/designs/${designId}`)).body.view;
    assert.equal(o.cost, 8588875);
    assert.equal(o.expenses, 6202317);
    assert.ok(o.profit > 0);
    assert.equal((await m2.get(`/api/designs/${designId}`)).status, 404, 'чужой менеджер не видит');
    const list = (await m1.get(`/api/clients/${client}/designs`)).body.designs;
    assert.equal(list.length, 1);
    assert.equal(list[0].total, 28192348);
  });

  test('сохранение: бюджетный вариант пересчитывается; rev и 409; мусор в данных отсекается', async () => {
    const cur = (await m1.get(`/api/designs/${designId}`)).body.design;
    const s = await m1.put(`/api/designs/${designId}`, { rev: cur.rev, input: { ...cur.input, budget: true, sections: cur.input.sections.map((x: any) => ({ ...x, hack: 1 })) } });
    assert.equal(s.status, 200, s.raw);
    assert.equal(s.body.view.baseWithMontage, 17533483);
    assert.equal(s.body.design.total, 17533483);
    assert.ok(!('hack' in s.body.design.input.sections[0]));
    assert.equal((await m1.put(`/api/designs/${designId}`, { rev: cur.rev, input: cur.input })).status, 409);
    const back = await m1.put(`/api/designs/${designId}`, { rev: s.body.design.rev, input: { ...cur.input, budget: false } });
    assert.equal(back.body.view.baseWithMontage, 28192348);
    assert.equal((await m1.put(`/api/designs/${designId}`, { rev: back.body.design.rev, input: { sections: 'x' } })).status, 400);
  });

  test('КП из проекта: снимок, страница клиента с разделами и итогом, без себестоимости; новая версия; реестр КП', async () => {
    const k = await m1.post(`/api/designs/${designId}/kp`, { theme: 'dark' });
    assert.equal(k.status, 200, k.raw);
    const det = (await m1.get(`/api/kp/${k.body.kpId}`)).body;
    assert.equal(det.kp.total, 28192348);
    assert.equal(det.snapshot.kind, 'design');
    const html = (await agent(ctx.app).get(det.kp.url.replace(/^https?:\/\/[^/]+/, ''))).raw;
    assert.match(html, /Состав предложения/);
    assert.match(html, /Итоговая стоимость/);
    assert.match(html, /28\s?192\s?348/);
    assert.match(html, /Условия сотрудничества/);
    assert.match(html, /Утвердить проект/);
    assert.ok(!/себестоим|3,06|expenses|"cost"|прибыл/i.test(html), 'на странице клиента нет себестоимости и прибыли');
    const v2 = await m1.post(`/api/designs/${designId}/kp`, { baseKpId: k.body.kpId });
    assert.equal(v2.status, 200, v2.raw);
    const d2 = (await m1.get(`/api/kp/${v2.body.kpId}`)).body;
    assert.equal(d2.kp.number, det.kp.number);
    assert.equal(d2.kp.version, 2);
    const kps = (await owner.get('/api/kps')).body.kps;
    assert.ok(kps.some((x: any) => x.id === v2.body.kpId && x.items[0].startsWith('Пример')));
    assert.equal((await m2.post(`/api/designs/${designId}/kp`, {})).status, 404);
  });
});
