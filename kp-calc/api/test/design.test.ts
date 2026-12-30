// Дизайн-проект: ставки, проекты у клиента, права (менеджер не видит себестоимость), расчёт на эталоне, КП и страница клиента.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { buildApp } from '../src/app.ts';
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
    const reg = (await m1.get('/api/designs?q=' + encodeURIComponent('Заказчик'))).body.designs;
    assert.equal(reg.length, 1);
    assert.equal(reg[0].clientName, 'Заказчик объекта');
    assert.equal((await m2.get('/api/designs')).body.designs.length, 0, 'чужой менеджер не видит в реестре');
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

  test('чат: файл проекта, нейросеть спрашивает, потом собирает проект; движок считает; КП; без ключа — понятная ошибка', async () => {
    const d = (await m1.post('/api/designs', { clientId: client, title: 'Квартира' })).body.design;
    assert.equal((await m1.post(`/api/designs/${d.id}/chat`, { text: 'Разбери проект' })).status, 503, 'без ключа нейросети');
    const pdf = Buffer.from('%PDF-1.4\n% тестовый проект\n');
    const up = await m1.upload(`/api/designs/${d.id}/files?name=${encodeURIComponent('ТЗ кухня.pdf')}`, pdf, 'application/pdf');
    assert.equal(up.status, 200, up.raw);
    assert.equal(up.body.file.name, 'ТЗ кухня.pdf');
    assert.equal((await m1.upload(`/api/designs/${d.id}/files`, Buffer.from('hello'), 'application/octet-stream')).status, 400);
    assert.equal((await m2.get(`/api/designs/${d.id}/files`)).status, 404);

    const calls: any[] = [];
    const answers = [
      { reply: '1. Фасады — шпон дуба? (по умолчанию да)', project: null },
      { reply: 'Собрал кухню.', project: { sections: [{ code: '01', name: 'Кухня', items: [
        { code: '01.01', name: 'Фасады кухни', status: 'base', unit: 'компл.', qtyText: '1 компл.', qty: 1, coef: 'own', montagePct: 10, comps: [{ desc: 'Фасады шпон, 10 м²', rateKey: 'v16', qty: 10 }] },
        { code: '01.02', name: 'Доставка', status: 'base', unit: 'компл.', qtyText: '1', qty: 1, coef: 'pass', montagePct: 0, comps: [{ desc: 'Доставка', unit: 'рейс', qty: 1, price: null }] },
      ] }] } },
    ];
    const gw = createServer((req, res) => {
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', () => {
        calls.push(JSON.parse(body));
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ choices: [{ message: { content: '```json\n' + JSON.stringify(answers[calls.length - 1]) + '\n```' } }] }));
      });
    });
    await new Promise<void>((r) => gw.listen(0, '127.0.0.1', r));
    const app2 = await buildApp({ pool: ctx.pool, env: { AI_TEXT_API_URL: `http://127.0.0.1:${(gw.address() as AddressInfo).port}/v1`, AI_TEXT_API_KEY: 'k', AI_TEXT_MODEL: 'text', AI_DESIGN_MODEL: 'vision' } });
    const wait = async (a: any) => { for (let i = 0; i < 100; i++) { const r = (await a.get(`/api/designs/${d.id}`)).body; if (r.design.aiStatus !== 'thinking') return r; await new Promise((x) => setTimeout(x, 30)); } throw new Error('нейросеть не ответила'); };
    // одной переменной AITUNNEL_API_KEY достаточно: адрес AITunnel и Claude по умолчанию
    const { designAiSettings } = await import('../src/lib/designai.ts');
    assert.deepEqual(designAiSettings({ AITUNNEL_API_KEY: 'k' }), { url: 'https://api.aitunnel.ru/v1', key: 'k', model: 'claude-sonnet-5.6' });
    try {
      const a = agent(app2);
      await a.login('dp1@kp.local', 'password-123');
      const s1 = await a.post(`/api/designs/${d.id}/chat`, { text: 'Разбери проект' });
      assert.equal(s1.status, 200, s1.raw);
      let r = await wait(a);
      assert.equal(r.design.aiStatus, 'idle', r.design.aiError);
      assert.equal(r.design.chat.length, 2);
      assert.match(r.design.chat[1].text, /шпон дуба/);
      const first = calls[0];
      assert.equal(first.model, 'vision');
      assert.match(first.messages[0].content, /v16 \| МДФ 16\/18 мм \+ шпон дуба/);
      assert.ok(!/17000|17 000|3,06|себестоимость, ₽/.test(first.messages[0].content), 'нейросеть не получает себестоимость и коэффициенты');
      assert.equal(first.messages[1].content[1].type, 'file');
      assert.match(first.messages[1].content[1].file.file_data, /^data:application\/pdf;base64,/);
      assert.ok(!JSON.stringify(first).includes('Заказчик объекта'), 'имя клиента нейросети не уходит');

      await a.post(`/api/designs/${d.id}/chat`, { text: 'да, считай' });
      r = await wait(a);
      assert.equal(calls[1].messages.length, 5, 'система + файлы + 3 сообщения переписки');
      assert.equal(r.design.input.sections[0].items.length, 2);
      // 10 м² × 17 000 × 3,06 = 520 200 → 520 200; монтаж 10 % = 52 020
      assert.equal(r.view.baseWithMontage, 572220);
      assert.match(r.design.chat[3].text, /Без цены или ставки: 1/);
      assert.ok(r.view.warnings.some((w: string) => /Нет цены/.test(w)));
      assert.ok(!('cost' in r.view), 'менеджер без себестоимости');
      const k = await a.post(`/api/designs/${d.id}/kp`, {});
      assert.equal(k.status, 200, k.raw);
    } finally { await app2.close(); gw.close(); }
  });
});
