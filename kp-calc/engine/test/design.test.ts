// Дизайн-проект: эталон — реальный объект (обезличен) и его xlsx из kp-calc/docs/design-project/example/.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { budgetText, computeDesign, excelRound, DEFAULT_DESIGN_SETTINGS } from '../src/index.ts';
import type { DesignInput, DesignRate } from '../src/index.ts';

const ex = JSON.parse(readFileSync(new URL('./fixtures/design-example.json', import.meta.url), 'utf8')) as { input: DesignInput; rates: DesignRate[] };

test('ROUND как в Excel: половина от нуля, до сотен', () => {
  assert.equal(excelRound(2.5), 3);
  assert.equal(excelRound(-2.5), -3);
  assert.equal(excelRound(12350, -2), 12400);
  assert.equal(excelRound(12349.99, -2), 12300);
});

test('объект: итоги совпадают с xlsx до рубля (база, монтаж, опции, варианты, себестоимость, расходы 22 %)', () => {
  const r = computeDesign(ex.input, ex.rates, DEFAULT_DESIGN_SETTINGS);
  assert.equal(r.base, 25090748);
  assert.equal(r.montage, 3101600);
  assert.equal(r.baseWithMontage, 28192348);
  assert.equal(r.options, 2651517);
  assert.equal(r.variants, 6981371);
  assert.equal(r.cost, 8588875);
  assert.equal(r.expenses, 6202317);
  assert.equal(r.profitBeforeInstallers, 13401156);
  const s03 = r.sections.find((s) => s.code === '03')!;
  assert.deepEqual([s03.base, s03.montage, s03.baseWithMontage, s03.options, s03.variants], [12436300, 1865445, 14301745, 0, 3821335]);
  const s08 = r.sections.find((s) => s.code === '08')!;
  assert.equal(s08.options, 1439677, 'смежные работы — опции, выводятся приложением');
  assert.equal(r.appendix, 1439677);
});

test('бюджетный вариант: плёнка вместо шпона — итоги как в бюджетном xlsx', () => {
  const r = computeDesign({ ...ex.input, budget: true }, ex.rates);
  assert.equal(r.base, 15650148);
  assert.equal(r.montage, 1883335);
  assert.equal(r.baseWithMontage, 17533483);
  assert.equal(r.options, 2617197);
  assert.equal(r.variants, 5928473);
  assert.equal(r.cost, 5503775);
  assert.equal(budgetText('МДФ 30 мм + шпон дуба + лак'), 'МДФ 30 мм + плёнка «дуб» + лак');
});

test('позиция: объём 0 — только ставка, в итог не входит; нет цены и нет ставки — предупреждения; ставки «на глаз»', () => {
  const rates: DesignRate[] = [{ key: 'v16', name: 'Шпон 16', unit: 'м²', cost: 17000, confirmed: true }, { key: 'x', name: 'X', unit: 'шт', cost: 100, confirmed: false }];
  const r = computeDesign({ sections: [{ id: 's', code: '01', name: 'Раздел', items: [
    { id: 'a', code: '01.01', name: 'Панели', status: 'base', unit: 'м²', qtyText: '— м²', qty: 0, coef: 'own', montagePct: 10, comps: [{ desc: 'на 1 м²', rateKey: 'v16', qty: 1 }] },
    { id: 'b', code: '01.02', name: 'Механизм', status: 'base', unit: 'компл.', qtyText: '1 компл.', qty: 1, coef: 'sub', montagePct: 10, comps: [{ desc: 'Механизм', qty: 1, unit: 'компл.', price: 110000 }, { desc: 'Мелочь', rateKey: 'x', qty: 3 }, { desc: '?', rateKey: 'нет', qty: 1 }] },
  ] }] }, rates);
  const [a, b] = r.items;
  assert.equal(a.rateOnly, true);
  assert.equal(a.unitPrice, 52000);
  assert.equal(a.sum, 0);
  assert.equal(b.cost, 110300);
  assert.equal(b.unitPrice, 198500);
  assert.equal(b.montage, 19850);
  assert.deepEqual(b.warnings, ['Нет ставки «нет»']);
  assert.deepEqual(r.unconfirmedRates, ['x']);
  assert.equal(r.base, 198500);
  assert.equal(r.installers, 9925);
});
