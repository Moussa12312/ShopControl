'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Award, Filter, Info } from 'lucide-react';
import {
  formatDateTimeInTimezone,
  formatXof,
  PARTNER_COMMISSION_STATUS_LABELS,
  PARTNER_COMMISSION_STATUSES,
  PartnerCommissionStatus,
  SUBSCRIPTION_BILLING_CYCLE_LABELS,
  SUBSCRIPTION_PLAN_LABELS,
} from '@shopcontrol/shared';
import { apiFetch, ApiError } from '@/lib/api-client';
import { AppShell } from '@/components/layout/AppShell';
import { PartnerPageHeader } from '@/components/partner/PartnerPageHeader';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/ui/StateViews';

interface PartnerCommissionRow {
  id: string;
  reference: string;
  merchantName: string;
  grossAmountXof: number;
  rateBps: number;
  commissionXof: number;
  planCode: string;
  billingCycle: string;
  isDirectSaleOneTime: boolean;
  status: PartnerCommissionStatus;
  availableAt: string;
  paidAt: string | null;
  cancelledReason: string | null;
  createdAt: string;
}

const BADGE_CLASSES: Record<PartnerCommissionStatus, string> = {
  PENDING: 'bg-amber-50 text-amber-800 ring-amber-600/20',
  AVAILABLE: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  WITHDRAWING: 'bg-sky-50 text-sky-700 ring-sky-600/20',
  PAID: 'bg-slate-100 text-slate-800 ring-slate-500/20',
  CANCELLED: 'bg-rose-50 text-rose-700 ring-rose-600/20',
};

const COMMISSION_GRID = [
  { offer: '1 boutique / mois', client: 15_000, partner: 3_000 },
  { offer: '1 boutique / an', client: 150_000, partner: 30_000 },
  { offer: '1 boutique / définitif', client: 350_000, partner: 70_000 },
  { offer: '2 à 5 / mois', client: 25_000, partner: 5_000 },
  { offer: '2 à 5 / an', client: 250_000, partner: 50_000 },
  { offer: '2 à 5 / définitif', client: 600_000, partner: 120_000 },
  { offer: '6 à 20 / mois', client: 50_000, partner: 10_000 },
  { offer: '6 à 20 / an', client: 500_000, partner: 100_000 },
  { offer: '6 à 20 / définitif', client: 1_200_000, partner: 240_000 },
];

