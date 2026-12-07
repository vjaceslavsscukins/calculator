import test from 'node:test';
import assert from 'node:assert/strict';
import { NOTES, SCENES, COUPONS, SPECIAL } from '../content.mjs';

test('мурчалок хватает на все дни до встречи (107 дней + день встречи)', () => {
  assert.ok(NOTES.length >= 108);
  assert.equal(new Set(NOTES).size, NOTES.length, 'мурчалки не повторяются');
});
test('сцены и купоны заполнены', () => {
  assert.ok(SCENES.length >= 30);
  for (const c of COUPONS) assert.ok(c.title && c.text && c.left > 0);
  for (const [k, v] of Object.entries(SPECIAL)) { assert.match(k, /^\d\d-\d\d$/); assert.ok(v.scene && v.note); }
});
