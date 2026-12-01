// Celular: ninguna pantalla importante se corre de costado ni queda cortada (360 px y 320 px).
import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { fixtures, loginAsOwner, loginAsSuper, openCatalogSection, openPage, startApp, waitForPanel } from './helpers.mjs';
let app;
before(async () => { app = await startApp(); });
after(async () => { await app?.stop(); });
async function audit(page, name) {
  await page.waitForTimeout(500);
  const r = await page.evaluate(() => {
    const vw = window.innerWidth;
    const over = document.documentElement.scrollWidth - vw;
    const bad = [];
    for (const el of document.querySelectorAll('body *')) {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const b = el.getBoundingClientRect();
      if (b.width === 0 || b.height === 0) continue;
      // ignorar lo que está dentro de un contenedor con scroll horizontal propio
      let p = el.parentElement, scrollParent = false;
      while (p && p !== document.body) { const o = getComputedStyle(p).overflowX; if ((o === 'auto' || o === 'scroll' || o === 'hidden') && p.scrollWidth > p.clientWidth + 1 || o === 'hidden' && p.getBoundingClientRect().right <= vw + 1) { scrollParent = true; break; } p = p.parentElement; }
      if (scrollParent) continue;
      if (b.right > vw + 2 || b.left < -2) bad.push((el.tagName + '.' + String(el.className).slice(0, 50) + ' ' + (el.innerText || '').slice(0, 30).replace(/\n/g, ' ')) + ' [' + Math.round(b.left) + ',' + Math.round(b.right) + ']');
    }
    return { over, bad: bad.slice(0, 6), n: bad.length };
  });
  assert.equal(r.over, 0, name + ': la pantalla se corre de costado ' + r.over + ' px');
  assert.deepEqual(r.bad, [], name + ': hay elementos cortados');
}
// Ventanas emergentes: ninguna queda cortada por arriba ni por abajo, aunque la pantalla sea baja.
async function auditDialogs(page, name) {
  await page.waitForTimeout(400);
  const bad = await page.evaluate(() => {
    const out = [];
    const vh = window.innerHeight;
    for (const ov of document.querySelectorAll('.fixed.inset-0')) {
      const cs = getComputedStyle(ov);
      if (cs.display === 'none' || ov.getBoundingClientRect().height < vh * 0.9) continue;
      const panel = [...ov.children].find((c) => getComputedStyle(c).position !== 'absolute' && c.getBoundingClientRect().height > 40);
      if (!panel) continue;
      const b = panel.getBoundingClientRect();
      const label = ov.getAttribute('aria-label') || (panel.innerText || '').slice(0, 25).replace(/\n/g, ' ');
      const scrollable = (cs.overflowY === 'auto' || cs.overflowY === 'scroll') && ov.scrollHeight > ov.clientHeight + 1;
      if (b.top < -1 && !scrollable) out.push(label + ': cortada por arriba (' + Math.round(b.top) + ')');
      if (b.top < -1 && scrollable && ov.scrollTop === 0) out.push(label + ': arriba inalcanzable');
      if (b.bottom > vh + 1 && !scrollable) out.push(label + ': cortada por abajo (' + Math.round(b.bottom - vh) + ' px)');
    }
    return out;
  });
  assert.deepEqual(bad, [], name + ': ventanas cortadas');
}
for (const w of [360, 320]) {
  test('movil ventanas emergentes en pantalla baja ' + w, async () => {
    const seed = fixtures.makeSeed();
    const nowIso = new Date().toISOString();
    seed.tables.catalog_products = [{ business_id: 'biz1', id: 'p1', data: { id: 'p1', name: 'Yerba 1kg', description: '', price: 2500, category: 'Almacén', available: true, stockQuantity: 10, createdAt: nowIso, updatedAt: nowIso } }];
    const { page, context } = await openPage(app.browser, seed, { width: w, height: 520 });
    await loginAsOwner(page);
    await page.waitForSelector('text=Almacén Uno', { timeout: 20000 });
    await page.keyboard.press('Escape');
    await page.locator('button[aria-label="Cobrar / Venta"]:visible').first().click();
    const dlg = page.locator('[aria-label="Venta de mostrador"]');
    await dlg.locator('input[placeholder^="O buscá a mano"]').fill('Yerba');
    await dlg.locator('button', { hasText: 'Yerba 1kg' }).first().click();
    await auditDialogs(page, w + '-mostrador');
    await dlg.locator('button', { hasText: /^Cobrar$/ }).last().click();
    const pay = page.locator('[aria-label="Cobrar venta"]');
    await pay.waitFor();
    await pay.locator('button[role=radio]', { hasText: 'Mixto' }).click();
    await pay.locator('button[role=radio]', { hasText: 'Agregar cliente' }).click();
    await auditDialogs(page, w + '-cobrar');
    await pay.locator('button', { hasText: /Confirmar cobro/ }).click(); // sin nombre no cierra
    await page.keyboard.press('Escape');
    // el botón de confirmar siempre se alcanza
    await pay.locator('button', { hasText: /Confirmar cobro/ }).scrollIntoViewIfNeeded();
    const bb = await pay.locator('button', { hasText: /Confirmar cobro/ }).boundingBox();
    assert.ok(bb && bb.y + bb.height <= 520 + 1, w + ': el botón Confirmar cobro queda fuera de pantalla');
    await context.close();
  });
  test('movil regla global: una ventana más alta que la pantalla no se corta por arriba ' + w, async () => {
    const { page, context } = await openPage(app.browser, fixtures.makeSeed(), { width: w, height: 520 });
    await page.waitForSelector('input[placeholder="Usuario o correo electrónico"]', { timeout: 20000 });
    await page.evaluate(() => {
      const ov = document.createElement('div');
      ov.id = 'test-overlay';
      ov.className = 'fixed inset-0 z-[99] flex items-center justify-center p-4';
      ov.innerHTML = '<div id="test-panel" class="bg-white w-full max-w-md rounded-2xl" style="height:900px">Ventana alta</div>';
      document.body.appendChild(ov);
    });
    const r = await page.evaluate(() => {
      const ov = document.getElementById('test-overlay');
      const b = document.getElementById('test-panel').getBoundingClientRect();
      const cs = getComputedStyle(ov);
      return { top: b.top, scrollable: ov.scrollHeight > ov.clientHeight && cs.overflowY === 'auto' };
    });
    assert.ok(r.top >= 0, w + ': la ventana alta queda cortada por arriba (' + r.top + ')');
    assert.ok(r.scrollable, w + ': la ventana alta no se puede deslizar');
    await context.close();
  });
  test('movil formulario de producto en pantalla baja ' + w, async () => {
    const { page, context } = await openPage(app.browser, fixtures.makeSeed(), { width: w, height: 520 });
    await loginAsOwner(page);
    await page.waitForSelector('text=Almacén Uno', { timeout: 20000 });
    await page.keyboard.press('Escape');
    await page.locator('nav[aria-label="Navegación principal"] button', { hasText: 'Más' }).click();
    await page.locator('button:visible', { hasText: 'Catálogo Online' }).first().click();
    await page.waitForSelector('[role=tablist][aria-label="Secciones del catálogo"]', { timeout: 15000 });
    await page.locator('button', { hasText: /Agregar|Nuevo producto|Cargar producto/ }).first().click();
    await page.waitForTimeout(600);
    await auditDialogs(page, w + '-producto-form-bajo');
    await context.close();
  });
}