export default function PartnerCommissionsPage() {
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [items, setItems] = useState<PartnerCommissionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<PartnerCommissionRow[]>(
        `/partner/commissions${statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : ''}`,
      );
      setItems(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erreur lors du chargement des commissions.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const totalShown = items
    .filter((i) => i.status !== 'CANCELLED')
    .reduce((acc, i) => acc + i.commissionXof, 0);

  return (
    <AppShell allowedRoles={['PARTNER']} hideHero title="Mes commissions">
      <div className="space-y-5">
        <PartnerPageHeader
          title="Mes commissions (20 % à vie)"
          subtitle="Suivez l’état de chaque commission créditée et le barème officiel."
          actions={
            <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs">
              <Filter className="h-4 w-4 text-slate-400" aria-hidden="true" />
              <select
                aria-label="Filtrer par statut"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="bg-transparent font-semibold text-slate-700 focus:outline-none"
              >
                <option value="">Tous les statuts</option>
                {PARTNER_COMMISSION_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {PARTNER_COMMISSION_STATUS_LABELS[st]}
                  </option>
                ))}
              </select>
            </div>
          }
        />

        {/* Barre total filtre */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-5 py-3.5 text-sm">
          <span className="inline-flex items-center gap-2 font-medium text-emerald-900">
            <Award className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            Total des commissions valides affichées :
          </span>
          <span className="text-lg font-extrabold text-emerald-800">{formatXof(totalShown)}</span>
        </div>

        {loading ? (
          <LoadingSkeleton rows={5} />
        ) : error ? (
          <ErrorState message={error} onRetry={load} />
        ) : items.length === 0 ? (
          <EmptyState
            title="Aucune commission dans cette catégorie"
            description="Les commissions sont générées côté serveur dès qu’un paiement client ShopControl est encaissé."
          />
        ) : (
          <div className="space-y-3">
            {/* Cartes mobiles (< md) */}
            <div className="space-y-2.5 md:hidden">
              {items.map((c) => (
                <div
                  key={c.id}
                  className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-slate-900">{c.merchantName}</p>
                      <p className="truncate font-mono text-[11px] text-slate-500">
                        {c.reference} · {formatDateTimeInTimezone(c.createdAt)}
                      </p>
                    </div>
                    <span
                      className={`inline-flex shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ${
                        BADGE_CLASSES[c.status]
                      }`}
                    >
                      {PARTNER_COMMISSION_STATUS_LABELS[c.status] || c.status}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2 text-xs">
                    <div className="min-w-0 text-slate-600">
                      <p className="truncate font-medium">
                        {(SUBSCRIPTION_PLAN_LABELS as Record<string, string>)[c.planCode] || c.planCode}{' '}
                        ·{' '}
                        {(SUBSCRIPTION_BILLING_CYCLE_LABELS as Record<string, string>)[c.billingCycle] ||
                          c.billingCycle}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Payé : {formatXof(c.grossAmountXof)} ({(c.rateBps / 100).toFixed(0)} %)
                      </p>
                    </div>
                    <p className="shrink-0 text-sm font-extrabold text-emerald-700">
                      +{formatXof(c.commissionXof)}
                    </p>
                  </div>
                  {c.cancelledReason ? (
                    <p className="text-[11px] text-rose-700">{c.cancelledReason}</p>
                  ) : null}
                </div>
              ))}
            </div>

            {/* Tableau desktop (md+) */}
            <div className="hidden md:block overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-sm">
                  <thead className="bg-slate-50">
                    <tr className="text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                      <th className="px-4 py-3">Date & Réf.</th>
                      <th className="px-4 py-3">Client / Boutique</th>
                      <th className="px-4 py-3">Formule</th>
                      <th className="px-4 py-3">Paiement client</th>
                      <th className="px-4 py-3">Taux</th>
                      <th className="px-4 py-3">Commission</th>
                      <th className="px-4 py-3">Statut</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {items.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3.5">
                          <p className="font-mono text-xs font-semibold text-slate-800">{c.reference}</p>
                          <p className="text-[11px] text-slate-500">
                            {formatDateTimeInTimezone(c.createdAt)}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 font-medium text-slate-900">{c.merchantName}</td>
                        <td className="px-4 py-3.5 text-xs text-slate-600">
                          <p>
                            {(SUBSCRIPTION_PLAN_LABELS as Record<string, string>)[c.planCode] ||
                              c.planCode}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {(SUBSCRIPTION_BILLING_CYCLE_LABELS as Record<string, string>)[
                              c.billingCycle
                            ] || c.billingCycle}
                            {c.isDirectSaleOneTime ? ' · Unique (définitif)' : ''}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 text-slate-700">{formatXof(c.grossAmountXof)}</td>
                        <td className="px-4 py-3.5 text-xs font-semibold text-slate-600">
                          {(c.rateBps / 100).toFixed(0)} %
                        </td>
                        <td className="px-4 py-3.5 font-bold text-emerald-700">
                          +{formatXof(c.commissionXof)}
                        </td>
                        <td className="px-4 py-3.5">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${
                              BADGE_CLASSES[c.status]
                            }`}
                          >
                            {PARTNER_COMMISSION_STATUS_LABELS[c.status] || c.status}
                          </span>
                          {c.cancelledReason && (
                            <p className="mt-1 text-[11px] text-rose-700">{c.cancelledReason}</p>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Grille officielle 20 % */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Info className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            Barème officiel des commissions ShopControl (20 %)
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {COMMISSION_GRID.map((row) => (
              <div
                key={row.offer}
                className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs"
              >
                <div>
                  <p className="font-semibold text-slate-800">{row.offer}</p>
                  <p className="text-[11px] text-slate-500">Client : {formatXof(row.client)}</p>
                </div>
                <span className="font-bold text-emerald-700">+{formatXof(row.partner)}</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
