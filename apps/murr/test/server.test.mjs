import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';

let base, server, dir;
before(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'murr-'));
  Object.assign(process.env, { DATA_DIR: dir, ADMIN_TOKEN: 'test-secret-123', START_DATE: '2026-12-07', MEET_DATE: '2027-03-24' });
  delete process.env.DATABASE_URL; delete process.env.AITUNNEL_API_KEY; delete process.env.TELEGRAM_BOT_TOKEN;
  ({ server } = await import('../server.mjs'));
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => { server.close(); await fs.rm(dir, { recursive: true, force: true }); });

const j = (p, body, headers = {}) => fetch(base + p, body ? { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) } : { headers }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null), r }));
const ADMIN = { 'x-admin-token': 'test-secret-123' };

test('страница и манифест отдаются', async () => {
  const idx = await fetch(base + '/'); assert.equal(idx.status, 200); assert.match(await idx.text(), /Мур-календарь/);
  const mf = await fetch(base + '/manifest.webmanifest'); assert.equal(mf.status, 200);
  assert.equal((await fetch(base + '/admin')).status, 200);
  assert.equal((await fetch(base + '/..%2Fserver.mjs')).status === 200, false, 'нельзя выйти из public');
});

test('today отдаёт все разделы', async () => {
  const { status, body: t } = await j('/api/today');
  assert.equal(status, 200);
  for (const k of ['day', 'daysLeft', 'note', 'journey', 'question', 'mood', 'wishes', 'care', 'prediction', 'streak', 'rewards']) assert.ok(k in t, k);
  assert.equal(t.journey.countries.length, 12); assert.equal(t.journey.chosen, null);
});

test('ответ, настроение, страна, хотелка, купон сохраняются', async () => {
  assert.equal((await j('/api/answer', { text: '  Хочу  чай ' })).body.ok, true);
  assert.equal((await j('/api/answer', { text: '   ' })).status, 400);
  assert.equal((await j('/api/mood', { id: 'sad' })).body.ok, true);
  assert.equal((await j('/api/mood', { id: 'нет' })).status, 400);
  assert.equal((await j('/api/plan', { pick: 0 })).status, 400, 'пока страна не выбрана, план не принимается');
  assert.equal((await j('/api/country', { id: 'atlantis' })).status, 400);
  assert.equal((await j('/api/country', { custom: '   ' })).status, 400);
  assert.equal((await j('/api/country', { id: 'italy' })).body.ok, true);
  assert.equal((await j('/api/plan', { pick: 1 })).body.ok, true);
  const w = await j('/api/wish', { text: 'Тёплый плед', cat: 'gift', link: 'javascript:alert(1)' });
  assert.equal(w.body.ok, true);
  assert.equal((await j('/api/coupon', { i: 0, used: true })).body.ok, true);
  assert.equal((await j('/api/coupon', { i: 99, used: true })).status, 400);
  const t = (await j('/api/today')).body;
  assert.equal(t.question.answer, 'Хочу чай');
  assert.equal(t.diary.answers[0].text, 'Хочу чай'); assert.equal(t.diary.moods[0].label, 'Грустно');
  assert.equal(t.mood.chosen, 'sad');
  assert.equal(t.journey.chosen.name, 'Италия'); assert.equal(t.journey.plan, t.journey.planOptions[1]);
  const own = t.wishes.find((w) => w.text === 'Тёплый плед'); assert.equal(own.link, '', 'опасная ссылка отброшена');
  assert.ok(t.wishes.some((w) => w.cat === 'us' && w.text.startsWith('Италия')), 'план попал в хотелки');
  assert.equal((await j('/api/country', { custom: 'Мексика' })).body.chosen.custom, true);
  assert.deepEqual(t.couponsUsed, [0]);
});

test('подбор страны отдаёт варианты и просит хоть что-то', async () => {
  assert.equal((await j('/api/suggest', { tags: [], text: '' })).status, 400);
  const r = await j('/api/suggest', { tags: ['sea', 'warm'], text: 'и вкусная паста' });
  assert.equal(r.body.list.length, 3); assert.ok(r.body.list[0].why.length);
  assert.ok((await j('/api/today')).body.journey.quiz.length >= 4);
});

test('она сама отмечает хотелку исполненной и снимает отметку', async () => {
  const w = (await j('/api/today')).body.wishes.find((x) => x.text === 'Тёплый плед');
  assert.equal((await j('/api/wish/done', { id: 'zzzzzzzz', done: true })).status, 400);
  assert.equal((await j('/api/wish/done', { id: 'abcdef12', done: true })).status, 404);
  assert.equal((await j('/api/wish/done', { id: w.id, done: true })).body.ok, true);
  assert.equal((await j('/api/today')).body.wishes.find((x) => x.id === w.id).status, 'done');
  assert.equal((await j('/api/wish/done', { id: w.id, done: false })).body.ok, true);
  assert.equal((await j('/api/today')).body.wishes.find((x) => x.id === w.id).status, 'new');
});