for (const w of [360, 320]) {
  test('movil catalogo ' + w, async () => {
    const vp = { width: w, height: 740 };
    let { page, context } = await openPage(app.browser, fixtures.makeSeed(), vp);
    await loginAsOwner(page); await page.waitForSelector('text=Almacén Uno', { timeout: 20000 }); await page.keyboard.press('Escape');
    await page.locator('nav[aria-label="Navegación principal"] button', { hasText: 'Más' }).click();
    await page.locator('button:visible', { hasText: 'Catálogo Online' }).first().click();
    await page.waitForSelector('[role=tablist][aria-label="Secciones del catálogo"]', { timeout: 15000 });
    await audit(page, w + '-cat-productos');
    await page.locator('[role=tablist][aria-label="Secciones del catálogo"] button', { hasText: 'Configuración' }).click();
    await audit(page, w + '-cat-config');
    await page.locator('button', { hasText: 'Diseño de página' }).click();
    await audit(page, w + '-cat-diseno');
    await page.locator('button[role=tab]', { hasText: 'Panel de gestión' }).click();
    await audit(page, w + '-cat-diseno-panel');
    await page.locator('[role=tablist][aria-label="Secciones del catálogo"] button', { hasText: 'Productos' }).click();
    await page.locator('button', { hasText: /Agregar|Nuevo producto|Cargar producto/ }).first().click();
    await page.waitForTimeout(600);
    await audit(page, w + '-cat-producto-form');
    await auditDialogs(page, w + '-cat-producto-form');
    await page.locator('button', { hasText: 'Escanear' }).first().click().catch(() => {});
    await audit(page, w + '-escaner');
    await context.close();
  });
  test('movil terminos ' + w, async () => {
    const seed = fixtures.makeSeed();
    seed.tables.businesses[0].data.subscription.termsAccepted = false;
    const { page, context } = await openPage(app.browser, seed, { width: w, height: 740 });
    await loginAsOwner(page);
    await page.waitForSelector('[aria-label="Aceptar Términos y Condiciones"]', { timeout: 20000 });
    await audit(page, w + '-terminos');
    await context.close();
  });
  test('movil super ' + w, async () => {
    const { page, context } = await openPage(app.browser, fixtures.makeSuperSeed(), { width: w, height: 740 });
    await page.waitForSelector('input[placeholder="Usuario o correo electrónico"]', { timeout: 20000 });
    await loginAsSuper(page);
    await page.waitForSelector('text=Cobranzas y Monetización', { timeout: 20000 });
    await page.locator('button', { hasText: 'Cobranzas y Monetización' }).scrollIntoViewIfNeeded();
    await page.locator('button', { hasText: 'Cobranzas y Monetización' }).click();
    await page.waitForTimeout(1000);
    await audit(page, w + '-super-regalo');
    await context.close();
  });
}

