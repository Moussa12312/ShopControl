'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Package,
  RefreshCw,
  Save,
  Search,
  Wallet,
} from 'lucide-react';
import { formatXof } from '@shopcontrol/shared';
import { apiFetch, ApiError } from '@/lib/api-client';
import { useAuth } from '@/components/providers/AuthProvider';
import { AppShell } from '@/components/layout/AppShell';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/ui/StateViews';

interface CostProductItem {
  id: string;
  name: string;
  sku: string;
  unit: string;
  categoryName: string | null;
  salePriceXof: number;
  wholesalePriceXof: number | null;
  wholesaleMinQty: number | null;
  costPriceXof: number | null;
  pendingSaleLinesCount: number;
  stockAvailable: number;
}

interface CostsOverviewResponse {
  missingCostCount: number;
  totalPendingSaleLines: number;
  items: CostProductItem[];
}

export default function OwnerCostsPage() {
  const { shops, selectedShopId } = useAuth();
  const shopId = useMemo(() => {
    if (selectedShopId && selectedShopId !== 'ALL' && shops.some((s) => s.shopId === selectedShopId)) {
      return selectedShopId;
    }
    return shops[0]?.shopId || '';
  }, [selectedShopId, shops]);

  const activeShopName = useMemo(
    () => shops.find((s) => s.shopId === shopId)?.shopName || 'Boutique',
    [shops, shopId],
  );

  const [data, setData] = useState<CostsOverviewResponse | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [filterMode, setFilterMode] = useState<'ALL' | 'MISSING'>('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!shopId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<CostsOverviewResponse>(
        `/shops/${shopId}/products/costs-overview`,
        { shopId },
      );
      setData(res);
      const initialDrafts: Record<string, string> = {};
      for (const item of res.items) {
        initialDrafts[item.id] = item.costPriceXof !== null ? String(item.costPriceXof) : '';
      }
      setDrafts(initialDrafts);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Chargement impossible.');
    } finally {
      setLoading(false);
    }
  }, [shopId]);

  useEffect(() => {
    setNotice(null);
    void load();
  }, [load]);

  const dirtyItems = useMemo(() => {
    if (!data) return [];
    const changed: Array<{ productId: string; costPriceXof: number | null }> = [];
    for (const item of data.items) {
      const raw = (drafts[item.id] ?? '').trim();
      const parsed = raw === '' ? null : Math.max(0, Math.round(Number(raw) || 0));
      if (parsed !== item.costPriceXof) {
        changed.push({ productId: item.id, costPriceXof: parsed });
      }
    }
    return changed;
  }, [data, drafts]);

  const filteredItems = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.items.filter((item) => {
      if (filterMode === 'MISSING' && item.costPriceXof !== null) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        (item.categoryName && item.categoryName.toLowerCase().includes(q))
      );
    });
  }, [data, filterMode, search]);

  const handleSaveAll = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!shopId || dirtyItems.length === 0) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{
        updatedProductsCount: number;
        syncedSaleLinesCount: number;
        syncedMovementsCount: number;
      }>(`/shops/${shopId}/products/costs-bulk`, {
        method: 'PATCH',
        shopId,
        body: { items: dirtyItems },
      });
      await load();
      setNotice(
        `${res.updatedProductsCount} coût(s) enregistré(s) · ${res.syncedSaleLinesCount} vente(s) passée(s) et ${res.syncedMovementsCount} mouvement(s) de stock synchronisé(s).`,
      );
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell
      allowedRoles={['OWNER']}
      title="Coûts d’achat & Synchronisation"
      subtitle={`Boutique active : ${activeShopName} — Renseignez vos coûts d’achat pour synchroniser vos marges même après vente.`}
      headerActions={
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="sc-hero-btn-ghost"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Actualiser
          </button>
          <button
            type="button"
            onClick={() => void handleSaveAll()}
            disabled={saving || dirtyItems.length === 0}
            className="sc-hero-btn-primary disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            {saving
              ? 'Synchro…'
              : `Enregistrer${dirtyItems.length > 0 ? ` (${dirtyItems.length})` : ''}`}
          </button>
        </div>
      }
    >
      <div className="space-y-3 sm:space-y-4">
        {notice ? (
          <div
            role="status"
            className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-900 sm:text-sm"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>{notice}</span>
          </div>
        ) : null}

        {error ? <ErrorState message={error} onRetry={load} /> : null}

        {loading ? (
          <LoadingSkeleton rows={6} />
        ) : !data || data.items.length === 0 ? (
          <EmptyState
            title="Aucun produit dans cette boutique"
            description="Ajoutez des articles dans votre catalogue pour suivre leurs coûts d’achat et leurs marges."
          />
        ) : (
          <>
            {/* Indicateurs clés : 2 par ligne horizontale sur mobile pour gagner de la place */}
            <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-3">
              <div className="sc-card flex items-center gap-2.5 p-3 sm:p-4">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800 sm:h-10 sm:w-10">
                  <AlertTriangle className="h-4 w-4 sm:h-5 sm:w-5" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[10px] font-bold uppercase tracking-wide text-slate-500 sm:text-[11px]">
                    Sans coût d’achat
                  </p>
                  <p className="text-lg font-black text-slate-900 tabular sm:text-xl">
                    {data.missingCostCount}
                  </p>
                </div>
              </div>

              <div className="sc-card flex items-center gap-2.5 p-3 sm:p-4">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-sky-800 sm:h-10 sm:w-10">
                  <Package className="h-4 w-4 sm:h-5 sm:w-5" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[10px] font-bold uppercase tracking-wide text-slate-500 sm:text-[11px]">
                    Ventes à synchro
                  </p>
                  <p className="text-lg font-black text-slate-900 tabular sm:text-xl">
                    {data.totalPendingSaleLines}
                  </p>
                </div>
              </div>

              <div className="sc-card col-span-2 flex items-center justify-between gap-2.5 p-3 sm:p-4 lg:col-span-1">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-800 sm:h-10 sm:w-10">
                    <Wallet className="h-4 w-4 sm:h-5 sm:w-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[10px] font-bold uppercase tracking-wide text-slate-500 sm:text-[11px]">
                      Modifications prêtes
                    </p>
                    <p className="text-lg font-black text-emerald-800 tabular sm:text-xl">
                      {dirtyItems.length}
                    </p>
                  </div>
                </div>
                {dirtyItems.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => void handleSaveAll()}
                    disabled={saving}
                    className="sc-btn-primary px-3 py-1.5 text-xs lg:hidden"
                  >
                    <Save className="h-3.5 w-3.5" />
                    Valider
                  </button>
                ) : null}
              </div>
            </div>

            {/* Barre recherche + filtres */}
            <div className="sc-card flex flex-col gap-2.5 p-3 sm:flex-row sm:items-center sm:justify-between sm:p-3.5">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Rechercher un produit, SKU ou catégorie…"
                  className="sc-input pl-9 text-xs sm:text-sm"
                />
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setFilterMode('ALL')}
                  className={`shrink-0 rounded-full px-3.5 py-1.5 transition ${
                    filterMode === 'ALL'
                      ? 'bg-forest-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  Tous ({data.items.length})
                </button>
                <button
                  type="button"
                  onClick={() => setFilterMode('MISSING')}
                  className={`shrink-0 rounded-full px-3.5 py-1.5 transition ${
                    filterMode === 'MISSING'
                      ? 'bg-amber-500 text-forest-950'
                      : 'bg-amber-50 text-amber-900 ring-1 ring-amber-200 hover:bg-amber-100'
                  }`}
                >
                  À compléter ({data.missingCostCount})
                </button>
              </div>
            </div>

            <form onSubmit={handleSaveAll} className="space-y-3">
              {/* Vue Cartes Responsive Mobile (< md) : 2 colonnes sur tablette, 1 sur petit téléphone */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:hidden">
                {filteredItems.map((item) => {
                  const rawDraft = drafts[item.id] ?? '';
                  const parsedDraft =
                    rawDraft.trim() === ''
                      ? null
                      : Math.max(0, Math.round(Number(rawDraft) || 0));
                  const isMissing = item.costPriceXof === null && parsedDraft === null;
                  const isDirty = parsedDraft !== item.costPriceXof;
                  const margin =
                    parsedDraft !== null ? item.salePriceXof - parsedDraft : null;

                  return (
                    <div
                      key={item.id}
                      className={`sc-card space-y-2.5 p-3.5 transition ${
                        isDirty
                          ? 'border-emerald-400 bg-emerald-50/50'
                          : isMissing
                            ? 'border-amber-200 bg-amber-50/30'
                            : 'bg-white'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-extrabold text-slate-900">
                            {item.name}
                          </p>
                          <p className="mt-0.5 truncate text-[11px] text-slate-500">
                            <span className="font-mono">{item.sku}</span>
                            {` · ${item.stockAvailable} ${item.unit}`}
                          </p>
                        </div>
                        {item.pendingSaleLinesCount > 0 ? (
                          <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-900">
                            {item.pendingSaleLinesCount} vente(s)
                          </span>
                        ) : null}
                      </div>

                      <div className="grid grid-cols-2 gap-2 rounded-xl bg-porcelain-50 px-2.5 py-2 text-xs">
                        <div>
                          <span className="block text-[10px] font-semibold text-slate-500">
                            Prix détail
                          </span>
                          <strong className="text-slate-900 tabular">
                            {formatXof(item.salePriceXof)}
                          </strong>
                        </div>
                        <div>
                          <span className="block text-[10px] font-semibold text-slate-500">
                            Prix en gros
                          </span>
                          <strong className="text-emerald-800 tabular">
                            {item.wholesalePriceXof !== null
                              ? `${formatXof(item.wholesalePriceXof)}${
                                  item.wholesaleMinQty ? ` (≥${item.wholesaleMinQty})` : ''
                                }`
                              : '—'}
                          </strong>
                        </div>
                      </div>

                      <div className="flex items-end justify-between gap-2.5">
                        <div className="flex-1 min-w-0">
                          <label className="block text-[11px] font-bold text-slate-700">
                            Coût d’achat (XOF / {item.unit})
                          </label>
                          <input
                            type="number"
                            min={0}
                            step={1}
                            value={rawDraft}
                            onChange={(e) =>
                              setDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                            }
                            placeholder="Saisir coût (XOF)"
                            aria-label={`Coût d'achat pour ${item.name}`}
                            className={`sc-input mt-1 py-2 text-sm font-bold tabular ${
                              isDirty
                                ? 'border-emerald-500 ring-1 ring-emerald-500/30 bg-white'
                                : isMissing
                                  ? 'border-amber-300 bg-white'
                                  : 'bg-white'
                            }`}
                          />
                        </div>
                        <div className="shrink-0 pb-2 text-right">
                          <span className="block text-[10px] font-semibold text-slate-500">
                            Marge
                          </span>
                          {margin === null ? (
                            <span className="text-xs font-bold text-amber-700">—</span>
                          ) : (
                            <span
                              className={`text-xs font-black tabular ${
                                margin >= 0 ? 'text-emerald-700' : 'text-rose-600'
                              }`}
                            >
                              {margin >= 0 ? '+' : ''}
                              {formatXof(margin)}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Vue Tableau Desktop (>= md) */}
              <div className="hidden md:block sc-card overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead className="border-b border-slate-200 bg-porcelain-50 text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
                      <tr>
                        <th className="px-4 py-3">Produit</th>
                        <th className="px-3 py-3 whitespace-nowrap">Prix détail</th>
                        <th className="px-3 py-3 whitespace-nowrap">Prix gros</th>
                        <th className="px-3 py-3 whitespace-nowrap">Ventes sans coût</th>
                        <th className="px-4 py-3 whitespace-nowrap min-w-[180px]">
                          Coût d’achat (XOF)
                        </th>
                        <th className="px-3 py-3 whitespace-nowrap">Marge unitaire</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredItems.map((item) => {
                        const rawDraft = drafts[item.id] ?? '';
                        const parsedDraft =
                          rawDraft.trim() === ''
                            ? null
                            : Math.max(0, Math.round(Number(rawDraft) || 0));
                        const isMissing = item.costPriceXof === null && parsedDraft === null;
                        const isDirty = parsedDraft !== item.costPriceXof;
                        const margin =
                          parsedDraft !== null ? item.salePriceXof - parsedDraft : null;

                        return (
                          <tr
                            key={item.id}
                            className={`transition ${
                              isDirty
                                ? 'bg-emerald-50/60'
                                : isMissing
                                  ? 'bg-amber-50/40'
                                  : 'bg-white hover:bg-slate-50/70'
                            }`}
                          >
                            <td className="px-4 py-3">
                              <p className="font-bold text-slate-900">{item.name}</p>
                              <p className="mt-0.5 text-[11px] text-slate-500">
                                <span className="font-mono">{item.sku}</span>
                                {item.categoryName ? ` · ${item.categoryName}` : ''}
                                {` · Stock : ${item.stockAvailable} ${item.unit}`}
                              </p>
                            </td>
                            <td className="px-3 py-3 font-bold text-slate-800 tabular whitespace-nowrap">
                              {formatXof(item.salePriceXof)}
                            </td>
                            <td className="px-3 py-3 text-slate-600 tabular whitespace-nowrap">
                              {item.wholesalePriceXof !== null ? (
                                <span className="font-semibold text-emerald-800">
                                  {formatXof(item.wholesalePriceXof)}
                                  {item.wholesaleMinQty ? ` (≥${item.wholesaleMinQty})` : ''}
                                </span>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td className="px-3 py-3 whitespace-nowrap">
                              {item.pendingSaleLinesCount > 0 ? (
                                <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-900">
                                  {item.pendingSaleLinesCount} à synchro
                                </span>
                              ) : (
                                <span className="text-[11px] font-semibold text-slate-400">
                                  À jour
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-2.5">
                              <input
                                type="number"
                                min={0}
                                step={1}
                                value={rawDraft}
                                onChange={(e) =>
                                  setDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                                }
                                placeholder="Saisir coût (XOF)"
                                aria-label={`Coût d'achat pour ${item.name}`}
                                className={`sc-input py-1.5 text-xs font-bold tabular sm:text-sm ${
                                  isDirty
                                    ? 'border-emerald-500 ring-1 ring-emerald-500/30'
                                    : isMissing
                                      ? 'border-amber-300 bg-white'
                                      : 'bg-white'
                                }`}
                              />
                            </td>
                            <td className="px-3 py-3 whitespace-nowrap tabular font-bold">
                              {margin === null ? (
                                <span className="text-xs font-medium text-amber-700">
                                  À renseigner
                                </span>
                              ) : (
                                <span className={margin >= 0 ? 'text-emerald-700' : 'text-rose-600'}>
                                  {margin >= 0 ? '+' : ''}
                                  {formatXof(margin)}
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Barre de validation fixe en pied de formulaire */}
              <div className="sc-card flex flex-col gap-2.5 bg-porcelain-50 p-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-4">
                <p className="text-xs text-slate-600">
                  Les coûts saisis remplissent automatiquement les anciennes ventes sans coût sans toucher aux ventes déjà chiffrées.
                </p>
                <button
                  type="submit"
                  disabled={saving || dirtyItems.length === 0}
                  className="sc-btn-primary w-full sm:w-auto shrink-0 disabled:opacity-50"
                >
                  <Save className="h-4 w-4" />
                  {saving
                    ? 'Synchronisation…'
                    : `Enregistrer & synchroniser (${dirtyItems.length})`}
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </AppShell>
  );
}
