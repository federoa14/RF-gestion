import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseCatalogSpreadsheetText } from '../../src/utils/catalogCsv';
import { isExcelFile, isLegacyExcelFile, sheetRowsToDelimitedText } from '../../src/utils/catalogXlsx';

test('las filas de Excel se convierten al texto de la carga por CSV y se interpretan bien', () => {
  const rows = [
    ['Nombre', 'Precio', 'Categoría', 'Subfiltros', 'SKU', 'Stock', 'Unidad'],
    ['Libro; "Génesis"', 12500.5, 'Libros', 'Biblias|Regalo', 7790001, 10, 'Unidad'],
    ['Cuaderno', 3200, 'Librería', '', 'CUA-1', null, ''],
    [null, null, null, null, null, null, null],
  ];
  const text = sheetRowsToDelimitedText(rows);
  const parsed = parseCatalogSpreadsheetText(text, 'General');
  assert.equal(parsed.errors.length, 0);
  assert.equal(parsed.validRows.length, 2);
  const [a, b] = parsed.validRows;
  assert.equal(a.name, 'Libro; "Génesis"');
  assert.equal(a.price, 12500.5);
  assert.equal(a.category, 'Libros');
  assert.deepEqual(a.subfilters, ['Biblias', 'Regalo']);
  assert.equal(a.sku, '7790001');
  assert.equal(a.stockQuantity, 10);
  assert.equal(b.stockQuantity, undefined, 'stock vacío = sin límite');
  assert.equal(b.unitLabel, 'Unidad');
});

test('detecta el tipo de archivo de Excel', () => {
  assert.equal(isExcelFile({ name: 'productos.XLSX', type: '' }), true);
  assert.equal(isExcelFile({ name: 'x.csv', type: 'text/csv' }), false);
  assert.equal(isLegacyExcelFile({ name: 'viejo.xls', type: '' }), true);
  assert.equal(isLegacyExcelFile({ name: 'nuevo.xlsx', type: '' }), false);
});

import { normalizeSku, parseCatalogSpreadsheetText as parseSheet } from '../../src/utils/catalogCsv';

test('un guion, "S/C" o "sin código" en la columna Código significa sin código de barras', () => {
  for (const v of ['—', '–', '-', ' - ', 'S/C', 's/c', 'Sin código', 'sin codigo', 'N/A', '0', '', '   ']) {
    assert.equal(normalizeSku(v), undefined, `"${v}" no es un código`);
  }
  assert.equal(normalizeSku(' 7798374430303 '), '7798374430303');
  assert.equal(normalizeSku('ART-22'), 'ART-22');
});

test('importar productos sin código: se cargan todos, no se pisan entre sí ni dan error', () => {
  const csv = [
    'Producto,Categoría,Código,Proveedor,Precio,Stock',
    'PACK ARROZ TUCAN 10 X 1KG,ALIMENTOS POR PACK,—,Sin proveedor,"$ 13.000,00",7',
    'GASEOSA MOCORETÁ,BEBIDAS,—,Sin proveedor,"$ 1.974,00",-9',
    'MIEL,ALIMENTOS,—,Sin proveedor,"$ 3.300,00",1',
    'ACEITE CAÑUELAS X 900,ALIMENTOS,7792180001641,Sin proveedor,"$ 4.300,00",4',
  ].join('\n');
  const r = parseSheet(csv);
  assert.equal(r.errors.length, 0);
  assert.equal(r.validRows.length, 4);
  assert.deepEqual(r.validRows.map((x) => x.sku), [undefined, undefined, undefined, '7792180001641']);
  assert.deepEqual(r.validRows.map((x) => x.price), [13000, 1974, 3300, 4300]);
  assert.equal(r.validRows[1].stockQuantity, 0, 'el stock negativo queda en 0');
});