for (const w of [360, 320]) {
  test('movil tienda y panel ' + w, async () => {
    const vp = { width: w, height: 740 };
    let { page, context } = await openPage(app.browser, fixtures.makeStoreSeed({ canAccessFullFeatures: true, enablePromoClub: true }), { ...vp, path: '/?catalog=tienda' });
    await page.waitForSelector('[aria-label="Bienvenida a la tienda"]', { timeout: 20000 });
    await audit(page, w + '-tienda-bienvenida');
    const gate = page.locator('[aria-label="Bienvenida a la tienda"]');
    await gate.locator('input[type=checkbox]').check();
    await gate.locator('input[autocomplete="given-name"]').fill('Lucía');
    await gate.locator('input[inputmode="numeric"]').fill('30123456');
    await gate.locator('input[type=tel]').fill('11 5555 1234');
    await gate.locator('button[type=submit]').click();
    await gate.waitFor({ state: 'detached' });
    await audit(page, w + '-tienda');
    await page.locator('button', { hasText: 'Agregar al carrito' }).first().click();
    await page.locator('button', { hasText: 'Mi Carrito' }).first().click();
    await audit(page, w + '-tienda-carrito');
    await context.close();
    const panelSeed = fixtures.makeSeed();
    const nowIso = new Date().toISOString();
    panelSeed.tables.catalog_products = [{ business_id: 'biz1', id: 'p1', data: { id: 'p1', name: 'Yerba 1kg', description: '', price: 2500, category: 'Almacén', available: true, stockQuantity: 10, createdAt: nowIso, updatedAt: nowIso } }];
    ({ page, context } = await openPage(app.browser, panelSeed, vp));
    await page.waitForSelector('input[placeholder="Usuario o correo electrónico"]', { timeout: 20000 });
    await audit(page, w + '-login');
    await loginAsOwner(page);
    await page.waitForSelector('text=Almacén Uno', { timeout: 20000 });
    await page.keyboard.press('Escape');
    await audit(page, w + '-panel');
    await page.locator('button[aria-label="Cobrar / Venta"]:visible').first().click();
    await audit(page, w + '-mostrador');
    const dlg = page.locator('[aria-label="Venta de mostrador"]');
    await dlg.locator('input[placeholder^="O buscá a mano"]').fill('Yerba');
    await dlg.locator('button', { hasText: 'Yerba 1kg' }).first().click();
    await dlg.locator('input[aria-label="Porcentaje de descuento"]').fill('10');
    await audit(page, w + '-mostrador-descuento');
    await dlg.locator('button', { hasText: /^Cobrar$/ }).last().click();
    const pay = page.locator('[aria-label="Cobrar venta"]');
    await pay.waitFor({ timeout: 5_000 });
    await audit(page, w + '-cobrar');
    await pay.locator('button[role=radio]', { hasText: 'Mixto' }).click();
    await pay.locator('button[role=radio]', { hasText: 'Agregar cliente' }).click();
    await audit(page, w + '-cobrar-mixto');
    await context.close();
  });
}

