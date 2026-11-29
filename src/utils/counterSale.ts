export const round2 = (n: number) => Math.round(n * 100) / 100;

/** Convierte lo que escribe el vendedor ("12,5") en número; null si no es válido. */
export function parseAmount(raw: string): number | null {
  const v = parseFloat(String(raw ?? '').trim().replace(',', '.'));
  return Number.isFinite(v) && v >= 0 ? v : null;
}

/** Porcentaje escrito a mano: entre 0 y 100, con decimales. null si no es válido. */
export function parsePercent(raw: string): number | null {
  const v = parseAmount(raw);
  if (v === null || v > 100) return null;
  return round2(v);
}

/** Efectivo: cuánto vuelto dar, o cuánto falta si lo entregado no alcanza. */
export function computeCashChange(total: number, givenRaw: string): { given: number | null; change: number; missing: number } {
  const given = parseAmount(givenRaw);
  if (given === null || String(givenRaw).trim() === '') return { given: null, change: 0, missing: 0 };
  const diff = round2(given - total);
  return { given, change: diff > 0 ? diff : 0, missing: diff < 0 ? round2(-diff) : 0 };
}

export interface DiscountInputLine {
  key: string;
  unit: number;
  quantity: number;
}

export interface DiscountedLine {
  key: string;
  subtotal: number; // antes del descuento
  discountAmount: number;
  net: number; // lo que se cobra del renglón
  unit: number; // precio unitario ya con descuento
  discounted: boolean;
}

/**
 * Descuento manual: se aplica a los renglones elegidos (para "toda la compra" se pasan todos).
 * El total cobrado es la suma de los renglones con descuento.
 */
export function applyCounterDiscount(
  lines: DiscountInputLine[],
  percent: number,
  selectedKeys: ReadonlySet<string> | 'all'
): { lines: DiscountedLine[]; subtotal: number; discountAmount: number; total: number } {
  const pct = Math.min(100, Math.max(0, Number.isFinite(percent) ? percent : 0));
  const out = lines.map((l): DiscountedLine => {
    const subtotal = round2(l.unit * l.quantity);
    const on = pct > 0 && (selectedKeys === 'all' || selectedKeys.has(l.key));
    const discountAmount = on ? round2((subtotal * pct) / 100) : 0;
    const net = round2(subtotal - discountAmount);
    return { key: l.key, subtotal, discountAmount, net, unit: l.quantity > 0 ? round2(net / l.quantity) : l.unit, discounted: on };
  });
  const subtotal = round2(out.reduce((a, l) => a + l.subtotal, 0));
  const discountAmount = round2(out.reduce((a, l) => a + l.discountAmount, 0));
  return { lines: out, subtotal, discountAmount, total: round2(subtotal - discountAmount) };
}
