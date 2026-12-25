'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, CheckCircle2, ChevronDown, Search, X } from 'lucide-react';
import {
  SHOP_TYPE_DESCRIPTIONS,
  SHOP_TYPE_LABELS,
  SHOP_TYPE_SHORT_LABELS,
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
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const filteredTypes = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return SHOP_TYPES;
    return SHOP_TYPES.filter(
      (t) =>
        SHOP_TYPE_LABELS[t].toLowerCase().includes(q) ||
        SHOP_TYPE_SHORT_LABELS[t].toLowerCase().includes(q) ||
        SHOP_TYPE_DESCRIPTIONS[t].toLowerCase().includes(q),
    );
  }, [query]);

  const toggleType = (type: ShopType) => {
    const exists = safeSelected.includes(type);
    if (exists) {
      if (safeSelected.length <= 1) return;
      const remaining = safeSelected.filter((t) => t !== type);
      const nextPrimary = primaryType === type ? remaining[0] : primaryType;
      onChange({ primaryType: nextPrimary, enabledTypes: remaining });
    } else {
      onChange({ primaryType, enabledTypes: [...safeSelected, type] });
    }
  };

  return (
    <div ref={containerRef} className="relative space-y-2">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="listbox"
        className="flex w-full items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-left transition hover:border-brand-400 hover:bg-white focus:border-brand-600 focus:bg-white focus:outline-none"
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {safeSelected.map((t) => {
              const isPrimary = primaryType === t && safeSelected.length > 1;
              return (
                <span
                  key={t}
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                    darkActive
                      ? 'bg-forest-900 text-limeglow-300'
                      : 'bg-brand-700 text-white'
                  }`}
                >
                  <span>{SHOP_TYPE_SHORT_LABELS[t]}</span>
                  {isPrimary ? (
                    <span className="rounded bg-limeglow-400 px-1 text-[9px] font-extrabold text-forest-950">
                      Principal
                    </span>
                  ) : null}
                  {safeSelected.length > 1 ? (
                    <span
                      role="button"
                      tabIndex={-1}
                      aria-label={`Retirer ${SHOP_TYPE_SHORT_LABELS[t]}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleType(t);
                      }}
                      className="ml-0.5 inline-flex h-3.5 w-3.5 items-center justify-center rounded-full bg-white/15 hover:bg-white/30"
                    >
                      <X className="h-2.5 w-2.5" />
                    </span>
                  ) : null}
                </span>
              );
            })}
          </div>
          <p className="mt-1 text-[10.5px] text-slate-500">
            {safeSelected.length} secteur(s) sélectionné(s) — cliquez pour choisir ou cumuler plusieurs activités
          </p>
        </div>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      {open ? (
        <div
          role="listbox"
          aria-multiselectable="true"
          className="z-30 w-full rounded-2xl border border-slate-200 bg-white p-2.5 shadow-xl"
        >
          <div className="relative mb-2">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Rechercher un secteur (ex. Vêtements, Jouets, Alimentation…)"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 focus:border-brand-500 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="max-h-64 space-y-1 overflow-y-auto pr-1">
            {filteredTypes.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-500">Aucun secteur trouvé.</p>
            ) : (
              filteredTypes.map((t) => {
                const active = safeSelected.includes(t);
                const isPrimary = primaryType === t && safeSelected.length > 1;
                return (
                  <button
                    key={t}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onClick={() => toggleType(t)}
                    className={`flex w-full items-start justify-between gap-2.5 rounded-xl px-3 py-2 text-left transition ${
                      active
                        ? 'bg-emerald-50 text-forest-950 ring-1 ring-emerald-300'
                        : 'hover:bg-slate-50 text-slate-800'
                    }`}
                  >
                    <div className="flex min-w-0 items-start gap-2.5">
                      <span
                        className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                          active
                            ? 'border-forest-900 bg-forest-900 text-limeglow-300'
                            : 'border-slate-300 bg-white'
                        }`}
                      >
                        {active ? <Check className="h-3 w-3" /> : null}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-bold leading-snug">
                            {SHOP_TYPE_LABELS[t]}
                          </span>
                          {isPrimary ? (
                            <span className="rounded-full bg-forest-900 px-1.5 py-0.5 text-[9px] font-bold text-limeglow-300">
                              Principal
                            </span>
                          ) : null}
                          {!compact ? (
                            <span
                              className={`rounded-full px-1.5 py-0.5 text-[9px] font-semibold ${
                                t === 'STREET_SHOP'
                                  ? 'bg-amber-100 text-amber-900'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {t === 'STREET_SHOP' ? 'Retrait boutique' : 'Retrait + Livraison'}
                            </span>
                          ) : null}
                        </div>
                        {!compact ? (
                          <p className="mt-0.5 line-clamp-1 text-[10.5px] text-slate-500">
                            {SHOP_TYPE_DESCRIPTIONS[t]}
                          </p>
                        ) : null}
                      </div>
                    </div>
                    {active ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    ) : null}
                  </button>
                );
              })
            )}
          </div>

          <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-2">
            <span className="text-[11px] text-slate-500">
              {safeSelected.length} sélectionné(s)
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg bg-forest-900 px-3 py-1 text-xs font-bold text-white hover:bg-forest-800"
            >
              Valider la sélection
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