for (const w of [360, 320]) {
  test('movil envio a todo el pais ' + w, async () => {
    const seed = fixtures.makeStoreSeed({ canAccessFullFeatures: true, allowDelivery: true, allowNationalShipping: true, nationalShippingNote: 'Despachamos por Correo Argentino' });
    const { page, context } = await openPage(app.browser, seed, { width: w, height: 740, path: '/?catalog=tienda' });
    const gate = page.locator('[aria-label="Bienvenida a la tienda"]');
    await gate.waitFor({ timeout: 20000 });
    await gate.locator('input[type=checkbox]').check();
    await gate.locator('input[autocomplete="given-name"]').fill('Lucía');
    await gate.locator('input[inputmode="numeric"]').fill('30123456');
    await gate.locator('input[type=tel]').fill('11 5555 1234');
    await gate.locator('button[type=submit]').click();
    await gate.waitFor({ state: 'detached' });
    await page.locator('button', { hasText: 'Agregar al carrito' }).first().click();
    await page.locator('button', { hasText: 'Mi Carrito' }).first().click();
    await page.locator('button', { hasText: 'Envío a domicilio' }).first().click();
    await page.locator('[role=radiogroup][aria-label="Alcance del envío"] button', { hasText: 'A todo el país' }).click();
    await page.locator('fieldset[aria-label="Datos para el envío a todo el país"]').scrollIntoViewIfNeeded();
    await audit(page, w + '-envio-pais');
    await context.close();
  });
}

for (const w of [360, 320]) {
  test('movil flyer QR y carritos ' + w, async () => {
    const seed = fixtures.makeSeed();
    const old = new Date(Date.now() - 30 * 3_600_000).toISOString();
    seed.tables.catalog_abandoned_carts = [{ business_id: 'biz1', id: 'c1', data: { id: 'c1', tenantId: 'biz1', customerName: 'Lucía Gómez', customerPhone: '1155550001', items: [{ productId: 'p1', productName: 'Yerba 1kg', unitPrice: 2500, quantity: 1, subtotal: 2500 }], totalAmount: 2500, currencySymbol: '$', status: 'abandoned', createdAt: old, updatedAt: old } }];
    const { page, context } = await openPage(app.browser, seed, { width: w, height: 740 });
    await loginAsOwner(page);
    await page.waitForSelector('text=Almacén Uno', { timeout: 20000 });
    await page.keyboard.press('Escape');
    await page.locator('nav[aria-label="Navegación principal"] button', { hasText: 'Más' }).click();
    await page.locator('button:visible', { hasText: 'Catálogo Online' }).first().click();
    await page.waitForSelector('[aria-label="Carritos para recordar"]', { timeout: 15000 });
    await audit(page, w + '-aviso-carritos');
    await page.locator('[aria-label="Carritos para recordar"] button', { hasText: 'Ver y recordar' }).click();
    await page.waitForSelector('text=Listo para recordar');
    await audit(page, w + '-carritos');
    await page.locator('[role=tablist][aria-label="Secciones del catálogo"] button', { hasText: 'Productos' }).click();
    await page.locator('button', { hasText: 'Flyer con QR' }).click();
    await page.waitForSelector('img[alt="Vista previa del flyer con QR"]', { timeout: 15000 });
    await audit(page, w + '-flyer-qr');
    await context.close();
  });
}

