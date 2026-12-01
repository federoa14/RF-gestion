import React, { useMemo, useState } from 'react';
import { ArrowLeft, Boxes, Camera, CheckCircle2, Minus, Percent, Plus, Search, ShoppingBag, Trash2, UserPlus, X } from 'lucide-react';
import type {
  CatalogPaymentBreakdown,
  CatalogPaymentMethod,
  CatalogPickupOrder,
  CatalogPickupOrderItem,
  CatalogProduct,
  CatalogProductVariant,
} from '../types';
import { getMaxQuantityForLine, getPackUnits, getPacksOfProduct, getWholesaleUnitPrice } from '../utils/catalogStock';
import { applyCounterDiscount, computeCashChange, parsePercent } from '../utils/counterSale';
import { BarcodeScannerModal } from './BarcodeScannerModal';

interface CounterSaleModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: CatalogProduct[];
  tenantId: string;
  tenantCode?: string;
  storeName: string;
  currencySymbol: string;
  onConfirmSale: (order: CatalogPickupOrder) => void;
}

interface CartLine {
  key: string;
  product: CatalogProduct;
  variant?: CatalogProductVariant;
  quantity: number;
}

const toPackLines = (cart: CartLine[]) => cart.map((l) => ({ key: l.key, productId: l.product.id, variantId: l.variant?.id, quantity: l.quantity }));

const normCode = (c?: string) => (c || '').trim().toLowerCase().replace(/^0+(?=\d)/, '');

type PayMode = 'efectivo' | 'tarjeta' | 'transferencia' | 'mercadopago' | 'mixto' | 'cuenta';

const PAY_MODES: Array<{ id: PayMode; label: string }> = [
  { id: 'efectivo', label: 'Efectivo' },
  { id: 'tarjeta', label: 'Tarjeta' },
  { id: 'cuenta', label: 'Cuenta corriente' },
  { id: 'transferencia', label: 'Transferencia' },
  { id: 'mercadopago', label: 'Mercado Pago' },
  { id: 'mixto', label: 'Mixto' },
];

const money = (v: string) => Math.max(0, Math.round((parseFloat(v.replace(',', '.')) || 0) * 100) / 100);


/**
 * Venta de mostrador: se agregan productos escaneando el código de barras o a mano,
 * se elige cómo pagó el cliente y se registra la venta (descuenta stock y queda en el historial).
 */