test('раздел для вас закрыт без токена', async () => {
  assert.equal((await j('/api/admin/overview')).status, 401);
  assert.equal((await j('/api/admin/overview', null, { 'x-admin-token': 'wrong-token' })).status, 401);
  const o = await j('/api/admin/overview', null, ADMIN); assert.equal(o.status, 200);
  assert.equal(o.body.answers[0].text, 'Хочу чай'); assert.equal(o.body.wishes.length, 2);
});

test('сюрприз с фото виден ей только в свой день, статус хотелки меняется', async () => {
  const png = await sharp({ create: { width: 40, height: 40, channels: 3, background: '#f4a3b6' } }).png().toBuffer();
  const t = (await j('/api/today')).body;
  const ok = await j('/api/admin/surprise', { day: t.day, title: 'Тебе', text: 'Смотри', media: { mime: 'image/png', b64: png.toString('base64') } }, ADMIN);
  assert.equal(ok.body.ok, true);
  const fut = await j('/api/admin/surprise', { day: t.day + 5, title: 'Потом', text: 'ещё рано' }, ADMIN); assert.equal(fut.body.ok, true);
  const t2 = (await j('/api/today')).body;
  assert.equal(t2.surprises.length, 1, 'будущий сюрприз скрыт');
  const m = await fetch(base + t2.surprises[0].media); assert.equal(m.status, 200); assert.equal(m.headers.get('content-type'), 'image/webp');
  assert.equal((await j('/api/admin/surprise', { day: t.day, title: '', text: '' }, ADMIN)).body.ok, true, 'без новой картинки старая остаётся');
  assert.equal((await j('/api/admin/wish', { id: t2.wishes[0].id, status: 'done' }, ADMIN)).body.ok, true);
  assert.equal((await j('/api/today')).body.wishes[0].status, 'done');
  assert.equal((await j('/api/admin/surprise', { day: 1, media: { mime: 'text/html', b64: 'PGI+' } }, ADMIN)).status, 400, 'html не принимаем');
});

test('свой вопрос на день подменяет обычный', async () => {
  const t = (await j('/api/today')).body;
  await j('/api/admin/question', { day: t.day, text: 'Какой твой любимый цвет?' }, ADMIN);
  assert.equal((await j('/api/today')).body.question.text, 'Какой твой любимый цвет?');
});

test('визит считается один раз в день', async () => {
  await j('/api/visit', {}); await j('/api/visit', {});
  const t = (await j('/api/today')).body; assert.equal(t.streak, 1);
});

test('страница «Мой дневник» отдаётся', async () => {
  const r = await fetch(base + '/diary'); assert.equal(r.status, 200); assert.match(await r.text(), /Мой дневник/);
});

test('хотелка с фото: фото сжимается, отдаётся и удаляется вместе с хотелкой', async () => {
  const png = await sharp({ create: { width: 2400, height: 1600, channels: 3, background: '#d88' } }).png().toBuffer();
  const r = await j('/api/wish', { text: 'Платье как на фото', cat: 'gift', photo: { b64: png.toString('base64'), mime: 'image/png' } });
  assert.equal(r.body.ok, true); assert.match(r.body.wish.photo, /^\/api\/media\/[a-f0-9]{18}$/);
  const img = await fetch(base + r.body.wish.photo); assert.equal(img.status, 200); assert.equal(img.headers.get('content-type'), 'image/webp');
  const meta = await sharp(Buffer.from(await img.arrayBuffer())).metadata(); assert.ok(meta.width <= 1200, 'уменьшено до 1200');
  assert.ok((await j('/api/today')).body.wishes.some((w) => w.id === r.body.id && w.photo), 'фото есть в списке');
  const adm = await j('/api/admin/overview', null, ADMIN); assert.ok(adm.body.wishes.find((w) => w.id === r.body.id).photo, 'админ видит фото');
  const bad = await j('/api/wish', { text: 'Не фото', photo: { b64: Buffer.from('просто текст').toString('base64'), mime: 'image/png' } });
  assert.equal(bad.status, 400);
  await j('/api/wish/delete', { id: r.body.id });
  assert.equal((await fetch(base + r.body.wish.photo)).status, 404, 'фото удалено вместе с хотелкой');
});