for (const w of [360, 320]) {
  test('movil caja del dia ' + w, async () => {
    const { page, context } = await openPage(app.browser, fixtures.makeSeed(), { width: w, height: 740 });
    await loginAsOwner(page);
    await page.waitForSelector('text=Almacén Uno', { timeout: 20000 });
    await page.keyboard.press('Escape');
    await page.locator('nav[aria-label="Navegación principal"] button', { hasText: 'Más' }).click();
    await page.locator('button:visible', { hasText: 'Catálogo Online' }).first().click();
    await page.locator('[role=tablist][aria-label="Secciones del catálogo"] button', { hasText: 'Pedidos y ventas' }).click();
    await page.locator('button', { hasText: 'Caja del día' }).click();
    await page.waitForSelector('[aria-label="Caja del día"]');
    await audit(page, w + '-caja');
    await context.close();
  });
}

for (const w of [360, 320]) {
  test('movil club de puntos ' + w, async () => {
    const seed = fixtures.makeSeed();
    seed.tables.business_settings[0].catalog_settings = { published: true, enableLoyaltyProgram: true };
    seed.tables.catalog_loyalty_accounts = [{ business_id: 'biz1', id: 'l1', data: { id: 'l1', tenantId: 'biz1', dni: '30123456', customerName: 'Lucía Gómez Fernández', customerPhone: '11 5555 0001', pointsBalance: 120, totalPointsEarned: 120, totalPointsRedeemed: 0, ordersCount: 2, createdAt: '2026-11-01T10:00:00.000Z', updatedAt: '2026-11-20T10:00:00.000Z' } }];
    const { page, context } = await openPage(app.browser, seed, { width: w, height: 740 });
    await loginAsOwner(page);
    await page.waitForSelector('text=Almacén Uno', { timeout: 20000 });
    await page.keyboard.press('Escape');
    await page.locator('nav[aria-label="Navegación principal"] button', { hasText: 'Más' }).click();
    await page.locator('button:visible', { hasText: 'Catálogo Online' }).first().click();
    await page.locator('[role=tablist][aria-label="Secciones del catálogo"] button', { hasText: 'Clientes y promos' }).click();
    await page.locator('button', { hasText: 'Club de puntos' }).first().click();
    await page.waitForSelector('[aria-label="Club de puntos"] >> text=Lucía Gómez Fernández');
    await audit(page, w + '-club');
    await page.locator('button[aria-label*="Lucía Gómez"]').click();
    await audit(page, w + '-club-whatsapp');
    await context.close();
  });
}

test('movil barra de navegación inferior: se ve en celular, navega y no tapa el contenido', async () => {
  let { page, context } = await openPage(app.browser, fixtures.makeSeed(), { width: 390, height: 780 });
  await loginAsOwner(page);
  await page.waitForSelector('text=Almacén Uno', { timeout: 20000 });
  await page.keyboard.press('Escape');
  const nav = page.locator('nav[aria-label="Navegación principal"]');
  await nav.waitFor({ timeout: 5000 });
  const box = await nav.boundingBox();
  assert.ok(box && Math.abs(box.y + box.height - 780) <= 1, 'la barra queda pegada abajo');
  await nav.locator('button', { hasText: 'Catálogo' }).click();
  await page.waitForSelector('[role=tablist][aria-label="Secciones del catálogo"]', { timeout: 15000 });
  assert.match(await nav.locator('[aria-current=page]').innerText(), /Catálogo/);
  await context.close();
  // en computadora no aparece
  ({ page, context } = await openPage(app.browser, fixtures.makeSeed(), { width: 1280, height: 800 }));
  await loginAsOwner(page);
  await page.waitForSelector('text=Almacén Uno', { timeout: 20000 });
  assert.equal(await page.locator('nav[aria-label="Navegación principal"]').isVisible(), false);
  await context.close();
});

