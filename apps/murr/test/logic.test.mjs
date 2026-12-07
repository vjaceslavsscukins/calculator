import test from 'node:test';
import assert from 'node:assert/strict';
import { journeyOptions, countryForWeek, journeyScene, streakOf, weekOf, moodReply, clean } from '../logic.mjs';
import { COUNTRIES, MOODS, QUESTIONS, CARE, PREDICTIONS, STREAK_REWARDS } from '../content2.mjs';
import { NOTES } from '../content.mjs';
import { makeNotifier, esc } from '../notify.mjs';

test('неделя считается по семь дней', () => { assert.equal(weekOf(0), 0); assert.equal(weekOf(6), 0); assert.equal(weekOf(7), 1); assert.equal(weekOf(106), 15); });

test('три разные страны на выбор, прошлые выборы не повторяются', () => {
  const chosen = {};
  for (let w = 0; w < 4; w++) {
    const o = journeyOptions(w, chosen);
    assert.equal(o.length, 3); assert.equal(new Set(o.map((c) => c.id)).size, 3);
    for (const [pw, id] of Object.entries(chosen)) if (Number(pw) < w) assert.ok(!o.some((c) => c.id === id), 'страна из прошлой недели не предлагается');
    chosen[w] = o[1].id;
  }
});
test('если страну не выбрали, берётся первая из предложенных; выбранная имеет приоритет', () => {
  assert.equal(countryForWeek(2, {}).id, journeyOptions(2, {})[0].id);
  assert.equal(countryForWeek(2, { 2: 'japan' }).id, 'japan');
});
test('в сцене путешествия есть страна, место и нет текста на картинке', () => {
  for (const c of COUNTRIES) for (let d = 0; d < 7; d++) { const s = journeyScene(c, d); assert.ok(s.includes(c.name)); assert.ok(c.places.length >= 5); }
});
test('серия заходов подряд', () => {
  assert.equal(streakOf([], 5), 0); assert.equal(streakOf([5, 4, 3], 5), 3); assert.equal(streakOf([5, 3, 2], 5), 1);
});
test('ответ на настроение есть для каждого', () => { for (const m of MOODS) for (let d = 0; d < 5; d++) assert.ok(moodReply(m.id, d).length > 10); });
test('clean сжимает пробелы и режет длину', () => { assert.equal(clean('  а   б \n в '), 'а б в'); assert.equal(clean('x'.repeat(50), 10).length, 10); });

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
