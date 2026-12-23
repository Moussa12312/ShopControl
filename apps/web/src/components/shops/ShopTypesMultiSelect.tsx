'use client';

import React from 'react';
import { CheckCircle2 } from 'lucide-react';
import {
  SHOP_TYPE_DESCRIPTIONS,
  SHOP_TYPE_LABELS,
  SHOP_TYPES,
  ShopType,
} from '@shopcontrol/shared';

interface ShopTypesMultiSelectProps {
  selectedTypes: ShopType[];
  primaryType: ShopType;
  onChange: (next: { primaryType: ShopType; enabledTypes: ShopType[] }) => void;
  compact?: boolean;
  darkActive?: boolean;
}

export function ShopTypesMultiSelect({
  selectedTypes,
  primaryType,
  onChange,
  compact = false,
  darkActive = true,
}: ShopTypesMultiSelectProps) {
  const safeSelected: ShopType[] = selectedTypes.length > 0 ? selectedTypes : [primaryType];

  const toggleType = (type: ShopType) => {
    const exists = safeSelected.includes(type);
    if (exists) {
      if (safeSelected.length <= 1) return; // au moins 1 rayon requis
      const remaining = safeSelected.filter((t) => t !== type);
      const nextPrimary = primaryType === type ? remaining[0] : primaryType;
      onChange({ primaryType: nextPrimary, enabledTypes: remaining });
    } else {
      const nextList = [...safeSelected, type];
      onChange({ primaryType, enabledTypes: nextList });
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
        <span>
          Cochez un ou plusieurs rayons selon les activités réelles de la boutique.
        </span>
        <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-bold text-emerald-800">
          {safeSelected.length} rayon(s) sélectionné(s)
        </span>
      </div>

      <div className={`grid grid-cols-1 gap-2 ${compact ? 'sm:grid-cols-2' : 'sm:grid-cols-2'}`}>
        {SHOP_TYPES.map((t) => {
          const active = safeSelected.includes(t);
          const isPrimary = primaryType === t;
          return (
            <button
              key={t}
              type="button"
              onClick={() => toggleType(t)}
              aria-pressed={active}
              className={`rounded-2xl border p-2.5 sm:p-3 text-left transition ${
                active
                  ? darkActive
                    ? 'border-forest-900 bg-forest-900 text-white shadow-sm'
                    : 'border-brand-700 bg-brand-700 text-white shadow-sm'
                  : 'border-slate-200 bg-porcelain-50 text-slate-800 hover:border-brand-400 hover:bg-white'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-extrabold leading-snug">{SHOP_TYPE_LABELS[t]}</p>
                {active ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-limeglow-400" aria-hidden="true" />
                ) : null}
              </div>

              {!compact ? (
                <>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {t === 'STREET_SHOP' ? (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          active
                            ? 'bg-limeglow-400/20 text-limeglow-300'
                            : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        Retrait boutique uniquement
                      </span>
                    ) : (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          active
                            ? 'bg-white/15 text-emerald-100'
                            : 'bg-emerald-50 text-emerald-800'
                        }`}
                      >
                        Retrait + Livraison
                      </span>
                    )}
                    {active && safeSelected.length > 1 && isPrimary ? (
                      <span className="rounded-full bg-limeglow-400 px-2 py-0.5 text-[10px] font-extrabold text-forest-950">
                        Principal
                      </span>
                    ) : null}
                  </div>
                  <p
                    className={`mt-1 line-clamp-2 text-[11px] leading-snug ${
                      active ? 'text-emerald-100/85' : 'text-slate-500'
                    }`}
                  >
                    {SHOP_TYPE_DESCRIPTIONS[t]}
                  </p>
                </>
              ) : active && safeSelected.length > 1 && isPrimary ? (
                <span className="mt-1 inline-block rounded-full bg-limeglow-400 px-2 py-0.5 text-[9px] font-extrabold text-forest-950">
                  Rayon principal
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}