// Ninguna sección del menú se ensancha más que la pantalla (había que achicar la página para verla completa)
test('movil: todas las secciones del menú entran en el ancho de la pantalla', async () => {
  const sections = ['Agenda Rápida', 'Boletas impagas', 'Rendición de Reparto', 'Historial de Pagadas', 'Cartera de Clientes', 'Preventistas / Vendedores', 'WhatsApp Automático', 'Avisos a Vendedores', 'Auditoría de Mora', 'Catálogo Online', 'Historial Ventas Web', 'Estudio de Flyers', 'Ajustes y Dueños'];
  const { page, context } = await openPage(app.browser, fixtures.makeSeed(), { width: 360, height: 740 });
  await loginAsOwner(page);
  await page.waitForSelector('text=Almacén Uno', { timeout: 20000 });
  await page.keyboard.press('Escape');
  const wide = [];
  for (const name of sections) {
    await page.locator('nav[aria-label="Navegación principal"] button', { hasText: 'Más' }).click({ timeout: 5000 }).catch(async (e) => {
      const top = await page.evaluate(() => { const el = document.elementFromPoint(300, 740 - 20); return el ? el.tagName + '.' + String(el.className).slice(0, 80) + ' ' + (el.closest('[role=dialog]')?.getAttribute('aria-label') || '') : 'nada'; });
      throw new Error('Más tapado por: ' + top + ' | ' + String(e).slice(0, 60));
    });
    await page.waitForTimeout(300);
    const btn = page.locator('button:visible', { hasText: name }).first();
    await btn.scrollIntoViewIfNeeded();
    await btn.click();
    await page.waitForTimeout(900);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (over > 1) wide.push(name + ' (+' + over + ' px)');
  }
  assert.deepEqual(wide, [], 'secciones más anchas que la pantalla');
  await context.close();
});

for (const w of [360, 320]) {
  test('movil packs: ventana de crear pack y venta de pack ' + w, async () => {
    const seed = fixtures.makeSeed();
    const nowIso = new Date().toISOString();
    seed.tables.catalog_products = [
      { business_id: 'biz1', id: 'p1', data: { id: 'p1', name: 'Gaseosa cola 2,25 L sabor original', description: '', price: 2500, category: 'Bebidas', available: true, stockQuantity: 600, createdAt: nowIso, updatedAt: nowIso } },
      { business_id: 'biz1', id: 'p2', data: { id: 'p2', name: 'Pack de gaseosa cola 2,25 L x6', description: '', price: 15000, category: 'Bebidas', available: true, packOfProductId: 'p1', packUnits: 6, stockQuantity: 100, createdAt: nowIso, updatedAt: nowIso } },
    ];
    const { page, context } = await openPage(app.browser, seed, { width: w, height: 600 });
    await loginAsOwner(page);
    await page.waitForSelector('text=Almacén Uno', { timeout: 20000 });
    await page.keyboard.press('Escape');
    await page.locator('nav[aria-label="Navegación principal"] button', { hasText: 'Catálogo' }).click();
    await page.waitForSelector('[role=tablist][aria-label="Secciones del catálogo"]', { timeout: 15000 });
    await audit(page, w + '-catalogo-con-packs');
    await page.locator('button', { hasText: /Pack x6/ }).first().click();
    await page.locator('[aria-label="Pack de este producto"]').waitFor();
    await auditDialogs(page, w + '-pack-modal');
    await page.locator('[aria-label="Pack de este producto"] button[aria-label="Cerrar"]').click();
    await page.locator('button[aria-label="Cobrar / Venta"]:visible').first().click();
    const dlg = page.locator('[aria-label="Venta de mostrador"]');
    await dlg.locator('button[role=radio]', { hasText: 'Venta de pack' }).click();
    await dlg.locator('input[placeholder^="Buscá el producto"]').fill('Gaseosa');
    await dlg.locator('button', { hasText: /trae 6 u\./ }).waitFor();
    await audit(page, w + '-venta-pack');
    await auditDialogs(page, w + '-venta-pack');
    await context.close();
  });
}
