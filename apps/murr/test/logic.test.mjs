import test from 'node:test';
import assert from 'node:assert/strict';
import { countryOf, journeyScene, streakOf, moodReply, clean, suggestCountries } from '../logic.mjs';
import { COUNTRIES, MOODS, QUESTIONS, CARE, PREDICTIONS, STREAK_REWARDS } from '../content2.mjs';
import { NOTES } from '../content.mjs';
import { makeNotifier, esc } from '../notify.mjs';

test('страна из списка и своя распознаются, пустое отбрасывается', () => {
  assert.equal(countryOf(null), null);
  assert.equal(countryOf({ id: 'italy' }).name, 'Италия');
  assert.equal(countryOf({ id: 'нет такой' }), null);
  assert.equal(countryOf({ custom: '  Мексика  ' }).name, 'Мексика');
  assert.equal(countryOf({ custom: '   ' }), null);
});
test('сцена путешествия: без страны пусто, со страной есть название и разные места', () => {
  assert.equal(journeyScene(null, 3), null);
  const seen = new Set();
  for (const c of COUNTRIES) {
    assert.ok(c.places.length >= 5); assert.equal(c.about.length, 3);
    for (let d = 0; d < 107; d++) { const s = journeyScene({ id: c.id }, d); assert.ok(s.includes(c.name)); if (c.id === 'italy') seen.add(s); }
  }
  assert.ok(seen.size >= 20, 'за квартал не меньше 20 разных сцен');
  assert.match(journeyScene({ custom: 'Мексика' }, 5), /Мексика/);
});
test('ответ на настроение есть для каждого', () => { for (const m of MOODS) for (let d = 0; d < 5; d++) assert.ok(moodReply(m.id, d).length > 10); });
test('clean сжимает пробелы и режет длину', () => { assert.equal(clean('  а   б \n в '), 'а б в'); assert.equal(clean('x'.repeat(50), 10).length, 10); });
test('серия заходов подряд', () => {
  assert.equal(streakOf([], 5), 0); assert.equal(streakOf([5, 4, 3], 5), 3);
  assert.equal(streakOf([5, 3, 2], 5), 3, 'один пропуск прощается');
  assert.equal(streakOf([5, 2, 1], 5), 1, 'два пропуска подряд обрывают серию');
  assert.equal(streakOf([5, 3, 1], 5), 3, 'пропуски через раз не обрывают');
  assert.equal(streakOf([4, 3], 5), 0, 'сегодняшний день сам в список добавляет вызывающий код');
});

test('тексты не содержат длинных тире, ими обычно выдают машинный стиль', () => {
  const all = [...NOTES, ...QUESTIONS, ...CARE, ...PREDICTIONS, ...MOODS.flatMap((m) => m.replies), ...STREAK_REWARDS.map((r) => r.text)];
  for (const t of all) assert.ok(!t.includes('—'), t);
});
test('вопросы, заботка и предсказания не повторяются', () => {
  for (const arr of [QUESTIONS, CARE, PREDICTIONS]) assert.equal(new Set(arr).size, arr.length);
});

test('Telegram: текст экранируется, без токена ничего не отправляется', async () => {
  assert.equal(esc('<b>&'), '&lt;b&gt;&amp;');
  assert.equal(await makeNotifier({}, () => { throw new Error('не должно вызываться'); })('привет'), false);
  let sent; const ok = await makeNotifier({ TELEGRAM_BOT_TOKEN: 't', TELEGRAM_CHAT_ID: '1' }, async (url, o) => { sent = { url, body: JSON.parse(o.body) }; return { ok: true }; })('<b>да</b>');
  assert.ok(ok); assert.match(sent.url, /bott\/sendMessage$/); assert.equal(sent.body.chat_id, '1'); assert.equal(sent.body.parse_mode, 'HTML');
});

test('подбор страны: по отметкам и по словам, до трёх вариантов с объяснением', () => {
  const sea = suggestCountries(['sea', 'warm', 'calm']).map((x) => x.id);
  assert.deepEqual(sea.slice(0, 2), ['greece', 'maldives']);
  assert.ok(!suggestCountries(['cold', 'cozy']).some((x) => ['maldives', 'greece'].includes(x.id)), 'зимний уют не ведёт на пляж');
  const byText = suggestCountries([], 'Хочу на море, вкусную еду и никуда не торопиться');
  assert.equal(byText.length, 3); assert.ok(byText[0].why.length >= 2); assert.ok(byText[0].about.length === 3);
  assert.deepEqual(suggestCountries([], 'ничего'), [], 'без отметок и понятных слов вариантов нет');
  assert.deepEqual(suggestCountries(['нет такого'], ''), []);
});
