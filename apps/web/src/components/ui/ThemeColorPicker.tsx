'use client';

import React from 'react';
import { Check, Palette, RotateCcw } from 'lucide-react';
import {
  DEFAULT_THEME_COLOR,
  THEME_COLOR_PRESETS,
  normalizeThemeColor,
} from '@shopcontrol/shared';
import { applyThemeColorToDocument } from '@/lib/theme-client';

interface ThemeColorPickerProps {
  value: string | null | undefined;
  onChange: (nextColor: string | null) => void;
  disabled?: boolean;
  helperText?: string;
}

export function ThemeColorPicker({
  value,
  onChange,
  disabled = false,
  helperText,
}: ThemeColorPickerProps) {
  const effectiveHex = normalizeThemeColor(value) ?? DEFAULT_THEME_COLOR;
  const isDefault = effectiveHex === DEFAULT_THEME_COLOR;

  const handleSelect = (nextColor: string | null) => {
    if (disabled) return;
    const normalized = normalizeThemeColor(nextColor);
    applyThemeColorToDocument(normalized);
    onChange(normalized);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
          <Palette className="h-4 w-4 text-brand-700" aria-hidden="true" />
          <span>Couleur principale de l’interface</span>
        </div>
        {!isDefault ? (
          <button
            type="button"
            disabled={disabled}
            onClick={() => handleSelect(null)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            Vert par défaut
          </button>
        ) : null}
      </div>

      {helperText ? <p className="text-xs text-slate-500">{helperText}</p> : null}

      {/* Palettes prédéfinies */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {THEME_COLOR_PRESETS.map((preset) => {
          const active = effectiveHex === preset.hex.toLowerCase();
          return (
            <button
              key={preset.id}
              type="button"
              disabled={disabled}
              onClick={() => handleSelect(preset.hex === DEFAULT_THEME_COLOR ? null : preset.hex)}
              aria-pressed={active}
              className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-xs font-semibold transition ${
                active
                  ? 'border-brand-700 bg-brand-50 text-brand-900 ring-1 ring-brand-500/40'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
              }`}
            >
              <span
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg shadow-xs ring-1 ring-black/10"
                style={{ backgroundColor: preset.hex }}
              >
                {active ? <Check className="h-3.5 w-3.5 text-white" aria-hidden="true" /> : null}
              </span>
              <span className="min-w-0 truncate text-[11px] leading-tight">{preset.label}</span>
            </button>
          );
        })}
      </div>

      {/* Couleur libre personnalisée */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-porcelain-50 px-3 py-2.5">
        <div className="min-w-0">
          <p className="text-xs font-bold text-slate-800">Ou choisir une couleur sur mesure</p>
          <p className="text-[11px] text-slate-500">
            Code actif : <span className="font-mono font-bold uppercase">{effectiveHex}</span>
          </p>
        </div>
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50">
          <input
            type="color"
            disabled={disabled}
            value={effectiveHex}
            onChange={(e) => handleSelect(e.target.value)}
            aria-label="Choisir une couleur personnalisée"
            className="h-6 w-7 cursor-pointer rounded border-0 bg-transparent p-0"
          />
          <span>Palette libre</span>
        </label>
      </div>
    </div>
  );
}
