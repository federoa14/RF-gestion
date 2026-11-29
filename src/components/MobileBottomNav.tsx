import React from 'react';
import { LayoutDashboard, Menu, ShoppingBag, Store, Users, Wallet } from 'lucide-react';

interface MobileBottomNavProps {
  activeTab: string;
  onSelect: (tab: string) => void;
  /** Abre la venta de mostrador (solo si el comercio tiene catálogo). */
  onCounterSale?: () => void;
  showCatalog: boolean;
  onOpenMenu: () => void;
  catalogBadge?: number;
}

/**
 * Barra de navegación inferior para el celular: lo que más se usa queda al alcance del pulgar,
 * con "Cobrar" destacado en el centro. El resto del menú sigue en "Más".
 */
export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeTab,
  onSelect,
  onCounterSale,
  showCatalog,
  onOpenMenu,
  catalogBadge,
}) => {
  const item = (id: string, label: string, Icon: React.ElementType, badge?: number) => {
    const active = activeTab === id;
    return (
      <button
        key={id}
        type="button"
        onClick={() => onSelect(id)}
        aria-current={active ? 'page' : undefined}
        className={`relative flex-1 flex flex-col items-center justify-center gap-0.5 py-1.5 cursor-pointer transition-colors ${
          active ? 'text-white' : 'text-slate-400 hover:text-slate-200'
        }`}
      >
        <span className={`relative flex items-center justify-center w-12 h-7 rounded-full ${active ? 'bg-white/15' : ''}`}>
          <Icon className="w-5 h-5" />
          {badge ? (
            <span className="absolute -top-1 right-0 min-w-4 h-4 px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold leading-4 text-center">
              {badge > 9 ? '9+' : badge}
            </span>
          ) : null}
        </span>
        <span className="text-[11px] font-semibold leading-none">{label}</span>
      </button>
    );
  };

  return (
    <nav
      aria-label="Navegación principal"
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#0B1933] border-t border-white/10 shadow-[0_-6px_20px_rgba(2,8,23,0.35)] flex items-stretch px-1 min-h-[3.75rem]"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      {item('boletas', 'Boletas', LayoutDashboard)}
      {item('clientes', 'Clientes', Users)}
      {onCounterSale ? (
        <div className="flex-1 flex items-start justify-center pb-1">
          <button
            type="button"
            onClick={onCounterSale}
            aria-label="Cobrar / Venta"
            className="-mt-5 flex flex-col items-center gap-0.5 cursor-pointer"
          >
            <span className="w-14 h-14 rounded-full bg-emerald-500 hover:bg-emerald-400 text-white shadow-lg shadow-emerald-900/40 ring-4 ring-[#0B1933] flex items-center justify-center">
              <Wallet className="w-6 h-6" />
            </span>
            <span className="text-[11px] font-bold text-emerald-300 leading-none">Cobrar</span>
          </button>
        </div>
      ) : null}
      {showCatalog ? item('catalogo', 'Catálogo', Store, catalogBadge) : item('agenda', 'Agenda', ShoppingBag)}
      <button
        type="button"
        onClick={onOpenMenu}
        className="flex-1 flex flex-col items-center justify-center gap-0.5 py-1.5 text-slate-400 hover:text-slate-200 cursor-pointer"
      >
        <span className="flex items-center justify-center w-12 h-7">
          <Menu className="w-5 h-5" />
        </span>
        <span className="text-[11px] font-semibold leading-none">Más</span>
      </button>
    </nav>
  );
};
