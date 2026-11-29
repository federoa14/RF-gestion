import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyOrderStockDeltaToProducts, syncPackStocks } from '../../src/utils/catalogStock';
import type { CatalogPickupOrderItem, CatalogProduct } from '../../src/types';

const prod = (p: Partial<CatalogProduct>): CatalogProduct =>
  ({ id: 'x', name: 'x', description: '', price: 100, category: 'c', available: true, createdAt: '', updatedAt: '', ...p }) as CatalogProduct;
const item = (productId: string, productName: string, quantity: number): CatalogPickupOrderItem =>
  ({ productId, productName, unitPrice: 1, quantity, subtotal: quantity }) as CatalogPickupOrderItem;

const harina = prod({ id: 'h', name: 'Harina 000', stockQuantity: 25 });
const caja = prod({ id: 'c', name: 'Caja harina x10', packOfProductId: 'h', packUnits: 10, stockQuantity: 0 });

test('el stock de la caja sale de las unidades del producto base', () => {
  const [, c] = syncPackStocks([harina, caja]);
  assert.equal(c.stockQuantity, 2);
});

test('vender una caja descuenta sus unidades del producto base y recalcula las cajas', () => {
  const { updatedProducts } = applyOrderStockDeltaToProducts([harina, caja], [item('c', 'Caja harina x10', 1)], 'deduct');
  assert.equal(updatedProducts.find((p) => p.id === 'h')!.stockQuantity, 15);
  assert.equal(updatedProducts.find((p) => p.id === 'c')!.stockQuantity, 1);
});

test('vender unidades sueltas baja las cajas disponibles; devolver una caja repone las unidades', () => {
  let r = applyOrderStockDeltaToProducts([harina, caja], [item('h', 'Harina 000', 6)], 'deduct').updatedProducts;
  assert.equal(r.find((p) => p.id === 'h')!.stockQuantity, 19);
  assert.equal(r.find((p) => p.id === 'c')!.stockQuantity, 1);
  r = applyOrderStockDeltaToProducts(r, [item('c', 'Caja harina x10', 1)], 'restore').updatedProducts;
  assert.equal(r.find((p) => p.id === 'h')!.stockQuantity, 29);
});

test('con la caja de una variante del producto base', () => {
  const remera = prod({ id: 'r', name: 'Remera', variants: [{ id: 'v1', label: 'M', stockQuantity: 30 }, { id: 'v2', label: 'L', stockQuantity: 5 }], stockQuantity: 35 });
  const pack = prod({ id: 'p', name: 'Caja remeras M x12', packOfProductId: 'r', packOfVariantId: 'v1', packUnits: 12 });
  const [, p] = syncPackStocks([remera, pack]);
  assert.equal(p.stockQuantity, 2);
  const { updatedProducts } = applyOrderStockDeltaToProducts([remera, pack], [item('p', pack.name, 2)], 'deduct');
  const r = updatedProducts.find((x) => x.id === 'r')!;
  assert.equal(r.variants!.find((v) => v.id === 'v1')!.stockQuantity, 6);
  assert.equal(r.variants!.find((v) => v.id === 'v2')!.stockQuantity, 5);
  assert.equal(updatedProducts.find((x) => x.id === 'p')!.stockQuantity, 0);
});

test('si el producto base tiene stock libre, la caja también', () => {
  const [, c] = syncPackStocks([prod({ id: 'h', name: 'Harina' }), caja]);
  assert.equal(c.stockQuantity, undefined);
});
