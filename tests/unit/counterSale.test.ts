import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyCounterDiscount, computeCashChange, parsePercent } from '../../src/utils/counterSale';

test('efectivo: calcula el vuelto, avisa si no alcanza y acepta coma decimal', () => {
  assert.deepEqual(computeCashChange(2500, '3000'), { given: 3000, change: 500, missing: 0 });
  assert.deepEqual(computeCashChange(2500, '2500'), { given: 2500, change: 0, missing: 0 });
  assert.deepEqual(computeCashChange(2500, '2000,5'), { given: 2000.5, change: 0, missing: 499.5 });
  assert.deepEqual(computeCashChange(2500, ''), { given: null, change: 0, missing: 0 });
});

test('porcentaje de descuento: entre 0 y 100, con decimales', () => {
  assert.equal(parsePercent('12,5'), 12.5);
  assert.equal(parsePercent('0'), 0);
  assert.equal(parsePercent('100'), 100);
  assert.equal(parsePercent('101'), null);
  assert.equal(parsePercent('-5'), null);
  assert.equal(parsePercent('abc'), null);
});

const lines = [
  { key: 'a', unit: 2500, quantity: 1 },
  { key: 'b', unit: 1000, quantity: 3 },
];

test('descuento a toda la compra', () => {
  const r = applyCounterDiscount(lines, 10, 'all');
  assert.equal(r.subtotal, 5500);
  assert.equal(r.discountAmount, 550);
  assert.equal(r.total, 4950);
  assert.equal(r.lines[1].unit, 900);
});

test('descuento solo a los productos elegidos', () => {
  const r = applyCounterDiscount(lines, 20, new Set(['b']));
  assert.equal(r.discountAmount, 600);
  assert.equal(r.total, 4900);
  assert.equal(r.lines[0].discounted, false);
  assert.equal(r.lines[1].discounted, true);
});

test('sin porcentaje o sin productos elegidos no hay descuento', () => {
  assert.equal(applyCounterDiscount(lines, 0, 'all').total, 5500);
  assert.equal(applyCounterDiscount(lines, 15, new Set()).total, 5500);
});