export const CounterSaleModal: React.FC<CounterSaleModalProps> = ({
  isOpen,
  onClose,
  products,
  tenantId,
  tenantCode,
  storeName,
  currencySymbol,
  onConfirmSale,
}) => {
  const [cart, setCart] = useState<CartLine[]>([]);
  const [search, setSearch] = useState('');
  const [packMode, setPackMode] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const [scanMessage, setScanMessage] = useState('');
  const [payMode, setPayMode] = useState<PayMode>('efectivo');
  const [payOpen, setPayOpen] = useState(false);
  const [addCustomer, setAddCustomer] = useState(false);
  const [discountPct, setDiscountPct] = useState('');
  const [discountScope, setDiscountScope] = useState<'total' | 'productos'>('total');
  const [discountKeys, setDiscountKeys] = useState<string[]>([]);
  const [mixCash, setMixCash] = useState('');
  const [mixCard, setMixCard] = useState('');
  const [mixTransfer, setMixTransfer] = useState('');
  const [mixMp, setMixMp] = useState('');
  const [cashGiven, setCashGiven] = useState('');
  const [customerDni, setCustomerDni] = useState('');
  const [customer, setCustomer] = useState('');
  const [message, setMessage] = useState('');
  const [payMessage, setPayMessage] = useState('');

  const fmt = (n: number) => `${currencySymbol} ${Math.round(n).toLocaleString('es-AR')}`;

  // Los productos son los del catálogo online (se actualizan solos: precio, stock, altas y bajas)
  const available = products;

  const results = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    return available
      .filter((p) => !packMode || getPackUnits(p) === 0)
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          (p.sku || '').toLowerCase().includes(q) ||
          (p.variants || []).some((v) => (v.sku || '').toLowerCase().includes(q))
      )
      .slice(0, 8);
  }, [available, search, packMode]);

  const addLine = (product: CatalogProduct, variant?: CatalogProductVariant): string => {
    const key = `${product.id}::${variant?.id || 'base'}`;
    const label = `${product.name}${variant ? ` · ${variant.label}` : ''}`;
    const existing = cart.find((l) => l.key === key);
    const nextQty = (existing?.quantity || 0) + 1;
    // las unidades sueltas y los packs del mismo producto comparten el stock
    const max = getMaxQuantityForLine(products, toPackLines(cart), product.id, variant?.id, key);
    if (max !== null && nextQty > max) {
      return max <= 0 ? `"${label}" no tiene stock disponible.` : `Solo se pueden agregar ${max} de "${label}" (el stock se comparte con sus packs y unidades).`;
    }
    setCart((prev) =>
      existing
        ? prev.map((l) => (l.key === key ? { ...l, quantity: nextQty } : l))
        : [...prev, { key, product, variant, quantity: 1 }]
    );
    return `✔ ${label} agregado`;
  };

  const handleProductPick = (product: CatalogProduct) => {
    if (packMode) return; // en venta de pack se elige el pack de la lista
    if (product.variants && product.variants.length > 0) {
      setSearch(product.name); // se elige la variante en la lista
      return;
    }
    setMessage(addLine(product));
    setSearch('');
  };

  const handleScanned = (rawCode: string) => {
    const code = normCode(rawCode);
    let foundProduct: CatalogProduct | undefined;
    let foundVariant: CatalogProductVariant | undefined;
    for (const p of available) {
      const v = (p.variants || []).find((x) => normCode(x.sku) === code);
      if (v) {
        foundProduct = p;
        foundVariant = v;
        break;
      }
      if (normCode(p.sku) === code) {
        foundProduct = p;
        break;
      }
    }
    if (!foundProduct) {
      setScanMessage(`El código ${rawCode} no está cargado en ningún producto.`);
      return;
    }
    if (packMode && getPackUnits(foundProduct) === 0) {
      setSearch(foundProduct.name);
      setScanMessage(`"${foundProduct.name}": elegí el pack en la lista.`);
      return;
    }
    if (!foundVariant && foundProduct.variants && foundProduct.variants.length > 0) {
      setScanMessage(`"${foundProduct.name}" tiene variantes: elegila a mano en la lista.`);
      setSearch(foundProduct.name);
      return;
    }
    setScanMessage(addLine(foundProduct, foundVariant));
  };

  // Cada renglón se vuelve a leer del catálogo: si cambió el precio o el stock mientras se carga la venta, se ve el dato actual
  const resolved = cart.map((l) => {
    const live = products.find((p) => p.id === l.product.id);
    const liveVariant = l.variant ? live?.variants?.find((v) => v.id === l.variant!.id) : undefined;
    return {
      ...l,
      product: live || l.product,
      variant: liveVariant || l.variant,
      gone: !live || Boolean(l.variant && !liveVariant),
    };
  });
  const lines = resolved.map((l) => {
    const qtyOfProduct = resolved.filter((x) => x.product.id === l.product.id).reduce((a, x) => a + x.quantity, 0);
    const price = getWholesaleUnitPrice(l.product, l.variant, qtyOfProduct);
    const max = getMaxQuantityForLine(products, toPackLines(cart), l.product.id, l.variant?.id, l.key);
    return {
      ...l,
      unit: price.effectiveUnitPrice,
      regular: price.regularUnitPrice,
      wholesale: price.appliedWholesale,
      overStock: max !== null && l.quantity > max,
      maxStock: max,
    };
  });
  const discountPercent = discountPct.trim() === '' ? 0 : parsePercent(discountPct);
  const discountInvalid = discountPercent === null;
  const disc = applyCounterDiscount(
    lines.map((l) => ({ key: l.key, unit: l.unit, quantity: l.quantity })),
    discountPercent || 0,
    discountScope === 'total' ? 'all' : new Set(discountKeys)
  );
  const discByKey = new Map(disc.lines.map((d) => [d.key, d]));
  const subtotalBeforeDiscount = disc.subtotal;
  const total = disc.total;
  const noProductsPicked = discountScope === 'productos' && (discountPercent || 0) > 0 && discountKeys.every((k) => !lines.some((l) => l.key === k));

  // Cómo se paga: cuánto en cada medio y cuánto queda a cuenta
  const breakdown: CatalogPaymentBreakdown = (() => {
    const t = Math.round(total * 100) / 100;
    const z = { efectivo: 0, tarjeta: 0, transferencia: 0, mercadopago: 0, aCuenta: 0 };
    if (payMode === 'efectivo') return { ...z, efectivo: t };
    if (payMode === 'tarjeta') return { ...z, tarjeta: t };
    if (payMode === 'transferencia') return { ...z, transferencia: t };
    if (payMode === 'mercadopago') return { ...z, mercadopago: t };
    if (payMode === 'cuenta') return { ...z, aCuenta: t };
    const e = money(mixCash);
    const c = money(mixCard);
    const tr = money(mixTransfer);
    const mp = money(mixMp);
    return { efectivo: e, tarjeta: c, transferencia: tr, mercadopago: mp, aCuenta: Math.max(0, Math.round((t - e - c - tr - mp) * 100) / 100) };
  })();
  const paidTotal = breakdown.efectivo + (breakdown.tarjeta || 0) + breakdown.transferencia + breakdown.mercadopago;
  const overpaid = payMode === 'mixto' && paidTotal > total + 0.009;
  const cash = payMode === 'efectivo' ? computeCashChange(total, cashGiven) : { given: null, change: 0, missing: 0 };
  const change = cash.change;

  const changeQty = (key: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((l) => {
          if (l.key !== key) return l;
          const max = getMaxQuantityForLine(products, toPackLines(prev), l.product.id, l.variant?.id, l.key);
          const next = l.quantity + delta;
          if (delta > 0 && max !== null && next > max) return l;
          return { ...l, quantity: next };
        })
        .filter((l) => l.quantity > 0)
    );
  };

  const reset = () => {
    setCart([]);
    setSearch('');
    setCustomer('');
    setMessage('');
    setScanMessage('');
    setPayMode('efectivo');
    setMixCash('');
    setMixCard('');
    setMixTransfer('');
    setMixMp('');
    setCashGiven('');
    setCustomerDni('');
    setPayOpen(false);
    setPackMode(false);
    setPayMessage('');
    setAddCustomer(false);
    setDiscountPct('');
    setDiscountScope('total');
    setDiscountKeys([]);
  };

  // Primer paso: revisar la venta y abrir la ventana de cobro
  const validateCart = (): boolean => {
    if (lines.length === 0) {
      setMessage('Agregá al menos un producto.');
      return false;
    }
    const gone = lines.find((l) => l.gone);
    if (gone) {
      setMessage(`"${gone.product.name}" ya no está en el catálogo. Sacalo de la venta.`);
      return false;
    }
    const over = lines.find((l) => l.overStock);
    if (over) {
      setMessage(`Solo quedan ${over.maxStock} de "${over.product.name}" en stock. Ajustá la cantidad.`);
      return false;
    }
    if (discountInvalid) {
      setMessage('El porcentaje de descuento tiene que estar entre 0 y 100.');
      return false;
    }
    if (noProductsPicked) {
      setMessage('Elegí a qué productos aplicar el descuento, o pasalo a "Toda la compra".');
      return false;
    }
    return true;
  };

  const openPayment = () => {
    if (!validateCart()) return;
    setMessage('');
    setPayOpen(true);
  };

  const handleConfirm = () => {
    if (!validateCart()) {
      setPayOpen(false);
      return;
    }
    if (overpaid) {
      setPayMessage('Los montos superan el total de la venta. Revisalos.');
      return;
    }
    if (payMode === 'efectivo' && cash.missing > 0) {
      setPayMessage(`El efectivo no alcanza: faltan ${fmt(cash.missing)}.`);
      return;
    }
    const withCustomer = addCustomer || breakdown.aCuenta > 0;
    if (breakdown.aCuenta > 0 && !customer.trim()) {
      setPayMessage('Para la cuenta corriente, escribí el nombre del cliente.');
      return;
    }
    const customerName = withCustomer ? customer.trim() : '';
    const customerDniDigits = withCustomer ? customerDni.replace(/\D/g, '') : '';
    const nowIso = new Date().toISOString();
    const items: CatalogPickupOrderItem[] = lines.map((l) => ({
      productId: l.product.id,
      productName: l.product.name,
      sku: l.variant?.sku || l.product.sku,
      category: l.product.category,
      subfilters: l.product.subfilters,
      variantId: l.variant?.id,
      variantLabel: l.variant?.label,
      imageUrl: l.product.imageUrl,
      unitLabel: l.product.unitLabel,
      unitPrice: discByKey.get(l.key)?.unit ?? l.unit,
      regularUnitPrice: l.regular,
      appliedWholesale: l.wholesale,
      ...(discByKey.get(l.key)?.discounted
        ? { discountPercent: discountPercent || 0, discountAmount: discByKey.get(l.key)!.discountAmount }
        : {}),
      quantity: l.quantity,
      subtotal: discByKey.get(l.key)?.net ?? l.unit * l.quantity,
    }));
    const counterDiscount =
      disc.discountAmount > 0
        ? {
            percent: discountPercent || 0,
            scope: discountScope,
            amount: disc.discountAmount,
            productNames: discountScope === 'productos' ? lines.filter((l) => discByKey.get(l.key)?.discounted).map((l) => l.product.name) : undefined,
          }
        : undefined;
    const paidEntries: Array<[number, CatalogPaymentMethod]> = [
      [breakdown.efectivo, 'efectivo'],
      [breakdown.tarjeta || 0, 'tarjeta'],
      [breakdown.transferencia, 'transferencia'],
      [breakdown.mercadopago, 'mercadopago_dinero_cuenta'],
    ];
    const biggest = [...paidEntries].sort((a, b) => b[0] - a[0])[0];
    const mainMethod: CatalogPaymentMethod | 'fiado' = biggest[0] > 0 ? biggest[1] : 'fiado';
    const order: CatalogPickupOrder = {
      id: `ord-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      orderNumber: `MOS-${Date.now().toString().slice(-5)}`,
      tenantId,
      tenantCode,
      storeName,
      customerName: customerName || 'Venta de mostrador',
      customerPhone: '',
      deliveryMethod: 'retiro',
      customerDni: customerDniDigits || undefined,
      saleChannel: 'mostrador',
      paymentBreakdown: breakdown,
      cashReceived: payMode === 'efectivo' && cash.given !== null ? cash.given : undefined,
      confirmedPaymentMethod: mainMethod,
      preferredPaymentMethod: mainMethod === 'fiado' ? 'acordar' : mainMethod,
      paymentStatus: breakdown.aCuenta > 0 ? 'pendiente' : 'acreditado',
      notes: 'Venta de mostrador',
      items,
      subtotalBeforeDiscount: subtotalBeforeDiscount,
      counterDiscount,
      totalAmount: total,
      currencySymbol,
      status: 'retirado',
      stockDeducted: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    onConfirmSale(order);
    reset();
    onClose();
  };

  if (!isOpen) return null;

  return (
    <>
      <div className="fixed inset-0 z-[70] bg-slate-950/70 flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-modal="true" aria-label="Venta de mostrador">
        <div className="bg-white w-full sm:max-w-2xl max-h-[96dvh] rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden">
          <div className="px-4 py-3 bg-[#0B1933] text-white flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-bold">
              <ShoppingBag className="w-4 h-4" />
              Cobrar · Venta de mostrador
            </div>
            <button type="button" onClick={onClose} aria-label="Cerrar" className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer">
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="p-4 space-y-3 overflow-y-auto">
            <div className="inline-flex rounded-xl overflow-hidden border border-slate-200" role="radiogroup" aria-label="Tipo de venta">
              {(
                [
                  [false, 'Producto suelto'],
                  [true, 'Venta de pack'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={label}
                  type="button"
                  role="radio"
                  aria-checked={packMode === val}
                  onClick={() => {
                    setPackMode(val);
                    setSearch('');
                    setMessage('');
                  }}
                  className={`px-3.5 py-2 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                    packMode === val ? 'bg-[#0B1933] text-white' : 'bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {val && <Boxes className="w-3.5 h-3.5" />}
                  {label}
                </button>
              ))}
            </div>
            {packMode && (
              <p className="text-[11px] text-slate-500">
                Buscá el producto y elegí su pack. Cada pack que vendas descuenta sus unidades del stock del producto.
              </p>
            )}
            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={() => {
                  setScanMessage('');
                  setScanOpen(true);
                }}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                Escanear código
              </button>
              <div className="flex-1 relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={packMode ? 'Buscá el producto del pack…' : 'O buscá a mano por nombre o código…'}
                  autoComplete="off"
                  className="w-full pl-9 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900"
                />
              </div>
            </div>

            {message && <p className="text-[11px] font-semibold text-slate-600">{message}</p>}
            <p className="text-[10px] text-slate-400">
              Productos, precios y stock: los del catálogo online ({products.length} producto{products.length === 1 ? '' : 's'}). Si los cambiás ahí, se actualizan acá.
            </p>

            {search.trim() && (
              <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-56 overflow-y-auto">
                {results.length === 0 ? (
                  <p className="p-3 text-xs text-slate-500">No encontramos productos con ese texto.</p>
                ) : (
                  results.map((p) => (
                    <div key={p.id} className="p-2.5">
                      <button
                        type="button"
                        onClick={() => handleProductPick(p)}
                        className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
                      >
                        <span className="text-xs font-semibold text-slate-800 truncate">
                          {p.name}
                          {p.sku && <span className="ml-1.5 font-mono text-[10px] text-slate-400">{p.sku}</span>}
                          {p.available === false && (
                            <span className="ml-1.5 px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-semibold text-slate-500">Oculto en la tienda</span>
                          )}
                        </span>
                        <span className="text-xs font-mono text-slate-600 shrink-0">{fmt(p.price)}</span>
                      </button>
                      {packMode &&
                        (() => {
                          const packs = getPacksOfProduct(products, p.id);
                          if (packs.length === 0) {
                            return <p className="mt-1 text-[11px] text-slate-500">Este producto no tiene packs configurados. Se crean desde el catálogo, en el producto.</p>;
                          }
                          return (
                            <div className="flex flex-wrap gap-1.5 mt-1.5">
                              {packs.map((pk) => {
                                const avail = getMaxQuantityForLine(products, toPackLines(cart), pk.id);
                                return (
                                  <button
                                    key={pk.id}
                                    type="button"
                                    disabled={avail !== null && avail <= 0}
                                    onClick={() => {
                                      setMessage(addLine(pk));
                                      setSearch('');
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 disabled:opacity-50 disabled:cursor-not-allowed border border-amber-200 text-[11px] font-bold text-amber-950 cursor-pointer"
                                  >
                                    {pk.name} · trae {pk.packUnits} u. · {fmt(pk.price)}
                                    <span className="font-semibold text-amber-800"> · {avail === null ? 'sin límite' : `${avail} disponibles`}</span>
                                  </button>
                                );
                              })}
                            </div>
                          );
                        })()}
                      {!packMode && p.variants && p.variants.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mt-1.5">
                          {p.variants.map((v) => (
                            <button
                              key={v.id}
                              type="button"
                              onClick={() => {
                                setMessage(addLine(p, v));
                                setSearch('');
                              }}
                              className="px-2 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-[11px] font-semibold text-slate-700 cursor-pointer"
                            >
                              {v.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}

            <div className="border border-slate-200 rounded-xl">
              {lines.length === 0 ? (
                <p className="p-4 text-xs text-slate-500 text-center">
                  Todavía no hay productos. Escaneá un código o buscalo a mano.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {lines.map((l) => (
                    <li key={l.key} className="p-2.5 flex items-center gap-2">
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-semibold text-slate-800 truncate">
                          {l.product.name}
                          {l.variant && <span className="text-slate-500"> · {l.variant.label}</span>}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {fmt(l.unit)} c/u{l.wholesale ? ' · precio mayorista' : ''}
                        </div>
                        {l.gone && <div className="text-[11px] font-semibold text-rose-600">Ya no está en el catálogo</div>}
                        {l.overStock && !l.gone && (
                          <div className="text-[11px] font-semibold text-rose-600">Solo quedan {l.maxStock} en stock</div>
                        )}
                      </div>
                      <div className="inline-flex items-center gap-1">
                        <button type="button" onClick={() => changeQty(l.key, -1)} aria-label="Quitar uno" className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 cursor-pointer">
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="w-7 text-center text-xs font-bold tabular-nums">{l.quantity}</span>
                        <button type="button" onClick={() => changeQty(l.key, 1)} aria-label="Sumar uno" className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 cursor-pointer">
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="w-24 text-right text-xs font-bold font-mono tabular-nums">
                        {discByKey.get(l.key)?.discounted && (
                          <span className="block text-[10px] font-normal text-slate-400 line-through">{fmt(l.unit * l.quantity)}</span>
                        )}
                        {fmt(discByKey.get(l.key)?.net ?? l.unit * l.quantity)}
                      </div>
                      <button type="button" onClick={() => changeQty(l.key, -l.quantity)} aria-label="Eliminar" className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {lines.length > 0 && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2" aria-label="Descuento">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-bold text-slate-700 inline-flex items-center gap-1">
                    <Percent className="w-3.5 h-3.5" /> Descuento (opcional)
                  </span>
                  <div className="inline-flex items-center gap-1">
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      max={100}
                      step="any"
                      value={discountPct}
                      onChange={(e) => setDiscountPct(e.target.value)}
                      placeholder="0"
                      aria-label="Porcentaje de descuento"
                      className="w-20 px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-mono text-slate-900"
                    />
                    <span className="text-xs font-bold text-slate-600">%</span>
                  </div>
                  <div className="inline-flex rounded-lg overflow-hidden border border-slate-200" role="radiogroup" aria-label="A qué se aplica el descuento">
                    {(
                      [
                        ['total', 'Toda la compra'],
                        ['productos', 'Solo algunos productos'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        role="radio"
                        aria-checked={discountScope === id}
                        onClick={() => setDiscountScope(id)}
                        className={`px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer ${
                          discountScope === id ? 'bg-[#0B1933] text-white' : 'bg-white text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                {discountInvalid && <p className="text-[11px] font-semibold text-rose-600">Escribí un porcentaje entre 0 y 100.</p>}
                {discountScope === 'productos' && (
                  <div className="space-y-1">
                    <p className="text-[11px] text-slate-500">Marcá los productos que llevan descuento:</p>
                    <div className="flex flex-wrap gap-1.5">
                      {lines.map((l) => {
                        const on = discountKeys.includes(l.key);
                        return (
                          <label
                            key={l.key}
                            className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md border text-[11px] font-semibold cursor-pointer ${
                              on ? 'bg-rose-50 border-rose-300 text-rose-900' : 'bg-white border-slate-200 text-slate-700'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={on}
                              onChange={() => setDiscountKeys((prev) => (on ? prev.filter((k) => k !== l.key) : [...prev, l.key]))}
                              className="w-3.5 h-3.5"
                            />
                            {l.product.name}
                            {l.variant ? ` · ${l.variant.label}` : ''}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
                {disc.discountAmount > 0 && (
                  <div className="text-[11px] font-semibold text-slate-700 space-y-0.5" role="status">
                    <div>Subtotal: {fmt(subtotalBeforeDiscount)}</div>
                    <div className="text-rose-700">
                      Descuento {discountPercent}%: −{fmt(disc.discountAmount)}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
            <div>
              <div className="text-[11px] text-slate-500 font-semibold">
                Total a cobrar{disc.discountAmount > 0 ? ` (con ${discountPercent}% de descuento)` : ''}
              </div>
              <div className="text-xl font-extrabold font-mono tabular-nums text-slate-900">{fmt(total)}</div>
            </div>
            <button
              type="button"
              onClick={openPayment}
              disabled={lines.length === 0}
              className="inline-flex items-center gap-1.5 px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-bold cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              Cobrar
            </button>
          </div>
        </div>
      </div>

      {payOpen && (
        <div className="fixed inset-0 z-[75] bg-slate-950/70 flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-modal="true" aria-label="Cobrar venta">
          <div className="bg-white w-full sm:max-w-md max-h-[96dvh] rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden">
            <div className="px-4 py-3 bg-emerald-700 text-white flex items-center justify-between gap-3">
              <button type="button" onClick={() => setPayOpen(false)} className="inline-flex items-center gap-1.5 text-sm font-bold cursor-pointer">
                <ArrowLeft className="w-4 h-4" /> Cobrar
              </button>
              <div className="text-right">
                <div className="text-[10px] font-semibold text-white/80">Total a cobrar</div>
                <div className="text-lg font-extrabold font-mono tabular-nums">{fmt(total)}</div>
              </div>
            </div>

            <div className="p-4 space-y-4 overflow-y-auto">
              <div className="space-y-2">
                <label className="text-[11px] font-bold text-slate-700 block">¿Cómo paga?</label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5" role="radiogroup" aria-label="Medio de pago">
                  {PAY_MODES.map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      role="radio"
                      aria-checked={payMode === o.id}
                      onClick={() => {
                        setPayMode(o.id);
                        setPayMessage('');
                        if (o.id === 'cuenta') setAddCustomer(true);
                      }}
                      className={`px-3 py-2.5 rounded-lg text-xs font-bold border cursor-pointer ${
                        payMode === o.id ? 'bg-[#0B1933] text-white border-[#0B1933]' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>

                {payMode === 'efectivo' && (
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="font-semibold text-slate-700" htmlFor="cash-given">El cliente entrega</label>
                      <input
                        id="cash-given"
                        type="number"
                        inputMode="decimal"
                        min={0}
                        value={cashGiven}
                        onChange={(e) => setCashGiven(e.target.value)}
                        placeholder={String(Math.round(total))}
                        className="w-32 px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg font-mono text-slate-900"
                      />
                    </div>
                    {change > 0 && <div className="text-base font-extrabold text-emerald-800">Vuelto a dar: {fmt(change)}</div>}
                    {cash.given !== null && cash.change === 0 && cash.missing === 0 && (
                      <div className="font-semibold text-emerald-800">Justo, sin vuelto.</div>
                    )}
                    {cash.missing > 0 && <div className="font-bold text-rose-700">Falta: {fmt(cash.missing)}</div>}
                  </div>
                )}

                {payMode === 'mixto' && (
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    {(
                      [
                        ['Efectivo', mixCash, setMixCash],
                        ['Tarjeta', mixCard, setMixCard],
                        ['Transferencia', mixTransfer, setMixTransfer],
                        ['Mercado Pago', mixMp, setMixMp],
                      ] as const
                    ).map(([label, value, setter]) => (
                      <label key={label} className="block space-y-1">
                        <span className="font-semibold text-slate-700">{label}</span>
                        <input
                          type="number"
                          inputMode="decimal"
                          min={0}
                          value={value}
                          onChange={(e) => setter(e.target.value)}
                          placeholder="0"
                          aria-label={`Monto en ${label}`}
                          className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg font-mono text-slate-900"
                        />
                      </label>
                    ))}
                  </div>
                )}

                {(payMode === 'mixto' || payMode === 'cuenta') && (
                  <p className={`text-[11px] font-semibold ${overpaid ? 'text-rose-600' : 'text-slate-600'}`} role="status">
                    {overpaid
                      ? 'Los montos superan el total.'
                      : breakdown.aCuenta > 0
                      ? `Queda en cuenta corriente (por cobrar): ${fmt(breakdown.aCuenta)} — hace falta el nombre del cliente.`
                      : 'Pagado completo.'}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <div className="text-[11px] font-bold text-slate-700">¿Agregar cliente?</div>
                <div className="inline-flex rounded-lg overflow-hidden border border-slate-200" role="radiogroup" aria-label="Agregar cliente">
                  {(
                    [
                      [false, 'Sin cliente'],
                      [true, 'Agregar cliente'],
                    ] as const
                  ).map(([val, label]) => {
                    const active = (addCustomer || breakdown.aCuenta > 0) === val;
                    return (
                      <button
                        key={label}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        disabled={!val && breakdown.aCuenta > 0}
                        onClick={() => setAddCustomer(val)}
                        className={`px-3 py-2 text-xs font-semibold cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 inline-flex items-center gap-1.5 ${
                          active ? 'bg-[#0B1933] text-white' : 'bg-white text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {val && <UserPlus className="w-3.5 h-3.5" />}
                        {label}
                      </button>
                    );
                  })}
                </div>
                {(addCustomer || breakdown.aCuenta > 0) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="text-[11px] font-bold text-slate-700 block mb-1">
                        Nombre del cliente {breakdown.aCuenta > 0 ? '*' : ''}
                      </label>
                      <input
                        type="text"
                        value={customer}
                        onChange={(e) => setCustomer(e.target.value)}
                        maxLength={60}
                        autoComplete="off"
                        placeholder="Nombre del cliente"
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-700 block mb-1">DNI (opcional, para puntos)</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={customerDni}
                        onChange={(e) => setCustomerDni(e.target.value)}
                        maxLength={12}
                        autoComplete="off"
                        placeholder="Solo números"
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono text-slate-900"
                      />
                    </div>
                  </div>
                )}
              </div>

              {payMessage && <p className="text-[11px] font-bold text-rose-600" role="alert">{payMessage}</p>}
            </div>

            <div className="px-4 py-3 border-t border-slate-200 bg-slate-50">
              <button
                type="button"
                onClick={handleConfirm}
                className="w-full inline-flex items-center justify-center gap-1.5 px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                Confirmar cobro · {fmt(total)}
              </button>
            </div>
          </div>
        </div>
      )}

      <BarcodeScannerModal
        isOpen={scanOpen}
        onClose={() => setScanOpen(false)}
        onDetected={handleScanned}
        continuous
        title="Escanear productos"
        statusMessage={scanMessage || 'Escaneá cada producto: se suma solo a la venta.'}
      />
    </>
  );
};
