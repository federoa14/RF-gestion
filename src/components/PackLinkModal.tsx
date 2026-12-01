import React, { useState } from 'react';
import { Boxes, Trash2, X } from 'lucide-react';
import type { CatalogProduct } from '../types';

export interface PackDraft {
  units: number;
  name: string;
  price: number;
  variantId?: string;
}

interface PackLinkModalProps {
  base: CatalogProduct;
  /** Pack ya enlazado que se está editando (si no, se crea uno nuevo). */
  existing?: CatalogProduct;
  currencySymbol: string;
  onSave: (draft: PackDraft) => void;
  onDelete?: () => void;
  onClose: () => void;
}

/**
 * Enlaza un pack (caja, bulto, x6, x12…) a un producto: se configura una sola vez cuántas unidades trae
 * y desde ahí los packs que se pueden vender salen de las unidades que hay.
 */
export const PackLinkModal: React.FC<PackLinkModalProps> = ({ base, existing, currencySymbol, onSave, onDelete, onClose }) => {
  const [units, setUnits] = useState(existing?.packUnits ? String(existing.packUnits) : '');
  const [name, setName] = useState(existing?.name || '');
  const [price, setPrice] = useState(existing ? String(existing.price) : '');
  const [variantId, setVariantId] = useState(existing?.packOfVariantId || '');
  const [error, setError] = useState('');

  const hasVariants = Boolean(base.variants && base.variants.length > 0);
  const unitsNum = Math.floor(Number(units) || 0);
  const suggestedName = unitsNum >= 2 ? `Pack de ${base.name} x${unitsNum}` : '';
  const suggestedPrice = unitsNum >= 2 ? Math.round(base.price * unitsNum * 100) / 100 : 0;
  const baseStock = hasVariants
    ? variantId
      ? base.variants!.find((v) => v.id === variantId)?.stockQuantity
      : undefined
    : base.stockQuantity;
  const packsAvailable = typeof baseStock === 'number' && unitsNum >= 2 ? Math.floor(baseStock / unitsNum) : null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (unitsNum < 2) return setError('Escribí cuántas unidades trae el pack (2 o más).');
    if (hasVariants && !variantId) return setError('Elegí de qué variante es el pack.');
    const finalName = (name.trim() || suggestedName).replace(/\s+/g, ' ');
    const finalPrice = Number(String(price).replace(',', '.')) || suggestedPrice;
    if (finalPrice <= 0) return setError('Escribí el precio del pack.');
    setError('');
    onSave({ units: unitsNum, name: finalName, price: finalPrice, variantId: hasVariants ? variantId : undefined });
  };

  const field = 'w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900';

  return (
    <div className="fixed inset-0 z-[70] bg-slate-950/70 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Pack de este producto">
      <form onSubmit={submit} className="bg-white w-full max-w-md rounded-2xl shadow-2xl overflow-hidden">
        <div className="px-4 py-3 bg-[#0B1933] text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-bold min-w-0">
            <Boxes className="w-4 h-4 shrink-0" />
            <span className="truncate">{existing ? 'Editar pack' : 'Crear pack'} · {base.name}</span>
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-4 space-y-3">
          <p className="text-[11px] text-slate-500">
            Se configura una sola vez. Los packs disponibles salen de las unidades que hay: cada pack que se vende descuenta sus unidades de "{base.name}".
          </p>
          {hasVariants && (
            <label className="block space-y-1">
              <span className="text-xs font-bold text-slate-700">Variante</span>
              <select value={variantId} onChange={(e) => setVariantId(e.target.value)} className={field} aria-label="Variante del pack">
                <option value="">Elegí la variante…</option>
                {base.variants!.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="block space-y-1">
            <span className="text-xs font-bold text-slate-700">Unidades que trae el pack</span>
            <input type="number" inputMode="numeric" min={2} step={1} value={units} onChange={(e) => setUnits(e.target.value)} placeholder="Ej. 6" aria-label="Unidades por pack" className={`${field} font-mono`} />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-bold text-slate-700">Nombre del pack</span>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder={suggestedName || 'Ej. Pack x6'} maxLength={80} aria-label="Nombre del pack" className={field} />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-bold text-slate-700">Precio del pack ({currencySymbol})</span>
            <input type="number" inputMode="decimal" min={0} step="any" value={price} onChange={(e) => setPrice(e.target.value)} placeholder={suggestedPrice ? String(suggestedPrice) : ''} aria-label="Precio del pack" className={`${field} font-mono`} />
            {suggestedPrice > 0 && <span className="text-[10px] text-slate-400">Si lo dejás vacío se usa {currencySymbol} {suggestedPrice.toLocaleString('es-AR')} (precio por unidad × {unitsNum}).</span>}
          </label>
          {packsAvailable !== null && (
            <p className="text-xs font-bold text-emerald-700" role="status">
              Con el stock actual: {packsAvailable} pack{packsAvailable === 1 ? '' : 's'} disponible{packsAvailable === 1 ? '' : 's'}.
            </p>
          )}
          {error && <p className="text-xs font-bold text-rose-600" role="alert">{error}</p>}
        </div>
        <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
          {existing && onDelete ? (
            <button type="button" onClick={onDelete} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold text-rose-700 hover:bg-rose-50 cursor-pointer">
              <Trash2 className="w-3.5 h-3.5" /> Quitar pack
            </button>
          ) : (
            <span />
          )}
          <button type="submit" className="px-5 py-2.5 rounded-xl bg-[#0B1933] hover:bg-[#13264A] text-white text-xs font-bold cursor-pointer">
            {existing ? 'Guardar cambios' : 'Crear pack'}
          </button>
        </div>
      </form>
    </div>
  );
};
